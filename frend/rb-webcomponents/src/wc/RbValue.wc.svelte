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
  import { formatMeasure } from '../shared/cube-format';
  import { kpiNumber, NO_VALUE } from '../shared/kpi-format';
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
  // Both modes converge at displayValue = formatValue(rawValue, format).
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
  export let format: string = '';         // 'currency', 'number', 'percent', 'date', or ''
  /**
   * What goes immediately before and after the formatted value, as the author typed it -
   * a currency sign the format does not cover, a unit, a percent sign. Both are shown
   * verbatim, spaces included, so `prefix="EUR "` keeps its space.
   */
  export let prefix: string = '';
  export let suffix: string = '';
  /**
   * Which currency the `currency` format is in, as an ISO code. A cube declares it once
   * (`currency 'EUR'`) and passes it here; every other host keeps the dollars it had.
   */
  export let currency: string = 'USD';
  export let reportParams: Record<string, string> = {};
  export let testMode: boolean = false;

  // ============================================================================
  // Mode 1 Prop — data push from parent (e.g., Agora Data Canvas)
  // ============================================================================
  export let data: Record<string, any>[] = [];

  // Internal state
  let container: HTMLSpanElement;
  let displayValue: string = '';
  let loading = true;
  let error: string | null = null;

  function formatValue(raw: any, fmt: string, currencyCode: string = 'USD'): string {
    if (raw === null || raw === undefined) return '';
    const str = String(raw);

    switch (fmt) {
      case 'currency': {
        const num = parseFloat(str.replace(/[^0-9.\-]/g, ''));
        if (isNaN(num)) return str;
        // Use Intl currency style so negative values render as "-$5,234,567"
        // (sign outside the symbol — trader convention) instead of "$-5,234,567".
        return num.toLocaleString('en-US', {
          style: 'currency',
          currency: currencyCode || 'USD',
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        });
      }
      case 'number': {
        const num = parseFloat(str.replace(/[^0-9.\-]/g, ''));
        if (isNaN(num)) return str;
        return kpiNumber(num, 'en-US');
      }
      case 'percent': {
        const num = parseFloat(str.replace(/[^0-9.\-]/g, ''));
        if (isNaN(num)) return str;
        // Use 1-2 decimals (not Math.round) so small values like 0.0811 show
        // as -8.11% instead of -8%. Drawdowns / returns / rates routinely live
        // in the sub-1% range where rounding to integer destroys signal.
        return (num * 100).toLocaleString('en-US', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 2,
        }) + '%';
      }
      case 'compact':
        // 1.2K (#27), the page's one compact rule (`formatMeasure`).
        return formatMeasure(raw, 'compact');
      case 'date': {
        const d = new Date(str);
        if (isNaN(d.getTime())) return str;
        return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
      }
      default:
        return str;
    }
  }

  async function fetchAndDisplay() {
    if (!reportId || !apiBaseUrl) return;

    loading = true;
    error = null;

    try {
      // The value's field and format, as its author wrote them (a host's attribute wins).
      const config: any = await client().config(reportId);
      const own = (componentId && config?.namedValueOptions?.[componentId]) || config?.valueOptions || {};
      if (!field && typeof own.field === 'string') field = own.field;
      if (!format && typeof own.format === 'string') format = own.format;
      const dataQueryParams = reportQuery(reportParams);
      if (testMode) dataQueryParams.set('testMode', 'true');
      if (componentId) dataQueryParams.set('componentId', componentId);
      const dataResult = await fetchDataCached(client(), reportId, dataQueryParams);
      const rows = Array.isArray(dataResult) ? dataResult : (dataResult?.data || []);
      // Said the way every other data widget says it: a dashboard shows its words for no rows (#30).
      dispatch('dataFetched', { data: rows });

      const resolvedField = field || (rows.length > 0 ? Object.keys(rows[0])[0] : '');
      if (resolvedField && rows.length > 0 && resolvedField in rows[0]) {
        displayValue = formatValue(rows[0][resolvedField], format, currency);
      } else {
        displayValue = '';
      }
    } catch (err: any) {
      error = err.message || 'Failed to load value';
      console.error('[rb-value] fetch error:', err);
      dispatch('fetchError', { message: error });
    } finally {
      loading = false;
    }
  }

  /** Extract the value from a data array (Mode 1 — Data Push) */
  function extractValueFromData(rows: Record<string, any>[]) {
    const resolvedField = field || (rows.length > 0 ? Object.keys(rows[0])[0] : '');
    if (!resolvedField) { displayValue = ''; return; }
    if (rows.length > 0 && resolvedField in rows[0]) {
      displayValue = formatValue(rows[0][resolvedField], format, currency);
    } else {
      displayValue = '';
    }
  }

  onMount(async () => {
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
      if (currency === 'USD') currency = hostEl.getAttribute('currency') || 'USD';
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
    if (data && data.length > 0) {
      extractValueFromData(data);
      loading = false;
      return;
    }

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
    if (_reportRoot) _reportRoot.removeEventListener('submit', _onReportSubmit as EventListener);
  });

  // Reactive: if data prop changes after mount (Mode 1), re-extract the value
  $: if (data && data.length > 0 && field) {
    extractValueFromData(data);
    loading = false;
  }
</script>

<span bind:this={container} class="rb-value-root" id={componentId ? `widgetValue-${componentId}` : undefined}>
  {#if loading}
    <span class="rb-value-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>...</span>
  {:else if error}
    <span class="rb-value-error" id={componentId ? `widgetError-${componentId}` : undefined} title={error}>--</span>
  {:else if displayValue === ''}
    <!-- No row, or no value in it: a dash says so, where an empty tile read as one still asking. -->
    {NO_VALUE}
  {:else}
    {prefix}{displayValue}{suffix}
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
  }
</style>
