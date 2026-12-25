<svelte:options customElement={{ tag: "rb-sankey", shadow: "none" }} />

<!-- @component A report's rows as flows between nodes (a Sankey diagram). -->

<!--
  rb-sankey — how much goes from one name to another: a ribbon for each pair, as wide as its number.

  ── Consumer modes (mirror rb-map) ─────────────────────────────────────────
  1. Self-contained: set `report-id` + `api-base-url` attributes; component
     fetches { sankeyOptions: { sourceField, targetField, field } } + data.
  2. Props-pushed: parent assigns
       el.data    = [{ source: "A", target: "B", value: 12 }, ...]
       el.options = { sourceField: "source", targetField: "target", field: "value" }

  Any rows can be drawn: names that go in a circle stand on both sides, and more names than there is room for are drawn as one
  (`services/flows.ts`).
-->

<script lang="ts">
  import { onMount, afterUpdate, onDestroy, tick, createEventDispatcher } from "svelte";
  import { sankey as d3Sankey, sankeyLinkHorizontal, sankeyJustify } from "d3-sankey";
  import { readableName } from '../shared/cell-format';
  import { colorAt, PALETTES, paletteOf } from '../shared/chart-colors';
  import { nameForReader } from '../shared/column-titles';
  import { inDashboard, numberIn, writeNumber } from '../shared/number-format';
  import { followDashboard, type DashboardValues } from '../shared/dashboard-values';
  import { rbClient } from '../shared/rb-client';
  import { redrawOnResize } from '../shared/redraw-on-resize';
  import { reportQuery } from '../shared/report-query';
  import { CROSS_FILTER_EVENT } from '../shared/slicer-selections';
  import { flowsOf, type FlowNode } from './services/flows';

  type Row = Record<string, unknown>;

  export let reportId: string = "";
  export let apiBaseUrl: string = "";
  /** Short-lived token minted by the embedding page's server; unlocks only this report. */
  export let embedToken: string = '';
  /** This widget's client: the address and embed token as they are when it asks. */
  const client = () => rbClient(apiBaseUrl, embedToken);
  export let componentId: string = "";
  export let reportParams: Record<string, string> = {};
  export let testMode: boolean = false;

  /** A click on a name selects it for the whole dashboard, the way a slicer pick does. */
  export let clicksFilter: boolean = false;
  /** The most rows its question reads. With so many there are more, and a flow would be only a part of itself. */
  export let rowLimit: number = 0;

  export let data: Record<string, any>[] = [];
  export let options: {
    sourceField?: string;
    targetField?: string;
    /** The number. Without one each row counts. */
    field?: string;
    /** What the number is called. */
    label?: string;
    format?: string;
    currency?: string;
    decimals?: number;
    compact?: boolean;
    prefix?: string;
    suffix?: string;
    /** The name of a color set (`chart-colors.ts`). */
    palette?: string;
    /** The number of each name beside it. On unless `false`. */
    valueLabels?: boolean;
    clicksFilter?: boolean;
    nodePadding?: number;
    nodeWidth?: number;
  } = {};

  export let width: string | number | undefined = undefined;
  export let height: string | number | undefined = undefined;

  let stopRedraw: (() => void) | undefined;
  /** What the dashboard around it says for all its widgets. */
  let dashboard: DashboardValues = {};
  let stopFollowing: (() => void) | undefined;
  let container: HTMLDivElement;
  let selfFetchLoading = false;
  let error: string | null = null;
  let note = "";
  const dispatch = createEventDispatcher();

  $: clicks = clicksFilter || options?.clicksFilter === true;
  /** Everything a drawing is made of: another one of these is another drawing. */
  $: wanted = { data, options, rowLimit, clicks, dashboard };

  /** The columns, when nobody said which: the first two names, and the first number. */
  function columnsOf(rows: Row[]) {
    const names = Object.keys(rows[0] ?? {});
    const texts = names.filter((name) => numberIn(rows[0][name]) === null);
    const sourceField = options.sourceField || texts.find((name) => name !== options.targetField) || "";
    const targetField = options.targetField || texts.find((name) => name !== sourceField) || "";
    const isTold = !!options.sourceField && !!options.targetField;
    return { sourceField, targetField, field: options.field || (isTold ? "" : names.find((name) => !texts.includes(name))) || "" };
  }

  const SVG = "http://www.w3.org/2000/svg";
  function shape(name: string, attributes: Record<string, string | number>): SVGElement {
    const el = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, String(value));
    return el;
  }

  /** The names there is no room for are nobody's color. */
  const OTHERS = "color-mix(in oklab, currentColor 45%, transparent)";
  const FONT = 12;
  /** The height a name needs, with the air above it. */
  const LINE = 20;

  function draw() {
    if (!container || selfFetchLoading || error) return;
    container.innerHTML = "";
    note = "";
    if (!data?.length) return;
    try {
      const { sourceField, targetField, field } = columnsOf(data);
      if (!sourceField || !targetField) return say("A Sankey diagram needs two columns of names: where each flow comes from and where it goes.");
      const how = inDashboard(options, field, data.map((row) => row[field]), dashboard);
      const [w, h] = [container.clientWidth || 600, container.clientHeight || 400];
      const { nodes, flows, isChain, note: missing, problem } = flowsOf(data, { sourceField, targetField, field }, Math.floor((h - 16) / LINE), how, rowLimit);
      if (problem) return say(problem);
      if (flows.length === 0) return say("Nothing flows here: every number is zero or less.");
      note = missing ?? "";

      const place = (node: any) => nodes[node.index];
      const largestFirst = (a: any, b: any) => (place(a).name === undefined ? 1 : 0) - (place(b).name === undefined ? 1 : 0) || b.value - a.value;
      const layout = d3Sankey<any, any>()
        .nodeWidth(options.nodeWidth ?? 14)
        .nodePadding(options.nodePadding ?? 12)
        .nodeAlign(sankeyJustify)
        // Through several steps the layout finds the order with the fewest crossings itself.
        .nodeSort((isChain ? undefined : largestFirst) as any)
        .extent([[1, 8], [w - 1, h - 8]]);
      const graph = layout({ nodes: nodes.map(() => ({})), links: flows.map(({ from, to, value }) => ({ source: from, target: to, value })) });

      // A name the database keeps its way (`sales_rep`) is written as the charts write it ("Sales rep"); a click still names it as stored.
      const called = ({ name, label }: FlowNode) => (name === undefined ? label : readableName(name));
      const numberName = options.label || (field ? nameForReader(field) : "Rows");
      const written = (value: number) => writeNumber(value, how);
      const share = (part: number, all: number) => writeNumber(part / all, { format: "percent", decimals: part / all < 0.1 ? 1 : 0 });
      // The same name has the same color on both sides.
      const colors = paletteOf(options.palette) ?? paletteOf(dashboard.palette) ?? PALETTES[0].colors;
      const names = [...new Set(nodes.map(called))];
      const colorOf = (node: any) => (place(node).name === undefined ? OTHERS : colorAt(colors, names.indexOf(called(place(node)))));

      const svg = shape("svg", { width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: "img", "aria-label": `${numberName} from ${nameForReader(sourceField)} to ${nameForReader(targetField)}` });
      // Never wider than its box: a box made narrower shows the drawing scaled down until it is drawn again to the new size
      // (redrawOnResize), never cut at the tile's edge.
      svg.style.maxWidth = "100%";
      svg.style.display = "block";
      container.appendChild(svg);

      const ribbons = shape("g", { fill: "none" });
      svg.appendChild(ribbons);
      const path = sankeyLinkHorizontal();
      for (const link of graph.links as any[]) {
        const ribbon = shape("path", { d: path(link) || "", stroke: colorOf(link.source), "stroke-width": Math.max(1, link.width ?? 1), class: "rb-sankey-flow" });
        const [from, to] = [place(link.source), place(link.target)];
        tell(ribbon, [`${called(from)} → ${called(to)}`, `${numberName}: ${written(link.value)}`, `${share(link.value, link.source.value)} of ${called(from)}`]);
        ribbon.addEventListener("click", () => dispatch("linkClick", { source: from.name, target: to.name, value: link.value }));
        ribbons.appendChild(ribbon);
      }

      const steps = Math.max(...(graph.nodes as any[]).map((n) => n.layer)) + 1;
      // A name has the space up to the next step, or half of it where one from the other side comes towards it.
      const isLeftOf = (node: any) => node.layer < steps / 2;
      const gapOf = (node: any) => (isLeftOf(node) ? node.layer : node.layer - 1);
      const gap = (w - (options.nodeWidth ?? 14)) / Math.max(1, steps - 1) - (options.nodeWidth ?? 14) - 12;
      const meets = (node: any) => (graph.nodes as any[]).some((o) => isLeftOf(o) !== isLeftOf(node) && gapOf(o) === gapOf(node) && Math.abs(o.y0 + o.y1 - node.y0 - node.y1) < 2 * FONT);
      for (const node of graph.nodes as any[]) {
        const { x0, x1, y0, y1, value } = node;
        const own = place(node);
        const box = shape("rect", { x: x0, y: y0, width: x1 - x0, height: Math.max(1, y1 - y0), fill: colorOf(node) });
        const isLeft = isLeftOf(node);
        const text = shape("text", { x: isLeft ? x1 + 6 : x0 - 6, y: (y0 + y1) / 2, dy: "0.35em", "text-anchor": isLeft ? "start" : "end", "font-size": FONT, fill: "currentColor", class: "rb-sankey-name" });
        text.textContent = called(own);
        const number = options.valueLabels === false ? null : shape("tspan", { "fill-opacity": 0.7, dx: 6 });
        if (number) { number.textContent = written(value); text.appendChild(number); }
        const pick = () => {
          dispatch("nodeClick", { name: own.name, value });
          if (clicks && own.name !== undefined && own.name !== "(none)") dispatch(CROSS_FILTER_EVENT, { field: own.side === "from" ? sourceField : targetField, value: own.name });
        };
        for (const part of [box, text]) {
          tell(part, [called(own), `${numberName}: ${written(value)}`]);
          part.addEventListener("click", pick);
          if (clicks && own.name !== undefined) part.style.cursor = "pointer";
          svg.appendChild(part);
        }
        const room = meets(node) ? gap / 2 : gap;
        // The name says more than its number, which the pointer tells too.
        if (number && (text as SVGTextElement).getComputedTextLength() > room) number.remove();
        shorten(text as SVGTextElement, called(own), room);
      }
      dispatch("ready", { nodeCount: graph.nodes.length, linkCount: graph.links.length });
    } catch (err: any) {
      const message = err?.message ?? "The diagram could not be drawn.";
      say(message);
      dispatch("renderError", { message });
    }
  }

  function say(text: string) {
    container.innerHTML = "";
    const line = document.createElement("div");
    line.className = "rb-sankey-problem";
    if (componentId) line.id = `widgetSankeyProblem-${componentId}`;
    line.textContent = text;
    container.appendChild(line);
  }

  /** A name longer than its place ends in "…"; all of it is in the tooltip. */
  function shorten(text: SVGTextElement, name: string, room: number) {
    const words = text.firstChild as Text;
    for (let left = name.length; left > 3 && text.getComputedTextLength() > room; left = Math.min(left - 1, Math.floor(left * 0.9))) words.data = `${name.slice(0, left).trimEnd()}…`;
  }

  // ── What the pointer is on ────────────────────────────────────────────────

  let tip: HTMLDivElement;
  let told: string[] = [];
  function tell(part: SVGElement, lines: string[]) {
    part.addEventListener("pointermove", (event) => {
      told = lines;
      const [box, { clientX, clientY }] = [container.getBoundingClientRect(), event as PointerEvent];
      const [x, y] = [clientX - box.left, clientY - box.top];
      tip.style.left = `${Math.max(0, Math.min(x + 14, box.width - tip.offsetWidth))}px`;
      tip.style.top = `${y + 18 + tip.offsetHeight > box.height ? Math.max(0, y - tip.offsetHeight - 10) : y + 18}px`;
    });
    part.addEventListener("pointerleave", () => { told = []; });
  }

  // ── Its life ──────────────────────────────────────────────────────────────

  let isReady = false;
  let drawn: unknown;
  /** Only when something of the drawing changed: what `draw` writes itself (`note`) comes through here too. */
  function drawWhatChanged() {
    if (!isReady || selfFetchLoading || error || wanted === drawn) return;
    drawn = wanted;
    draw();
  }
  afterUpdate(drawWhatChanged);

  onMount(async () => {
    stopFollowing = followDashboard(container, (values) => { dashboard = values; });
    await tick();

    const hostEl = container?.closest("rb-sankey");
    if (hostEl) {
      if (!reportId) reportId = hostEl.getAttribute("report-id") || "";
      if (!apiBaseUrl) apiBaseUrl = hostEl.getAttribute("api-base-url") || "";
      if (!embedToken) embedToken = hostEl.getAttribute('embed-token') || '';
      if (!rowLimit) rowLimit = Number(hostEl.getAttribute('row-limit')) || 0;
      if (!componentId) componentId = hostEl.getAttribute("component-id") || "";
      // The filter bar hands a widget its values by putting a fresh element in its place with a
      // report-params attribute; a widget that does not read it asks for its defaults instead.
      if (!Object.keys(reportParams).length) {
        const rp = hostEl.getAttribute('report-params');
        if (rp) try { reportParams = JSON.parse(rp); } catch(e) {}
      }
      if (!testMode) {
        if (hostEl.getAttribute("clicks-filter") === "true") clicksFilter = true;
        const tm = hostEl.getAttribute("test-mode");
        if (tm === "true" || tm === "") testMode = true;
      }
    }

    if (reportId && apiBaseUrl) {
      selfFetchLoading = true;
      try {
        const config = await client().config(reportId);
        if (componentId && config.namedSankeyOptions?.[componentId]) {
          options = { ...config.namedSankeyOptions[componentId], ...options };
        } else if (config.sankeyOptions) {
          options = { ...config.sankeyOptions, ...options };
        }
        await fetchRows(reportParams);
      } catch (err: any) {
        error = err?.message ?? "Self-fetch failed";
        dispatch("fetchError", { message: error });
      }
      selfFetchLoading = false;
    }
    // Drawn again when its box changes size (V35), also by its own note: a line under the drawing, there once it is drawn.
    stopRedraw = redrawOnResize(container, draw);
    isReady = true;
    await tick();
    drawWhatChanged();
  });

  async function fetchRows(params: Record<string, string>) {
    const qs = reportQuery(params);
    if (testMode) qs.set("testMode", "true");
    if (componentId) qs.set("componentId", componentId);
    const result: any = await client().data(reportId, qs);
    data = Array.isArray(result) ? result : (result?.data ?? []);
    dispatch("dataFetched", { data, totalRows: result?.totalRows ?? data.length });
  }

  /** Asks for its rows again, with these parameters over its own. */
  export async function reload(params: Record<string, string> = {}) {
    if (reportId && apiBaseUrl) await fetchRows({ ...reportParams, ...params });
  }

  onDestroy(() => {
    stopFollowing?.();
    stopRedraw?.();
    if (container) container.innerHTML = "";
  });
</script>

<style>
  .rb-sankey-box { position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 240px; }
  .rb-sankey-frame { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
  /* Drawn to its box, never making it: a drawing that counts as content makes its tile taller, and
     a taller tile is drawn again, without end. */
  .rb-sankey-root { position: absolute; inset: 0; }
  .rb-sankey-loading, .rb-sankey-error { padding: 1rem; text-align: center; font-size: 12px; }
  .rb-sankey-loading { color: var(--color-base-content, #666); }
  .rb-sankey-error { color: var(--color-error, #dc3545); background: var(--color-base-100, #fff5f5); border: 1px solid var(--color-error, #dc3545); border-radius: 4px; }
  :global(.rb-sankey-problem) { height: 100%; display: flex; align-items: center; justify-content: center; padding: 1rem; text-align: center; font-size: 13px; line-height: 1.45; opacity: 0.8; }
  :global(.rb-sankey-flow) { stroke-opacity: 0.35; transition: stroke-opacity 0.15s; }
  :global(.rb-sankey-flow:hover) { stroke-opacity: 0.6; }
  /* A name is read over the thin flows that end at it. */
  :global(.rb-sankey-name) { paint-order: stroke; stroke: var(--rb-surface, var(--color-base-100, #fff)); stroke-opacity: 0.7; stroke-width: 3px; stroke-linejoin: round; }
  /* What a reader has to know of what is not drawn. */
  .rb-sankey-note { flex: none; font-size: 11px; line-height: 16px; padding: 2px 4px 0; opacity: 0.7; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rb-sankey-tip {
    position: absolute; z-index: 1; pointer-events: none; max-width: 100%; padding: 4px 8px; border-radius: 4px; font-size: 12px; line-height: 1.4; white-space: nowrap;
    background: var(--rb-surface, var(--color-base-100, #fff)); color: var(--color-base-content, #222); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
  }
  .rb-sankey-tip :first-child { font-weight: 600; }
  .rb-sankey-quiet { visibility: hidden; }
</style>

{#if selfFetchLoading}
  <div class="rb-sankey-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>Loading sankey…</div>
{/if}
{#if error}
  <div class="rb-sankey-error" id={componentId ? `widgetError-${componentId}` : undefined}>{error}</div>
{/if}
<div class="rb-sankey-box" style:display={selfFetchLoading || error ? "none" : "flex"} style:width={width ? String(width) : undefined} style:height={height ? String(height) : undefined}>
  <div class="rb-sankey-frame">
    <div class="rb-sankey-root" bind:this={container} id={componentId ? `widgetSankey-${componentId}` : undefined}></div>
  </div>
  <div class="rb-sankey-tip" class:rb-sankey-quiet={told.length === 0} bind:this={tip}>{#each told as line}<div>{line}</div>{/each}</div>
  {#if note}
    <div class="rb-sankey-note" id={componentId ? `widgetSankeyNote-${componentId}` : undefined} title={note}>{note}</div>
  {/if}
</div>
