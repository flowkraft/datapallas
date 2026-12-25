<svelte:options customElement={{ tag: "rb-progress", shadow: "none" }} />

<!-- @component One number of a report against its goal, as a bar. -->

<!--
  rb-progress — a number against its goal, as a bar. The bar ends at the goal; a number above it fills
  the bar and a mark shows where the goal was. A percentage has all of it (100%) for its end.
  Pure SVG/CSS, zero deps.

  Consumer modes:
  1. Self-contained: report-id + api-base-url; fetches { progressOptions } + data.
  2. Props-pushed: el.data = [{ revenue: 73000 }], el.options = { field: "revenue", goal: 100000 }.
-->

<script lang="ts">
  import { onMount, afterUpdate, onDestroy, tick, createEventDispatcher } from "svelte";
  import { reportQuery } from '../shared/report-query';
  import { rbClient } from '../shared/rb-client';
  import { shareOfGoal } from '../shared/kpi-format';
  import { inDashboard, numberIn, writeNumber } from '../shared/number-format';
  import { followDashboard, type DashboardValues } from '../shared/dashboard-values';
  import { box, figure, note, numberColumn, tile } from '../shared/tile';
  import { nameForReader } from '../shared/column-titles';

  export let reportId: string = "";
  export let apiBaseUrl: string = "";
  /** Short-lived token minted by the embedding page's server; unlocks only this report. */
  export let embedToken: string = '';
  /** This widget's client: the address and embed token as they are when it asks. */
  const client = () => rbClient(apiBaseUrl, embedToken);
  export let componentId: string = "";
  export let reportParams: Record<string, string> = {};
  export let testMode: boolean = false;

  export let data: Record<string, unknown>[] = [];
  export let options: {
    field?: string;
    goal?: number;
    goalField?: string;
    label?: string;
    format?: string;
    currency?: string;
    decimals?: number;
    compact?: boolean;
    prefix?: string;
    suffix?: string;
    color?: string;
  } = {};

  export let width: string | number | undefined = undefined;
  export let height: string | number | undefined = undefined;

  let container: HTMLDivElement;
  /** What the dashboard around it says for all its widgets. */
  let dashboard: DashboardValues = {};
  let stopFollowing: (() => void) | undefined;
  let selfFetchLoading = false;
  let error: string | null = null;
  const dispatch = createEventDispatcher();

  function render() {
    if (!container) return;
    try {
      container.innerHTML = "";
      // Without rows: nothing was handed over yet, or the report has none to give.
      if (!data?.length && !reportId) return;

      const row = data?.[0] ?? {};
      const field = numberColumn(data ?? [], options.field);
      const value = numberIn(row[field]);
      const root = tile(options.label || nameForReader(field), componentId);
      container.appendChild(root);
      if (value === null) {
        root.appendChild(figure());
        return;
      }

      // How much is all of it is for the author to say: 100 made up here showed "1,354,458.6 / 100".
      const goal = numberIn(options.goalField ? row[options.goalField] : options.goal);
      // In a narrow tile the goal goes under the number, and the percentage stays beside it.
      const how = inDashboard(options, field, [value, goal], dashboard);
      const number = figure(writeNumber(value, how));
      if (componentId) number.id = `progressValue-${componentId}`;
      const said = box("flex:1 1 auto;display:flex;flex-wrap:wrap;align-items:baseline;column-gap:6px;", number);
      const line = box("display:flex;align-items:baseline;column-gap:8px;", said);
      root.appendChild(line);
      if (goal === null || goal <= 0) {
        root.appendChild(note(goal === null ? "No goal set" : `The goal is ${writeNumber(goal, how)}: it has to be more than zero.`));
        dispatch("ready", { value, goal, pct: null });
        return;
      }

      // "45% of 80%" would be 36%: a percentage says its goal in words, and has no second percentage.
      const all = options.format === "percent" ? 1 : options.format === "percent100" ? 100 : 0;
      if (all) {
        if (goal !== all) said.appendChild(note(`goal ${writeNumber(goal, how)}`));
      } else {
        said.appendChild(note(`of ${writeNumber(goal, how)}`));
        if (value >= 0) line.appendChild(box("font-size:14px;font-weight:600;color:inherit;", shareOfGoal(value / goal)));
      }

      const end = Math.max(goal, value, all);
      const percentOf = (n: number) => `${(Math.max(0, n / end) * 100).toFixed(2)}%`;
      const bar = box("position:relative;width:100%;height:8px;margin-top:8px;border-radius:4px;overflow:hidden;"
        + "background:color-mix(in oklab, currentColor 12%, transparent);",
        box(`height:100%;width:${percentOf(value)};background:${options.color ?? "var(--rb-accent, var(--color-primary, #509ee3))"};`));
      const place = box("position:relative;", bar);
      if (goal < end) {
        place.appendChild(box(`position:absolute;left:${percentOf(goal)};bottom:-3px;width:3px;height:14px;margin-left:-1.5px;border-radius:2px;`
          + "background:currentColor;box-shadow:0 0 0 1.5px var(--color-base-100, #fff);"));
      }
      root.appendChild(place);
      dispatch("ready", { value, goal, pct: value / goal });
    } catch (err: any) {
      const msg = err?.message ?? "Progress render failed";
      container.innerHTML = `<div class="rb-progress-error">${msg}</div>`;
      dispatch("renderError", { message: msg });
    }
  }

  onMount(async () => {
    stopFollowing = followDashboard(container, (values) => { dashboard = values; if (data?.length) render(); });
    await tick();
    const hostEl = container?.closest("rb-progress");
    if (hostEl) {
      if (!reportId) reportId = hostEl.getAttribute("report-id") || "";
      if (!apiBaseUrl) apiBaseUrl = hostEl.getAttribute("api-base-url") || "";
      if (!embedToken) embedToken = hostEl.getAttribute('embed-token') || '';
      if (!componentId) componentId = hostEl.getAttribute("component-id") || "";
      // The filter bar hands a widget its values by putting a fresh element in its place with a
      // report-params attribute; a widget that does not read it asks for its defaults instead.
      if (!Object.keys(reportParams).length) {
        const rp = hostEl.getAttribute('report-params');
        if (rp) try { reportParams = JSON.parse(rp); } catch(e) {}
      }
      if (!testMode) {
        const tm = hostEl.getAttribute("test-mode");
        if (tm === "true" || tm === "") testMode = true;
      }
    }
    if (width) container.style.width = String(width);
    if (height) container.style.height = String(height);

    if (reportId && apiBaseUrl) {
      selfFetchLoading = true;
      try {
        const config = await client().config(reportId);
        if (componentId && config.namedProgressOptions?.[componentId]) {
          options = { ...config.namedProgressOptions[componentId], ...options };
        } else if (config.progressOptions) {
          options = { ...config.progressOptions, ...options };
        }
        const qs = reportQuery(reportParams);
        if (testMode) qs.set("testMode", "true");
        if (componentId) qs.set("componentId", componentId);
        const result: any = await client().data(reportId, qs);
        data = Array.isArray(result) ? result : (result?.data ?? []);
        dispatch("dataFetched", { data });
      } catch (err: any) {
        error = err?.message ?? "Self-fetch failed";
        dispatch("fetchError", { message: error });
        selfFetchLoading = false;
        return;
      }
      selfFetchLoading = false;
    }

    render();
  });

  afterUpdate(() => { render(); });

  onDestroy(() => {
    stopFollowing?.();
    if (container) container.innerHTML = "";
  });

  export async function reload(params: Record<string, string> = {}) {
    if (reportId && apiBaseUrl) {
      const qs = reportQuery({ ...reportParams, ...params });
      if (testMode) qs.set("testMode", "true");
      if (componentId) qs.set("componentId", componentId);
      const result: any = await client().data(reportId, qs);
      data = Array.isArray(result) ? result : (result?.data ?? []);
    }
    render();
  }
</script>

<style>
  .rb-progress-root { width: 100%; height: 100%; position: relative; }
  .rb-progress-loading, .rb-progress-error { padding: 1rem; text-align: center; font-size: 12px; }
  .rb-progress-loading { color: var(--color-base-content, #666); }
  .rb-progress-error { color: var(--color-error, #dc3545); background: var(--color-base-100, #fff5f5); border: 1px solid var(--color-error, #dc3545); border-radius: 4px; }
</style>

{#if selfFetchLoading}
  <div class="rb-progress-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>Loading progress…</div>
{/if}
{#if error}
  <div class="rb-progress-error" id={componentId ? `widgetError-${componentId}` : undefined}>{error}</div>
{/if}
<div
  class="rb-progress-root"
  bind:this={container}
  id={componentId ? `widgetProgress-${componentId}` : undefined}
  style:display={selfFetchLoading || error ? "none" : "block"}
></div>
