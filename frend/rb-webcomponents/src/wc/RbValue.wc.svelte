<svelte:options customElement={{ tag: "rb-value", shadow: "none" }} />

<!-- @component One value of a report's rows, formatted, inline in a sentence or a card. -->

<script context="module" lang="ts">
  import type { RbClient } from '../shared/rb-client';

  // Module-level: shared across ALL <rb-value> instances on the page.
  // Deduplicates data requests when N components share the same reportId + componentId + params.
  const _dataCache = new Map<string, Promise<any>>();

  function fetchDataCached(client: RbClient, reportId: string, query: URLSearchParams): Promise<any> {
    const key = `${client.dataUrl(reportId, query)} ${client.embedToken}`;
    let p = _dataCache.get(key);
    if (p) return p;
    p = client.data(reportId, query).catch((e: unknown) => { _dataCache.delete(key); throw e; });
    _dataCache.set(key, p);
    return p;
  }

  // Invalidate all cached data (called on param change / reload)
  function invalidateDataCache() {
    _dataCache.clear();
  }
</script>

<script lang="ts">
  import { onMount, onDestroy, tick, createEventDispatcher } from 'svelte';
  import { reportQuery } from '../shared/report-query';
  import { NO_VALUE } from '../shared/kpi-format';
  import { writeDate, writeName } from '../shared/cell-format';
  import { formatOfColumn, inDashboard, writeNumber, type NumberFormat } from '../shared/number-format';
  import { followDashboard, type DashboardValues } from '../shared/dashboard-values';
  import { numberSettings } from '../shared/number-settings';
  import { rbClient } from '../shared/rb-client';

  const dispatch = createEventDispatcher();

  // ============================================================================
  // Two usage modes:
  //
  // MODE 1 — "Data Push" (parent fetches data, passes via props)
  //   Props: [data], [field], [format]
  //   Parent (e.g. Agora Data Canvas) calls the API, gets reportData, then renders:
  //     <rb-value [data]="result.reportData" field="total" format="currency">
  //   Used when the parent already has the data (live ad-hoc queries, dashboard
  //   value cards backed by a Data Canvas widget) and there is no reportId yet.
  //
  // MODE 2 — "Self-Fetch" (component fetches its own data)
  //   Props: [reportId], [apiBaseUrl], [embedToken], [componentId], [field], [format], [reportParams]
  //   Component calls GET /reports/{code}/data and reads rows[0][field].
  //   Used in: dashboards / saved report viewers where the value is bound to a
  //   stored report id.
  //
  // Both modes converge at one line: written(rows[0][column], how).
  // ============================================================================

  // ============================================================================
  // Mode 2 Props — when reportId is provided, component self-fetches
  // ============================================================================
  export let reportId: string = '';
  export let apiBaseUrl: string = '';
  /** Short-lived token minted by the embedding page's server; unlocks only this report. */
  export let embedToken: string = '';
  /** This widget's client: the address and embed token as they are when it asks. */
  const client = () => rbClient(apiBaseUrl, embedToken);
  export let componentId: string = '';
  export let field: string = '';
  /** `number`, `currency`, `percent` (0.34 is 34%), `percent100` (34 is 34%), `raw` or `date`; without one, what the field's name says. */
  export let format: string = '';
  /** Which currency the `currency` format is in, as an ISO code. */
  export let currency: string = '';
  /** How many decimals; without it a currency has its cents and any other number at most two. */
  export let decimals: number | string | undefined = undefined;
  /** 1.2K for 1,234. */
  export let compact: boolean | string | undefined = undefined;
  /**
   * What goes immediately before and after the formatted value, as the author typed it, spaces
   * included, so `prefix="EUR "` keeps its space.
   */
  export let prefix: string = '';
  export let suffix: string = '';
  export let reportParams: Record<string, string> = {};
  export let testMode: boolean = false;

  // ============================================================================
  // Mode 1 Prop — data push from parent (e.g., Agora Data Canvas)
  // ============================================================================
  export let data: Record<string, any>[] = [];

  // Internal state
  let container: HTMLSpanElement;

  /** What the dashboard around it says for all its widgets. */
  let dashboard: DashboardValues = {};
  let stopFollowing: (() => void) | undefined;
  let loading = true;
  let error: string | null = null;

  /** What the value's own configuration says; an attribute or a prop of the element wins over it. */
  let own: NumberFormat & { field?: string } = {};
  /** The rows it asked for itself (Mode 2). */
  let fetched: Record<string, any>[] = [];

  $: how = numberSettings({ format, currency, decimals, compact, prefix, suffix }, own);
  $: rows = data && data.length > 0 ? data : fetched;
  /** The column the value is read from: the one that is named, else the first one there is. */
  $: column = field || own.field || Object.keys(rows[0] ?? {})[0] || '';
  $: displayValue = written(rows[0]?.[column], how, column, dashboard);
  // How long it is, for a card that keeps it in one line (`--rb-value-length` in its style sheet).
  $: container?.closest<HTMLElement>('rb-value')?.style.setProperty('--rb-value-length', String(displayValue.length || 1));

  function written(value: unknown, as: NumberFormat, name: string, all: DashboardValues): string {
    if (value === null || value === undefined || value === '') return '';
    if (as.format === 'date') return (as.prefix ?? '') + writeDate(value) + (as.suffix ?? '');
    // Text without a format stays text: "007" is no 7. A name is written for a reader, as on every other widget.
    const own = as.format ? as : { ...as, ...(typeof value === 'number' ? formatOfColumn(name, [value]) : { format: 'raw' }) };
    return writeNumber(as.format || typeof value !== 'string' ? value : writeName(name, value), inDashboard(own, name, [value], all));
  }

  async function fetchAndDisplay() {
    if (!reportId || !apiBaseUrl) return;

    loading = true;
    error = null;

    try {
      const config: any = await client().config(reportId);
      own = (componentId && config?.namedValueOptions?.[componentId]) || config?.valueOptions || {};
      const dataQueryParams = reportQuery(reportParams);
      if (testMode) dataQueryParams.set('testMode', 'true');
      if (componentId) dataQueryParams.set('componentId', componentId);
      const dataResult = await fetchDataCached(client(), reportId, dataQueryParams);
      fetched = Array.isArray(dataResult) ? dataResult : (dataResult?.data || []);
      // Said the way every other data widget says it: a dashboard shows its words for no rows (#30).
      dispatch('dataFetched', { data: fetched });
    } catch (err: any) {
      error = err.message || 'Failed to load value';
      console.error('[rb-value] fetch error:', err);
      dispatch('fetchError', { message: error });
    } finally {
      loading = false;
    }
  }

  onMount(async () => {
    stopFollowing = followDashboard(container, (values) => { dashboard = values; });
    await tick();

    // Read attributes from host element (light DOM)
    const hostEl = container?.closest('rb-value');
    if (hostEl) {
      if (!reportId) reportId = hostEl.getAttribute('report-id') || '';
      if (!apiBaseUrl) apiBaseUrl = hostEl.getAttribute('api-base-url') || '';
      if (!embedToken) embedToken = hostEl.getAttribute('embed-token') || '';
      if (!componentId) componentId = hostEl.getAttribute('component-id') || '';
      if (!field) field = hostEl.getAttribute('field') || '';
      if (!format) format = hostEl.getAttribute('format') || '';
      if (!prefix) prefix = hostEl.getAttribute('prefix') || '';
      if (!suffix) suffix = hostEl.getAttribute('suffix') || '';
      if (!currency) currency = hostEl.getAttribute('currency') || '';
      decimals ??= hostEl.getAttribute('decimals') ?? undefined;
      compact ??= hostEl.getAttribute('compact') ?? undefined;
      if (!Object.keys(reportParams).length) {
        const rp = hostEl.getAttribute('report-params');
        if (rp) try { reportParams = JSON.parse(rp); } catch(e) {}
      }
      const tm = hostEl.getAttribute('test-mode');
      if (tm === 'true' || tm === '') testMode = true;
    }

    // ====================================================================
    // MODE 1: Data Push — if data prop is provided, skip all fetching
    // ====================================================================
    if (data && data.length > 0) return;

    // ====================================================================
    // MODE 2: Self-Fetch — if reportId + apiBaseUrl + field provided
    // ====================================================================
    await fetchAndDisplay();

    // Listen for parameter submit events (from rb-parameters via rb-report).
    // Walk up to find the dashboard/report root and listen for submit.
    _reportRoot = container?.closest('rb-report') || null;
    if (_reportRoot) {
      _reportRoot.addEventListener('submit', _onReportSubmit as EventListener);
    }

  });

  let _reportRoot: Element | null = null;
  const _onReportSubmit = (e: CustomEvent) => {
    if (e.detail) reportParams = { ...reportParams, ...e.detail };
    invalidateDataCache();
    fetchAndDisplay();
  };

  /** Asks for its rows again, with these parameters over its own. */
  export async function reload(params: Record<string, string> = {}) {
    if (Object.keys(params).length) reportParams = { ...reportParams, ...params };
    invalidateDataCache();
    await fetchAndDisplay();
  }

  onDestroy(() => {
    stopFollowing?.();
    if (_reportRoot) _reportRoot.removeEventListener('submit', _onReportSubmit as EventListener);
  });

  // Rows pushed by the parent (Mode 1), on the mount or later: there is nothing to wait for.
  $: if (data && data.length > 0) loading = false;
</script>

<span bind:this={container} class="rb-value-root" id={componentId ? `widgetValue-${componentId}` : undefined}>
  {#if loading}
    <span class="rb-value-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>...</span>
  {:else if error}
    <span class="rb-value-error" id={componentId ? `widgetError-${componentId}` : undefined} title={error}>The data could not be read</span>
  {:else if displayValue === ''}
    <!-- No row, or no value in it: a dash says so, where an empty tile read as one still asking. -->
    {NO_VALUE}
  {:else}
    {displayValue}
  {/if}
</span>

<style>
  .rb-value-root {
    display: inline;
  }
  .rb-value-loading {
    opacity: 0.4;
  }
  .rb-value-error {
    color: var(--color-error, #dc2626);
    cursor: help;
    /* Words, where the figure of a tile is written large. */
    font-size: min(1em, 0.875rem);
  }
</style>
