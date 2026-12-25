<svelte:options customElement={{ tag: "rb-gauge", shadow: "none" }} />

<!-- @component One number of a report on a gauge, with the bands its author coloured. -->

<!--
  rb-gauge — one number on a half circle, between the two ends of its scale. The arc is filled up to
  the number; with colored bands the arc shows the bands and a mark stands at the number.
  Pure SVG, zero deps.

  Consumer modes (mirror rb-map):
  1. Self-contained: report-id + api-base-url attrs; fetches { gaugeOptions } + data.
  2. Props-pushed: el.data = [{ value: 73 }], el.options = { field: "value", min: 0, max: 100, bands: [{ to: 50 }, {}] }.
-->

<script lang="ts">
  import { onMount, afterUpdate, onDestroy, tick, createEventDispatcher } from "svelte";
  import { reportQuery } from '../shared/report-query';
  import { redrawOnResize } from '../shared/redraw-on-resize';
  import { gaugeScale, type GaugeScale } from '../shared/gauge-scale';
  import { box, figure, numberColumn, tile } from '../shared/tile';
  import { rbClient } from '../shared/rb-client';
  import { inDashboard, numberIn, writeNumber, writeTick, type NumberFormat } from '../shared/number-format';
  import { followDashboard, type DashboardValues } from '../shared/dashboard-values';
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
    min?: number;
    max?: number;
    maxField?: string;
    bands?: { to?: number; color?: string }[];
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

  const SVG = "http://www.w3.org/2000/svg";
  function shape(name: string, attributes: Record<string, string | number>): SVGElement {
    const el = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, String(value));
    return el;
  }

  function render() {
    if (!container) return;
    try {
      container.innerHTML = "";
      // Without rows: nothing was handed over yet, or the report has none to give.
      if (!data?.length && !reportId) return;

      const row = data?.[0] ?? {};
      const field = numberColumn(data ?? [], options.field);
      const label = options.label || nameForReader(field);
      const value = numberIn(row[field]);
      const root = tile(label, componentId);
      container.appendChild(root);
      if (value === null) {
        root.appendChild(figure());
        return;
      }

      const max = options.maxField ? numberIn(row[options.maxField]) ?? undefined : options.max;
      const scale = gaugeScale(value, { ...options, max }, options.format);
      if (typeof scale === "string") throw new Error(scale);

      const place = box("flex:1 1 auto;min-height:0;");
      root.appendChild(place);
      draw(place, label, value, scale, inDashboard(options, field, [value], dashboard));
      dispatch("ready", { value });
    } catch (err: any) {
      const msg = err?.message ?? "Gauge render failed";
      container.innerHTML = `<div class="rb-gauge-error">${msg}</div>`;
      dispatch("renderError", { message: msg });
    }
  }

  function draw(place: HTMLElement, label: string, value: number, { min, max, bands }: GaugeScale, how: NumberFormat) {
    const w = place.clientWidth || 240;
    const h = place.clientHeight || 130;
    const endsHeight = 18;
    const margin = 4;
    const radius = Math.max(20, Math.min(w / 2 - margin, h - endsHeight - margin));
    const arcWidth = Math.max(8, Math.min(34, radius * 0.2));
    const cx = w / 2;
    const cy = (h - radius - endsHeight + margin) / 2 + radius;

    const written = writeNumber(value, how);
    const ends = [min, max].map((end) => writeTick(end, { ...how, prefix: "", suffix: "", compact: how.compact || Math.abs(end) >= 10000 }));
    const svg = shape("svg", {
      width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: "img", "aria-label": `${label}: ${written}, between ${ends[0]} and ${ends[1]}`,
    });
    // Never wider than its box: a box made narrower shows the drawing scaled down until it is
    // drawn again to the new size (redrawOnResize), never cut at the tile's edge.
    svg.style.maxWidth = "100%";
    svg.style.display = "block";
    place.appendChild(svg);

    // From the left end of the half circle to its right end.
    const angleOf = (v: number) => Math.PI * (Math.max(0, Math.min(1, (v - min) / (max - min))) - 1);
    const arc = (from: number, to: number, fill: string) =>
      svg.appendChild(shape("path", { d: arcPath(cx, cy, radius, angleOf(from), angleOf(to), arcWidth), fill }));

    if (bands.length) {
      bands.forEach((band, i) => arc(i ? bands[i - 1].to : min, band.to, band.color));
      // The mark stands across the arc, clear of the number in the middle, in the page's text color
      // with an edge of its background: it is seen on every band and on a dark theme.
      const at = (r: number) => [cx + Math.cos(angleOf(value)) * r, cy + Math.sin(angleOf(value)) * r];
      const [[x1, y1], [x2, y2]] = [at(radius - arcWidth - 3), at(radius + 3)];
      const line = { x1, y1, x2, y2, "stroke-linecap": "round" };
      svg.appendChild(shape("line", { ...line, stroke: "var(--color-base-100, #fff)", "stroke-width": 7 }));
      svg.appendChild(shape("line", { ...line, stroke: "currentColor", "stroke-width": 3.5 }));
    } else {
      arc(min, max, "color-mix(in oklab, currentColor 12%, transparent)");
      // Filled from zero, or from the end that is nearest to it.
      const zero = Math.max(min, Math.min(max, 0));
      if (value !== zero) arc(Math.min(zero, value), Math.max(zero, value), "var(--rb-accent, var(--color-primary, #509ee3))");
    }

    const inside = radius - arcWidth - 12;
    const size = Math.max(14, Math.min(56, inside * 0.42));
    const text = shape("text", { x: cx, y: cy, "text-anchor": "middle", "font-size": size, "font-weight": 600, fill: "currentColor" });
    if (componentId) text.id = `gaugeValue-${componentId}`;
    text.textContent = written;
    svg.appendChild(text);
    // As large as the half circle has room for, at the height of its digits.
    const room = 2 * Math.sqrt(Math.max(0, inside ** 2 - (size * 0.75) ** 2));
    const length = (text as SVGTextElement).getComputedTextLength();
    if (length > room) text.setAttribute("font-size", String(Math.max(10, (size * room) / length)));

    ends.forEach((end, i) => {
      const said = shape("text", {
        x: i ? cx + radius : cx - radius, y: cy + 14, "text-anchor": i ? "end" : "start", "font-size": 11,
        fill: "color-mix(in oklab, currentColor 60%, transparent)",
      });
      said.textContent = end;
      svg.appendChild(said);
    });
  }

  // Build a thick arc (annulus segment) from angle a0 to a1.
  function arcPath(cx: number, cy: number, r: number, a0: number, a1: number, w: number): string {
    const at = (radius: number, a: number) => `${(cx + radius * Math.cos(a)).toFixed(2)} ${(cy + radius * Math.sin(a)).toFixed(2)}`;
    const r0 = r - w;
    return `M ${at(r, a0)} A ${r} ${r} 0 0 1 ${at(r, a1)} L ${at(r0, a1)} A ${r0} ${r0} 0 0 0 ${at(r0, a0)} Z`;
  }

  onMount(async () => {
    stopFollowing = followDashboard(container, (values) => { dashboard = values; if (data?.length) render(); });
    await tick();
    const hostEl = container?.closest("rb-gauge");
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
        if (componentId && config.namedGaugeOptions?.[componentId]) {
          options = { ...config.namedGaugeOptions[componentId], ...options };
        } else if (config.gaugeOptions) {
          options = { ...config.gaugeOptions, ...options };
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
  .rb-gauge-root { width: 100%; height: 100%; position: relative; min-height: 110px; }
  .rb-gauge-loading, .rb-gauge-error { padding: 1rem; text-align: center; font-size: 12px; }
  .rb-gauge-loading { color: var(--color-base-content, #666); }
  .rb-gauge-error { color: var(--color-error, #dc3545); background: var(--color-base-100, #fff5f5); border: 1px solid var(--color-error, #dc3545); border-radius: 4px; }
</style>

{#if selfFetchLoading}
  <div class="rb-gauge-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>Loading gauge…</div>
{/if}
{#if error}
  <div class="rb-gauge-error" id={componentId ? `widgetError-${componentId}` : undefined}>{error}</div>
{/if}
<div
  class="rb-gauge-root"
  bind:this={container}
  id={componentId ? `widgetGauge-${componentId}` : undefined}
  style:display={selfFetchLoading || error ? "none" : "block"}
></div>
