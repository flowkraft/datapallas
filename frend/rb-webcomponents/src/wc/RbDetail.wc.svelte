<svelte:options customElement={{ tag: "rb-detail", shadow: "none" }} />

<!-- @component One record of a report's rows, as its fields and their values. -->

<!--
  rb-detail — single-row record viewer. Renders all columns of the first row
  as a key/value list.

  Pure DOM, zero deps.

  Consumer modes:
  1. Self-contained: report-id + api-base-url; fetches { detailOptions } + data.
  2. Props-pushed: el.data = [{...one row}], el.options = { hiddenColumns?: string[] }.
-->

<script lang="ts">
  import { onMount, afterUpdate, onDestroy, tick, createEventDispatcher } from "svelte";
  import { reportQuery } from '../shared/report-query';
  import { readerTitle } from '../shared/column-titles';
  import { cellFormatOf, inCurrency, writeCell, type CellFormat } from '../shared/cell-format';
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
    hiddenColumns?: string[];
    rowIndex?: number;
    /** How each field is written, by its name (shared/cell-format); what is left out is read off its value. */
    columnFormats?: Record<string, CellFormat>;
    /** The currency of its money that names none. */
    currency?: string;
    /** Per-column header label overrides. */
    columnTitles?: Record<string, string>;
    /** When true, renders a small gear button next to each key; clicking it
     *  bubbles a `.rb-col-settings` click that the React wrapper catches. */
    interactive?: boolean;
  } = {};

  export let width: string | number | undefined = undefined;
  export let height: string | number | undefined = undefined;

  let container: HTMLDivElement;
  let selfFetchLoading = false;
  let error: string | null = null;
  const dispatch = createEventDispatcher();

  function render() {
    if (!container) return;
    try {
      container.innerHTML = "";
      if (!data || data.length === 0) return;

      const idx = Math.max(0, Math.min(data.length - 1, options.rowIndex ?? 0));
      const row = data[idx];
      const hidden = new Set(options.hiddenColumns ?? []);
      const entries = Object.entries(row).filter(([k]) => !hidden.has(k));

      if (entries.length === 0) {
        container.innerHTML = '<div class="rb-detail-error">All columns are hidden.</div>';
        return;
      }

      const wrap = document.createElement("div");
      wrap.style.cssText = "padding:8px;font-family:inherit;height:100%;overflow:auto;";

      if (data.length > 1) {
        const note = document.createElement("div");
        note.style.cssText = "font-size:11px;color:color-mix(in oklab, currentColor 60%, transparent);margin-bottom:6px;";
        note.textContent = `Showing row ${idx + 1} of ${data.length}.`;
        wrap.appendChild(note);
      }

      const dl = document.createElement("dl");
      dl.style.cssText = "display:grid;grid-template-columns:max-content 1fr;gap:6px 14px;font-size:12px;margin:0;";

      const formats = options.columnFormats ?? {};
      const titles = options.columnTitles ?? {};
      const interactive = options.interactive === true;
      for (const [key, val] of entries) {
        const dt = document.createElement("dt");
        dt.style.cssText = "color:color-mix(in oklab, currentColor 60%, transparent);font-weight:600;display:flex;align-items:center;gap:4px;";
        const label = document.createElement("span");
        // A field named the way a query names one (`acquired_through`) is headed the way a reader
        // writes it, as a table's column is (shared/column-titles); a title set in its gear stays.
        label.textContent = titles[key] ?? readerTitle(key) ?? key;
        dt.appendChild(label);

        if (interactive) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "rb-col-settings";
          // The gear is drawn here, so it takes its id here (the Canvas draws one Detail at a time).
          btn.id = componentId ? `${componentId}_btnColumnSettings-${key}` : `btnColumnSettings-${key}`;
          btn.dataset.field = key;
          btn.setAttribute("aria-label", "Column settings for " + key);
          btn.title = "Column settings";
          btn.style.cssText = "padding:1px;border:none;background:transparent;color:color-mix(in oklab, currentColor 60%, transparent);cursor:pointer;line-height:0;opacity:0.4;";
          btn.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/></svg>`;
          btn.onmouseenter = () => { btn.style.opacity = "1"; };
          btn.onmouseleave = () => { btn.style.opacity = "0.4"; };
          dt.appendChild(btn);
        }

        const dd = document.createElement("dd");
        dd.style.cssText = "margin:0;color:inherit;word-break:break-word;";
        const how = inCurrency(cellFormatOf(key, data.map((r) => r?.[key]), formats[key], titles[key]), options.currency);
        dd.innerHTML = writeCell(val, how, key) || "—";
        dl.appendChild(dt);
        dl.appendChild(dd);
      }

      wrap.appendChild(dl);
      container.appendChild(wrap);
      dispatch("ready", { rowIndex: idx, fieldCount: entries.length });
    } catch (err: any) {
      const msg = err?.message ?? "Detail render failed";
      container.innerHTML = `<div class="rb-detail-error">${msg}</div>`;
      dispatch("renderError", { message: msg });
    }
  }

  onMount(async () => {
    await tick();
    const hostEl = container?.closest("rb-detail");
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
        if (componentId && config.namedDetailOptions?.[componentId]) {
          options = { ...config.namedDetailOptions[componentId], ...options };
        } else if (config.detailOptions) {
          options = { ...config.detailOptions, ...options };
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
  .rb-detail-root { width: 100%; height: 100%; position: relative; overflow: auto; }
  .rb-detail-loading, .rb-detail-error { padding: 1rem; text-align: center; font-size: 12px; }
  .rb-detail-loading { color: var(--color-base-content, #666); }
  .rb-detail-error { color: var(--color-error, #dc3545); background: var(--color-base-100, #fff5f5); border: 1px solid var(--color-error, #dc3545); border-radius: 4px; }
</style>

{#if selfFetchLoading}
  <div class="rb-detail-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>Loading detail…</div>
{/if}
{#if error}
  <div class="rb-detail-error" id={componentId ? `widgetError-${componentId}` : undefined}>{error}</div>
{/if}
<div
  class="rb-detail-root"
  bind:this={container}
  id={componentId ? `widgetDetail-${componentId}` : undefined}
  style:display={selfFetchLoading || error ? "none" : "block"}
></div>
