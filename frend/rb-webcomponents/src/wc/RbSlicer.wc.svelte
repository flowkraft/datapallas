<svelte:options customElement="rb-slicer" accessors={true} />

<!-- @component The values of one field of a report's rows, to pick: the dashboard's tiles then show only those. -->

<script lang="ts">
  import { onMount, onDestroy, createEventDispatcher } from 'svelte';
  import { isSlicerParamName } from '../shared/slicer-selections';
  import { rbClient } from '../shared/rb-client';
  import { reportQuery } from '../shared/report-query';
  import { writerOfPicks } from '../shared/cell-format';
  import { followDashboard } from '../shared/dashboard-values';
  import { nameForReader } from '../shared/column-titles';

  // ============================================================================
  // Two usage modes:
  //
  // MODE 1 — "Data Push" (parent fetches data, passes via props)
  //   Props: [data], [field], plus DSL config props
  //   Parent (Angular) calls the API, gets reportData, then renders:
  //     <rb-slicer [data]="result.reportData" field="ShipCountry">
  //   Used in: Configuration > Test SQL/Script button — Angular fetches data once
  //   and pushes the SAME dataset to Tabulator, Chart, PivotTable, and Slicer.
  //   This avoids N separate API calls for the same data.
  //
  // MODE 2 — "Self-Fetch" (component fetches its own config + data)
  //   Props: [reportId], [apiBaseUrl], [reportParams], [testMode], [componentId]
  //   Component calls GET /reports/{code}/config then GET /reports/{code}/data
  //   Used in: Processing > View Data, dashboards with named components.
  //
  // Both modes converge at loadDistinctValues() where distinct values are
  // extracted regardless of how data was obtained.
  // ============================================================================

  // ============================================================================
  // Core Props (HTML attributes on the web component)
  // ============================================================================
  export let reportId: string = '';
  export let apiBaseUrl: string = '';
  /** Short-lived token minted by the embedding page's server; unlocks only this report. */
  export let embedToken: string = '';
  /** This widget's client: the address and embed token as they are when it asks. */
  const client = () => rbClient(apiBaseUrl, embedToken);
  export let componentId: string = '';
  export let reportParams: Record<string, string> = {};
  export let testMode: boolean = false;

  // ============================================================================
  // Mode 1 Prop — data push from parent (e.g., Angular test preview)
  // ============================================================================
  export let data: Record<string, any>[] = [];

  // ============================================================================
  // DSL Config Props — one required (field), rest have smart defaults
  //
  // Groovy DSL example:
  //   slicer('countryFilter') {
  //     field 'ShipCountry'       // required
  //     label 'Country'           // default: the field, as a reader writes it
  //     sort 'asc'                // 'asc'|'desc'|'count_desc'|'none', default: 'asc'
  //     maxValues 500             // default: 500
  //     showSearch true           // default: auto (true when >10 values)
  //     showCount false           // default: false
  //     defaultValue 'Germany'    // default: [] (nothing)
  //     control 'multiselect'     // 'multiselect' (default) or 'select'
  //     height 200                // 200, '200px' or 'auto' (default: grows, max 300px)
  //   }
  // ============================================================================
  export let field: string = '';                          // required
  export let label: string = '';                          // default: the field, as a reader writes it
  export let sort: 'asc' | 'desc' | 'count_desc' | 'none' = 'asc';
  export let maxValues: number = 500;
  export let showSearch: boolean | 'auto' = 'auto';      // 'auto' = true when >10 values
  export let showCount: boolean = false;
  export let defaultValue: string[] = [];
  // `control` and `defaultValue` are a parameter's words for the same two ideas, and the DSL,
  // the config file and this component all say them the same way. The markup branches on one
  // boolean, derived here - the single place the word becomes behaviour.
  export let control: 'multiselect' | 'select' = 'multiselect';
  $: multiSelect = control !== 'select';
  export let height: string | number | undefined = 'auto'; // 'auto' = grows to fit, max 300px


  // ============================================================================
  // External state — set by parent to update visual states (associative exploration)
  // ============================================================================
  export let selectedValues: string[] = [];
  export let associatedValues: string[] | null = null;
  export let excludedValues: string[] | null = null;

  // ============================================================================
  // Internal state
  // ============================================================================
  let allValues: { value: string; count?: number }[] = [];
  /** How a value of the field is shown: a day as a day, a yes or no in words, everything else as the data has it. */
  let written: (value: string) => string = (value) => value;
  let container: HTMLDivElement;
  let stopFollowing: (() => void) | undefined;
  /** Every value this slicer can show: the list it read while no slicer had a pick (see the greys). */
  let baselineValues: { value: string; count?: number }[] | null = null;
  /** The parameters the last fetch was made with, so the same ones are not fetched twice. */
  let lastParamsKey = '';
  /** Set once the self-fetch mode has read its config and its first list. */
  let selfFetchReady = false;
  let loading = true;
  let error: string | null = null;
  let searchQuery = '';

  const dispatch = createEventDispatcher();

  // Computed: effective label
  $: effectiveLabel = label || (field ? nameForReader(field) : 'Slicer');

  // Computed: should show search
  $: effectiveShowSearch = showSearch === 'auto'
    ? allValues.length > 10
    : showSearch;

  // Computed: effective height style
  $: heightStyle = height === 'auto' || height === undefined ? 'max-height: 300px'
    : `height: ${Number.isNaN(Number(height)) ? height : `${height}px`}`;

  // Read attributes from host element (web component mode)
  onMount(async () => {
    // Its days and yes and no are written as everything else on its dashboard.
    stopFollowing = followDashboard(container, () => { written = written; });
    const hostEl = findHostElement();
    if (hostEl) {
      if (!field) field = hostEl.getAttribute('field') || '';
      if (!label) label = hostEl.getAttribute('label') || '';
      if (!reportId) reportId = hostEl.getAttribute('report-id') || '';
      if (!apiBaseUrl) apiBaseUrl = hostEl.getAttribute('api-base-url') || '';
      if (!embedToken) embedToken = hostEl.getAttribute('embed-token') || '';
      if (!componentId) componentId = hostEl.getAttribute('component-id') || '';
      if (!Object.keys(reportParams).length) {
        const rp = hostEl.getAttribute('report-params');
        if (rp) try { reportParams = JSON.parse(rp); } catch (e) {}
      }

      // DSL config attributes
      const sortAttr = hostEl.getAttribute('sort');
      if (sortAttr) sort = sortAttr as typeof sort;
      const maxAttr = hostEl.getAttribute('max-values');
      if (maxAttr) maxValues = parseInt(maxAttr) || 500;
      const searchAttr = hostEl.getAttribute('show-search');
      if (searchAttr === 'true') showSearch = true;
      else if (searchAttr === 'false') showSearch = false;
      const countAttr = hostEl.getAttribute('show-count');
      if (countAttr === 'true') showCount = true;
      const controlAttr = hostEl.getAttribute('control');
      if (controlAttr === 'select' || controlAttr === 'multiselect') control = controlAttr;
      const heightAttr = hostEl.getAttribute('height');
      if (heightAttr) height = heightAttr;
      const defaultValueAttr = hostEl.getAttribute('default-value');
      if (defaultValueAttr) defaultValue = defaultValueAttr.split(',').map(s => s.trim());
      const testModeAttr = hostEl.getAttribute('test-mode');
      if (testModeAttr === 'true') testMode = true;
    }

    // ====================================================================
    // MODE 1: Data Push — if data prop is provided, skip all fetching
    // ====================================================================
    if (data && data.length > 0) {
      extractDistinctValuesFromData(data);
      if (defaultValue.length > 0 && selectedValues.length === 0) {
        selectedValues = [...defaultValue];
      }
      loading = false;
      dispatch('dataFetched', { totalRows: allValues.length, field, componentId });
      return;
    }

    // ====================================================================
    // MODE 2: Self-Fetch — if reportId + apiBaseUrl provided, fetch config
    // from Java backend (same pattern as RbTabulator, RbChart, RbPivotTable)
    // ====================================================================
    if (reportId && apiBaseUrl) {
      try {
        const config = await client().config(reportId);

        // Extract named config for this componentId, or fall back to unnamed
        let slicerConfig: any = null;
        if (componentId && config.namedSlicerOptions?.[componentId]) {
          slicerConfig = config.namedSlicerOptions[componentId];
        } else if (config.slicerOptions) {
          slicerConfig = config.slicerOptions;
        }

        // Apply config values (only override if not already set via attributes)
        if (slicerConfig) {
          if (slicerConfig.field && !field) field = slicerConfig.field;
          if (slicerConfig.label) label = slicerConfig.label;
          if (slicerConfig.sort) sort = slicerConfig.sort;
          if (slicerConfig.maxValues != null) maxValues = slicerConfig.maxValues;
          if (slicerConfig.showSearch != null) showSearch = slicerConfig.showSearch;
          if (slicerConfig.showCount != null) showCount = slicerConfig.showCount;
          if (slicerConfig.control === 'select' || slicerConfig.control === 'multiselect') control = slicerConfig.control;
          if (slicerConfig.height) height = slicerConfig.height;
          if (slicerConfig.defaultValue?.length > 0) defaultValue = slicerConfig.defaultValue;
        }

        // Store raw DSL for display
      } catch (e: any) {
        console.warn('rb-slicer: Failed to fetch config', e);
      }
    }

    // Apply default selections
    if (defaultValue.length > 0 && selectedValues.length === 0) {
      selectedValues = [...defaultValue];
    }

    // The dashboard may hand over the picks while the first list is still on its way: then it is read again.
    lastParamsKey = JSON.stringify(reportParams || {});
    await loadDistinctValues();
    selfFetchReady = Boolean(reportId && apiBaseUrl);
  });

  onDestroy(() => stopFollowing?.());

  function findHostElement(): Element | null {
    const el = document.querySelector(`rb-slicer[component-id="${componentId}"]`);
    if (el) return el;
    return document.querySelector(`rb-slicer[field="${field}"]`);
  }

  /**
   * Extract distinct values from a data array (Mode 1 or Mode 2 report-mode). A row of the slicer's
   * own value query (`buildDistinctValuesSql`) carries its value's number of rows in `slicer_count`;
   * any other row counts once.
   */
  function extractDistinctValuesFromData(rows: Record<string, any>[]) {
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (row[field] != null) {
        const val = String(row[field]);
        const counted = Number(row.slicer_count);
        const n = row.slicer_count != null && Number.isFinite(counted) ? counted : 1;
        counts.set(val, (counts.get(val) || 0) + n);
      }
    }
    allValues = [...counts.entries()].map(([value, count]) => ({ value, count }));
    applySortAndLimit();
    written = writerOfPicks(field, rows.map((row) => row[field]).filter((value) => value != null));
  }

  /** Apply sort order and maxValues limit to allValues */
  function applySortAndLimit() {
    // Numbers in the order of numbers: 9 before 10.
    const isNumbers = allValues.every(({ value }) => value.trim() !== '' && Number.isFinite(Number(value)));
    const compare = (a: { value: string }, b: { value: string }) => (isNumbers ? Number(a.value) - Number(b.value) : a.value.localeCompare(b.value));
    if (sort === 'asc') allValues.sort(compare);
    else if (sort === 'desc') allValues.sort((a, b) => compare(b, a));
    else if (sort === 'count_desc') allValues.sort((a, b) => (b.count || 0) - (a.count || 0));

    if (allValues.length > maxValues) allValues = allValues.slice(0, maxValues);
  }

  async function loadDistinctValues() {
    if (!field) { loading = false; return; }

    loading = true;
    error = null;

    try {

      if (reportId && apiBaseUrl) {
        // Report mode: fetch data and extract distinct values
        const dataQueryParams = reportQuery(reportParams);
        if (componentId) dataQueryParams.set('componentId', componentId);
        if (testMode) dataQueryParams.set('testMode', 'true');
        const dataResult: any = await client().data(reportId, dataQueryParams);
        const rows = Array.isArray(dataResult) ? dataResult : (dataResult?.data || []);

        extractDistinctValuesFromData(rows);
        applySlicerNarrowing();

        dispatch('dataFetched', {
          data: rows,
          totalRows: allValues.length,
          executionTimeMs: dataResult?.executionTimeMs || 0,
          field,
          componentId,
        });
      }
    } catch (e: any) {
      error = e.message || 'Failed to load values';
      dispatch('fetchError', { message: error, field, componentId });
    } finally {
      loading = false;
    }
  }

  /**
   * The greys on a published dashboard, read off this slicer's own list (the canvas reads them the same
   * way, `slicerGreys`). It is fetched through the report, so a share link's locked parameters hold.
   * Its value query carries the OTHER slicers' conditions (`slicerNarrowingLines`), so the list it gets back while nothing is picked is every value it could
   * ever show - its baseline - and the shorter list it gets once another slicer has a pick is the
   * values that still answer rows. The difference is the greys, and the baseline stays on screen:
   * a value that answers nothing is greyed, never taken away, or the next click could not be made.
   *
   * Its own pick narrows nothing here, because its own field is not in its query. A slicer that first
   * loads with picks already in place has no baseline to compare against and simply shows the
   * narrowed list; nothing is greyed until it has seen the whole one.
   */
  function applySlicerNarrowing() {
    const params = reportParams || {};
    const anyPicked = Object.keys(params)
      .some(k => isSlicerParamName(k) && String(params[k] ?? '') !== '');

    if (!anyPicked) {
      // Nothing is picked anywhere, so this list is the whole one, whatever else changed: the only
      // parameters a slicer's value query holds are the other slicers' (`buildDistinctValuesSql`), so a
      // filter bar moving cannot take a value out of it and cannot make this baseline stale.
      baselineValues = allValues.map(v => ({ ...v }));
      excludedValues = null;
      return;
    }
    if (!baselineValues) { excludedValues = null; return; }

    // Cut by its numbers of rows, the shorter list does not say of the others that they have none.
    const isOpen = sort === 'count_desc' && allValues.length >= maxValues;
    const stillAnswering = new Map(allValues.map(v => [v.value, v.count]));
    allValues = baselineValues.map(v => ({ value: v.value, count: stillAnswering.get(v.value) ?? (isOpen ? undefined : 0) }));
    excludedValues = isOpen ? null : baselineValues.filter(v => !stillAnswering.has(v.value)).map(v => v.value);
  }

  function getState(value: string, selected: string[], excluded: string[] | null): 'selected' | 'associated' | 'excluded' {
    if (selected.includes(value)) return 'selected';
    return excluded?.includes(value) ? 'excluded' : 'associated';
  }

  /**
   * An arbitrary value as characters an HTML id may hold, the way `RbParameters.safeId` does it,
   * so a test reaches one value of one slicer by its own id.
   */
  function safeId(value: any): string {
    return String(value).replace(/[^a-zA-Z0-9_-]/g, '_');
  }

  /** Which slicer this is, for its ids: the component it was published as, else the field it shows. */
  $: idBase = safeId(componentId || field);

  function handleClick(value: string) {
    const isSelected = selectedValues.includes(value);
    isOwnClick = true;
    // One event, on this element: both hosts listen on the slicer itself - the canvas's
    // `SlicerWidget` and a published dashboard's page, which attaches to every slicer it injected
    // (`RbReport.listenToSlicers`). Nothing listens further up, so the event does not need to
    // leave the slicer, and dispatching it a second time to make it bubble would have the canvas
    // count the same click twice and toggle the value straight back.
    dispatch('slicerSelect', {
      field,
      value,
      action: isSelected ? 'deselect' : 'select',
      multiSelect,
    });
  }

  /** Asks for its rows again, with these parameters over its own. */
  export function reload(params: Record<string, string> = {}) {
    if (Object.keys(params).length) reportParams = { ...reportParams, ...params };
    loadDistinctValues();
  }

  // A pick in another slicer changes which of this slicer's values answer rows, and a dashboard hands
  // the picks to its slicers as parameters (`RbReport.applySlicerSelections`), so the slicer reads its list
  // again whenever those parameters change. The data-push mode (`selfFetchReady` stays false) has no
  // list of its own to read and is left alone.
  $: if (selfFetchReady) {
    const paramsKey = JSON.stringify(reportParams || {});
    if (paramsKey !== lastParamsKey) {
      lastParamsKey = paramsKey;
      loadDistinctValues();
    }
  }

  $: filteredValues = searchQuery
    ? allValues.filter(v => [written(v.value), v.value].some(text => text.toLowerCase().includes(searchQuery.toLowerCase())))
    : allValues;

  /** The values that stand first: those picked when the slicer opened, or picked elsewhere. */
  let first: string[] = [];
  let isOwnClick = false;
  $: placeFirst(selectedValues);
  /** A click in the list leaves the list where it is: the next value stays under the hand. */
  function placeFirst(picked: string[]) {
    if (!isOwnClick) first = [...picked];
    isOwnClick = false;
  }

  // What the other slicers leave without rows stands last.
  $: sortedValues = [...filteredValues].sort((a, b) => placeOf(a.value, first, excludedValues) - placeOf(b.value, first, excludedValues));
  const placeOf = (value: string, before: string[], excluded: string[] | null) =>
    (before.includes(value) ? 0 : excluded?.includes(value) && !selectedValues.includes(value) ? 2 : 1);

  // Reactive: if data prop changes after mount (Mode 1), re-extract values
  $: if (data && data.length > 0 && field) {
    extractDistinctValuesFromData(data);
  }
</script>

<style>
  :host {
    display: block;
    width: 100%;
  }
  /* Theme-inheriting & framework-agnostic: container/surfaces inherit the page,
     text uses currentColor, structure is derived from currentColor via color-mix.
     A host MAY override: rb-slicer { --rb-border / --rb-surface / --rb-accent }.
     No daisyUI / Tailwind hardcoded. */
  .rb-slicer {
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 13px;
    border: 1px solid var(--rb-border, color-mix(in srgb, currentColor 18%, transparent));
    border-radius: 8px;
    overflow: hidden;
    background: transparent;
    color: inherit;
  }
  .slicer-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--rb-border, color-mix(in srgb, currentColor 18%, transparent));
    background: color-mix(in srgb, currentColor 6%, transparent);
  }
  .slicer-label {
    font-weight: 600;
    font-size: 12px;
    color: inherit;
    flex: 1 1 auto;
  }
  /* Beside the label where there is room, else under it. */
  .slicer-search {
    font-size: 11px;
    border: 1px solid var(--rb-border, color-mix(in srgb, currentColor 22%, transparent));
    border-radius: 4px;
    padding: 3px 6px;
    outline: none;
    flex: 1 1 70px;
    min-width: 0;
    max-width: 160px;
    box-sizing: border-box;
    background: transparent;
    color: inherit;
  }
  .slicer-search:focus {
    border-color: var(--rb-accent, var(--color-primary, #2171b5));
  }
  .slicer-list {
    overflow-y: auto;
  }
  .slicer-item {
    display: flex;
    align-items: center;
    padding: 5px 10px;
    cursor: pointer;
    transition: background 0.1s;
    border: none;
    background: none;
    width: 100%;
    text-align: left;
    font-size: 12px;
    color: inherit;
  }
  .slicer-item:hover {
    background: color-mix(in srgb, currentColor 8%, transparent);
  }
  .slicer-item.selected {
    background: var(--rb-accent, color-mix(in srgb, currentColor 16%, transparent));
    color: var(--rb-accent-text, inherit);
    font-weight: 600;
  }
  .slicer-item.excluded {
    color: color-mix(in srgb, currentColor 60%, transparent);
    opacity: 0.5;
  }
  .slicer-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    margin-right: 8px;
    flex-shrink: 0;
  }
  .slicer-dot.selected { background: var(--rb-accent, var(--color-primary, #2171b5)); }
  .slicer-dot.associated { background: color-mix(in srgb, currentColor 25%, transparent); }
  .slicer-dot.excluded { background: color-mix(in srgb, currentColor 40%, transparent); }
  .slicer-value { flex: 1; }
  .slicer-item-count {
    font-size: 10px;
    color: color-mix(in srgb, currentColor 60%, transparent);
    margin-left: 4px;
  }
  .slicer-loading, .slicer-error {
    padding: 12px;
    text-align: center;
    font-size: 12px;
    color: var(--color-base-content, #64748b);
  }
  .slicer-error { color: var(--color-error, #dc2626); }
  .slicer-footer {
    font-size: 11px;
    color: color-mix(in srgb, currentColor 60%, transparent);
    padding: 4px 10px;
    border-top: 1px solid var(--rb-border, color-mix(in srgb, currentColor 18%, transparent));
    text-align: right;
  }
</style>

<!-- Ids, so a test clicks one value of one slicer and reads what that value is showing:
     `slicer-<slicer>`, `slicerSearch-<slicer>`, `slicerValue-<slicer>-<value>` (its `data-state` is
     selected / associated / excluded) and `slicerCount-<slicer>`, where <slicer> is the component id a
     dashboard published it under, or its field. -->
<div id="slicer-{idBase}" class="rb-slicer" bind:this={container}>
  <div class="slicer-header">
    <span class="slicer-label">{effectiveLabel}</span>
    {#if effectiveShowSearch}
      <input
        id="slicerSearch-{idBase}"
        class="slicer-search"
        type="text"
        placeholder="Search..."
        bind:value={searchQuery}
      />
    {/if}
  </div>

  {#if loading}
    <div id="slicerLoading-{idBase}" class="slicer-loading">Loading...</div>
  {:else if error}
    <div id="slicerError-{idBase}" class="slicer-error">{error}</div>
  {:else}
    <div class="slicer-list" style={heightStyle}>
      {#each sortedValues as item}
        {@const state = getState(item.value, selectedValues, excludedValues)}
        <button
          id="slicerValue-{idBase}-{safeId(item.value)}"
          data-state={state}
          class="slicer-item {state}"
          aria-pressed={state === 'selected'}
          on:click={() => handleClick(item.value)}
        >
          <span class="slicer-dot {state}"></span>
          <span class="slicer-value">{written(item.value)}</span>
          {#if showCount && item.count != null}
            <span class="slicer-item-count">({item.count})</span>
          {/if}
        </button>
      {/each}
    </div>
    <div id="slicerCount-{idBase}" class="slicer-footer">{allValues.length >= maxValues ? 'The first ' : ''}{allValues.length} {allValues.length === 1 ? 'value' : 'values'}</div>
  {/if}
</div>
