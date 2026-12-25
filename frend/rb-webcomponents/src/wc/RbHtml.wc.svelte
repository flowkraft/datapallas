<svelte:options customElement={{ tag: "rb-html", shadow: "none" }} />

<!-- @component A widget of a person's own HTML, filled with a report's rows by the server and drawn in a locked frame. -->

<!--
  rb-html — the HTML somebody wrote for these rows: a list, a calendar, a drawing of a library, whatever they need.

  ── Consumer modes ─────────────────────────────────────────────────────────
  1. Self-contained: set `report-id` + `component-id` + `api-base-url` attributes; the component asks for the rows of the widget, and
     the answer has the HTML filled in with them: { data, renderedHtml, params }. It never sends any HTML.
  2. Props-pushed: parent assigns
       el.renderedHtml = "<ul>…</ul>"      the HTML as the server filled it
       el.data         = [{ … }, …]        what a script in it finds as `rows`
       el.params       = { country: … }    and as `params`
       el.rowLimit     = 10000             the question read no more rows than these

  The frame (`shared/locked-frame.ts`) draws and runs scripts, and cannot reach the page around it. It tells what happens in it with the
  event `drawn`: { stands, isStopped?, mistake?: { says, line? } }.
-->

<script lang="ts">
  import { onMount, onDestroy, tick, createEventDispatcher } from "svelte";
  import { PALETTES, paletteOf } from '../shared/chart-colors';
  import { onThemeChange } from '../shared/color-under';
  import { followDashboard } from '../shared/dashboard-values';
  import { firstRows, isCut } from '../shared/first-rows';
  import { lookOf } from '../shared/frame-look';
  import { lockedFrame, type FrameNews, type LockedFrame } from '../shared/locked-frame';
  import { rbClient } from '../shared/rb-client';
  import { reportQuery } from '../shared/report-query';

  export let reportId: string = "";
  export let apiBaseUrl: string = "";
  /** Short-lived token minted by the embedding page's server; unlocks only this report. */
  export let embedToken: string = '';
  /** This widget's client: the address and embed token as they are when it asks. */
  const client = () => rbClient(apiBaseUrl, embedToken);
  export let componentId: string = "";
  export let reportParams: Record<string, string> = {};
  export let testMode: boolean = false;

  export let data: Record<string, any>[] = [];
  /** The HTML with the rows in it. Null while there is none to draw. */
  export let renderedHtml: string | null = null;
  export let params: Record<string, unknown> = {};
  /** Where the question stops reading; attribute `row-limit`. As many rows as this, and nobody knows how many more there are. */
  export let rowLimit: number = 0;

  const dispatch = createEventDispatcher();
  let box: HTMLDivElement;
  let frame: LockedFrame | undefined;
  let news: FrameNews = { stands: 'nothing' };
  let selfFetchLoading = false;
  let error: string | null = null;
  /** The colors and the font of the place it stands in, for the frame. */
  let look = "";
  let palette: string | undefined;
  let stops: (() => void)[] = [];

  const seeLook = () => { if (box) look = lookOf(box, paletteOf(palette) ?? PALETTES[0].colors); };
  $: if (frame && renderedHtml !== null) frame.show({ html: renderedHtml, rows: data, params }, look);

  onMount(async () => {
    await tick();
    const hostEl = box?.closest("rb-html");
    if (hostEl) {
      if (!reportId) reportId = hostEl.getAttribute("report-id") || "";
      if (!apiBaseUrl) apiBaseUrl = hostEl.getAttribute("api-base-url") || "";
      if (!embedToken) embedToken = hostEl.getAttribute('embed-token') || '';
      if (!componentId) componentId = hostEl.getAttribute("component-id") || "";
      if (!rowLimit) rowLimit = Number(hostEl.getAttribute('row-limit')) || 0;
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
    stops = [followDashboard(box, (values) => { palette = values.palette; seeLook(); }), onThemeChange(seeLook)];
    seeLook();
    frame = lockedFrame(box, {
      tell: (told) => { news = told; dispatch("drawn", told); },
      key: `${reportId || "canvas"} ${componentId}`,
      keepsGoodOne: true,
    });

    if (reportId && apiBaseUrl) {
      selfFetchLoading = true;
      try {
        await fetchRows(reportParams);
      } catch (err: any) {
        error = err?.message ?? "Self-fetch failed";
        dispatch("fetchError", { message: error });
      }
      selfFetchLoading = false;
    }
  });

  async function fetchRows(asked: Record<string, string>) {
    const qs = reportQuery(asked);
    if (testMode) qs.set("testMode", "true");
    if (componentId) qs.set("componentId", componentId);
    const result: any = await client().data(reportId, qs);
    [data, params, renderedHtml] = [result?.data ?? [], result?.params ?? {}, result?.renderedHtml ?? ""];
    dispatch("dataFetched", { data, totalRows: result?.totalRows ?? data.length });
  }

  /** Asks for its rows again, with these parameters over its own. */
  export async function reload(asked: Record<string, string> = {}) {
    if (reportId && apiBaseUrl) await fetchRows({ ...reportParams, ...asked });
  }

  onDestroy(() => {
    stops.forEach((stop) => stop());
    frame?.end();
  });
</script>

<style>
  /* As large as the text of a table. The frame takes it over, and the font of the place. */
  .rb-html-box { flex-direction: column; width: 100%; height: 100%; min-height: 120px; font-size: 14px; }
  .rb-html-stage { position: relative; flex: 1; min-height: 0; }
  .rb-html-rows { flex: none; font-size: 11px; line-height: 16px; padding: 2px 4px 0; opacity: 0.7; }
  /* The frame fills the tile and scrolls inside, so nothing in it makes its tile taller. */
  .rb-html-frame { position: absolute; inset: 0; overflow: hidden; }
  .rb-html-loading, .rb-html-error { padding: 1rem; text-align: center; font-size: 12px; }
  .rb-html-loading { color: var(--color-base-content, #666); }
  .rb-html-error { color: var(--color-error, #dc3545); background: var(--color-base-100, #fff5f5); border: 1px solid var(--color-error, #dc3545); border-radius: 4px; }
  /* Over the drawing, not beside it: it comes and goes while somebody types, and the drawing keeps its size. */
  .rb-html-note {
    position: absolute; left: 0; right: 0; bottom: 0; max-height: 50%; overflow: auto; padding: 4px 8px; font-size: 11px; line-height: 16px; overflow-wrap: anywhere;
    background: var(--rb-surface, var(--color-base-100, #fff)); border-top: 1px solid color-mix(in oklab, currentColor 20%, transparent);
  }
  /* Nothing is drawn: it has the tile for itself. */
  .rb-html-alone { top: 0; max-height: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; border: 0; background: none; text-align: center; font-size: 13px; line-height: 1.45; }
  .rb-html-again { padding: 4px 8px; font: inherit; font-size: 12px; color: inherit; background: transparent; border: 1px solid color-mix(in oklab, currentColor 30%, transparent); border-radius: 6px; cursor: pointer; }
</style>

{#if selfFetchLoading}
  <div class="rb-html-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>Loading…</div>
{/if}
{#if error}
  <div class="rb-html-error" id={componentId ? `widgetError-${componentId}` : undefined}>{error}</div>
{/if}
<div class="rb-html-box" style:display={selfFetchLoading || error ? "none" : "flex"}>
  <div class="rb-html-stage">
    <div class="rb-html-frame" bind:this={box} id={componentId ? `widgetHtml-${componentId}` : undefined}></div>
    {#if news.mistake}
      <div class="rb-html-note" class:rb-html-alone={news.stands === "nothing"} role="alert" id={componentId ? `widgetHtmlProblem-${componentId}` : undefined}>
        <span>{news.mistake.says}</span>
        {#if news.isStopped}
          <button type="button" class="rb-html-again" id={componentId ? `btnStartAgain-${componentId}` : undefined} on:click={() => frame?.again()}>Start it again</button>
        {/if}
      </div>
    {/if}
  </div>
  {#if isCut(data.length, rowLimit)}
    <div class="rb-html-rows" id={componentId ? `widgetHtmlNote-${componentId}` : undefined}>{firstRows(data.length)}</div>
  {/if}
</div>
