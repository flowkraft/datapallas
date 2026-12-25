<svelte:options customElement={{ tag: "rb-trend", shadow: "none" }} />

<!-- @component The last number of a time line, how far it moved from the one before, and the line itself. -->

<!--
  rb-trend — the last number of a time line, its change "vs Nov 2026", and the line behind it.
  Pure SVG, zero deps. The rows come in any order; the change is green or red, and neither while the
  last period is not over yet.

  Consumer modes:
  1. Self-contained: report-id + api-base-url.
  2. Props-pushed: el.data = [{date: "2024-01", value: 100}, {date: "2024-02", value: 120}, ...]
                   el.options = { dateField: "date", field: "value", format: "currency", label: "Revenue" }
-->

<script lang="ts">
  import { onMount, afterUpdate, onDestroy, tick, createEventDispatcher } from "svelte";
  import { reportQuery } from '../shared/report-query';
  import { redrawOnResize } from '../shared/redraw-on-resize';
  import { changeOf, type Direction } from '../shared/kpi-format';
  import { columnsOf, timeLine } from '../shared/time-line';
  import { box, figure, note, tile } from '../shared/tile';
  import { inDashboard, writeNumber } from '../shared/number-format';
  import { followDashboard, type DashboardValues } from '../shared/dashboard-values';
  import { nameForReader } from '../shared/column-titles';
  import { rbClient } from '../shared/rb-client';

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
    dateField?: string;
    field?: string;
    higherIsWorse?: boolean;
    label?: string;
    format?: string;
    currency?: string;
    decimals?: number;
    compact?: boolean;
    prefix?: string;
    suffix?: string;
  } = {};

  export let width: string | number | undefined = undefined;
  // Drawn again when its box changes size (V35).
  let stopRedraw: (() => void) | undefined;
  export let height: string | number | undefined = undefined;

  let container: HTMLDivElement;
  /** What the dashboard around it says for all its widgets. */
  let dashboard: DashboardValues = {};
  let stopFollowing: (() => void) | undefined;
  let selfFetchLoading = false;
  let error: string | null = null;
  const dispatch = createEventDispatcher();

  // Leaning on the text's own color, they stay readable on a light page and on a dark one.
  const PALE = "color-mix(in oklab, currentColor 60%, transparent)";
  const [GOOD, BAD] = ["#16a34a", "#dc2626"].map((color) => `color-mix(in oklab, ${color} 80%, currentColor)`);

  function render() {
    if (!container) return;
    try {
      container.innerHTML = "";
      // Without rows: nothing was handed over yet, or the report has none to give.
      if (!data?.length && !reportId) return;

      const columns = columnsOf(data ?? [], options);
      const label = options.label || nameForReader(columns.field);
      const { values, nameAt, isUnfinished } = timeLine(data ?? [], columns);
      const root = tile(label, componentId);
      container.appendChild(root);
      const last = values.length - 1;
      if (last < 0) {
        root.appendChild(figure());
        return;
      }

      const current = values[last];
      const how = inDashboard(options, columns.field, values, dashboard);
      const number = figure(writeNumber(current, how));
      if (componentId) number.id = `trendValue-${componentId}`;
      const said = box("flex:none;display:flex;flex-wrap:wrap;align-items:baseline;column-gap:6px;", number);
      root.appendChild(said);
      // Which month it is: without its name the number reads as the total of them all.
      if (nameAt) said.appendChild(note(isUnfinished ? `${nameAt(last)} so far` : nameAt(last)));
      if (last === 0) {
        dispatch("ready", { current, prior: null, delta: null });
        return;
      }

      const prior = values[last - 1];
      const { text, direction } = changeOf(current, prior, how);
      const color = colorOf(direction, isUnfinished);
      const arrow = { up: "▲ ", down: "▼ ", flat: "" }[direction];
      const change = box(`flex:none;font-size:12px;font-weight:500;margin-top:2px;color:${color};`, `${arrow}${text} vs ${nameAt ? nameAt(last - 1) : "the row before"}`);
      if (componentId) change.id = `trendChange-${componentId}`;
      root.appendChild(change);

      const place = box("flex:1 1 32px;min-height:20px;max-height:120px;margin-top:8px;");
      root.appendChild(place);
      draw(place, values, color, isUnfinished);
      dispatch("ready", { current, prior, delta: prior > 0 ? (current - prior) / prior : null });
    } catch (err: any) {
      const msg = err?.message ?? "Trend render failed";
      container.innerHTML = "";
      const said = box("", msg);
      said.className = "rb-trend-error";
      container.appendChild(said);
      dispatch("renderError", { message: msg });
    }
  }

  /** Green for good news and red for bad. A period that is not over is neither: its number has not all of it yet. */
  function colorOf(direction: Direction, isUnfinished: boolean): string {
    if (direction === "flat" || isUnfinished) return PALE;
    return (direction === "up") === (options.higherIsWorse !== true) ? GOOD : BAD;
  }

  /** The line, in the color of the change. The way to a number that is not all there yet is dashed. */
  function draw(place: HTMLElement, all: number[], color: string, isUnfinished: boolean) {
    // More points than pixels cost time and show nothing.
    const values = all.slice(-1000);
    const w = place.clientWidth || 200;
    const h = place.clientHeight || 32;
    const [min, max] = [Math.min(...values), Math.max(...values)];
    const edge = 3;
    const points = values.map((v, i) => {
      const x = edge + (i * (w - 2 * edge)) / (values.length - 1);
      const y = max === min ? h / 2 : h - edge - ((v - min) / (max - min)) * (h - 2 * edge);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const SVG = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = `display:block;max-width:100%;color:${color};`;
    const line = (through: string[], dashes = "") => {
      const el = document.createElementNS(SVG, "polyline");
      el.setAttribute("points", through.join(" "));
      el.setAttribute("style", `fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;${dashes}`);
      svg.appendChild(el);
    };
    const whole = isUnfinished ? points.slice(0, -1) : points;
    if (whole.length > 1) line(whole);
    if (isUnfinished) line(points.slice(-2), "stroke-dasharray:3 4;");
    place.appendChild(svg);
  }

  onMount(async () => {
    stopFollowing = followDashboard(container, (values) => { dashboard = values; if (data?.length) render(); });
    await tick();
    const hostEl = container?.closest("rb-trend");
    if (hostEl) {
      if (!reportId) reportId = hostEl.getAttribute("report-id") || "";
      if (!apiBaseUrl) apiBaseUrl = hostEl.getAttribute("api-base-url") || "";
      if (!embedToken) embedToken = hostEl.getAttribute('embed-token') || '';
      if (!componentId) componentId = hostEl.getAttribute("component-id") || "";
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
        if (componentId && config.namedTrendOptions?.[componentId]) {
          options = { ...config.namedTrendOptions[componentId], ...options };
        } else if (config.trendOptions) {
          options = { ...config.trendOptions, ...options };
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
    stopRedraw = redrawOnResize(container, render);
  });

  afterUpdate(() => { render(); });

  onDestroy(() => {
    stopFollowing?.();
    stopRedraw?.();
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
  .rb-trend-root { width: 100%; height: 100%; position: relative; }
  .rb-trend-loading, .rb-trend-error { padding: 1rem; text-align: center; font-size: 12px; }
  .rb-trend-loading { color: var(--color-base-content, #666); }
  .rb-trend-error { color: var(--color-error, #dc3545); background: var(--color-base-100, #fff5f5); border: 1px solid var(--color-error, #dc3545); border-radius: 4px; }
</style>

{#if selfFetchLoading}
  <div class="rb-trend-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>Loading trend…</div>
{/if}
{#if error}
  <div class="rb-trend-error" id={componentId ? `widgetError-${componentId}` : undefined}>{error}</div>
{/if}
<div
  class="rb-trend-root"
  bind:this={container}
  id={componentId ? `widgetTrend-${componentId}` : undefined}
  style:display={selfFetchLoading || error ? "none" : "block"}
></div>
