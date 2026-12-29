<svelte:options customElement="rb-pivot-table" accessors={true} />

<!-- @component A report's rows as a pivot table or pivot chart, aggregated in the browser or on the server, with the fields around it for a reader who arranges them. -->

<script lang="ts">
  import { onMount, afterUpdate, onDestroy, tick, createEventDispatcher } from 'svelte';
  import { reportQuery } from '../shared/report-query';
  import { rbClient } from '../shared/rb-client';
  import { NO_NAME, summaryOf } from '../shared/pivot-fields';
  import { nameForReader } from '../shared/column-titles';
  import type { CellFormat } from '../shared/cell-format';
  import { onThemeChange, pageColors } from '../shared/color-under';
  import { followDashboard, type DashboardValues } from '../shared/dashboard-values';
  import { writeNumber } from '../shared/number-format';
  import { PivotData, aggregators as defaultAggregators, aggregationLabel, getSort, sortAs } from './services/pivot-data';
  import { pivotTableHTML, pivotTableOf, pivotTableTSV, type PivotTable } from './services/pivot-table';
  import { getChartConfigForRenderer, renderers, pivotTypes } from './services/pivot-renderers';
  import type {
    PivotTableProps,
    PivotTableState,
    PivotOptions,
    ExcludedValues,
    SortOrder,
    AggregatorFactory,
    PivotEngine
  } from './services/pivot-types';
  import { buildServerPivotRequest } from './services/pivot-api';
  import type { ServerPivotResponse } from './services/pivot-api';

  // ============================================================================
  // Derived Attribute Expression Parser
  // Converts string expressions (from JSON config) to JS functions.
  // Supports: dateFormat(fieldName, "formatStr")
  //   %Y = 4-digit year, %y = 2-digit year, %m = month (01-12),
  //   %d = day (01-31), %q = quarter (1-4)
  // ============================================================================
  function parseDerivedAttributeExpressions(
    raw: Record<string, any>
  ): Record<string, (record: Record<string, any>) => any> {
    const result: Record<string, (record: Record<string, any>) => any> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value === 'function') {
        result[key] = value;
      } else if (typeof value === 'string') {
        const match = value.match(/^dateFormat\((\w+),\s*"([^"]+)"\)$/);
        if (match) {
          const field = match[1];
          const fmt = match[2];
          result[key] = (record: Record<string, any>) => {
            const dateStr = record[field];
            if (!dateStr) return null;
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return null;
            return fmt
              .replace('%Y', String(d.getFullYear()))
              .replace('%y', String(d.getFullYear()).slice(-2))
              .replace('%m', String(d.getMonth() + 1).padStart(2, '0'))
              .replace('%d', String(d.getDate()).padStart(2, '0'))
              .replace('%q', String(Math.ceil((d.getMonth() + 1) / 3)));
          };
        }
      }
    }
    return result;
  }

  // ============================================================================
  // Sorters Config Parser
  // Converts array values from JSON config to sortAs() functions.
  // JSON sends { region: ["West", "Central", "East"] } but the component
  // expects { region: sortAs(["West", "Central", "East"]) }.
  // ============================================================================
  function parseSortersFromConfig(raw: Record<string, any>): any {
    const result: Record<string, any> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value === 'function') {
        result[key] = value;
      } else if (Array.isArray(value)) {
        result[key] = sortAs(value);
      }
    }
    return result;
  }

  // ============================================================================
  // Hybrid Mode Props - when reportId is provided, component self-fetches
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
  // Pivot Table Configuration Props
  // ============================================================================
  
  export let data: Record<string, any>[] = [];
  export let rows: string[] = [];
  export let cols: string[] = [];
  /** The fields in the cells. */
  export let values: string[] = [];
  /** How the cells are computed, as a word: `count`, `sum`, `average`, ... Without one each value is summarized as its name asks: amounts add up, prices and rates are averaged. */
  export let aggregation: string = '';
  /** How the pivot is shown, as a word: `table`, `heatmap`, `groupedColumnChart`, ... */
  export let type: string = 'table';
  /** Show the total of each row, on the right (default on). A value that does not add up has none. */
  export let rowTotals: boolean = true;
  /** Show the total of each column, at the bottom (default on). A value that does not add up has none. */
  export let colTotals: boolean = true;
  /** Show what each group of rows comes to, when `rows` has more than one field. */
  export let subtotals: boolean = false;
  /** The fields stand around the table, for a reader to drag, filter and summarize otherwise (default on). */
  export let fieldList: boolean = true;
  /** What a field is called, by its name; a name nobody titled is written the way a reader writes it. */
  export let columnTitles: Record<string, string> = {};
  /** How the numbers or the names of a field are written, by its name, with the words of a table's columns. */
  export let columnFormats: Record<string, CellFormat> = {};
  /** The currency of money that names none. */
  export let currency: string = '';
  /** The values left out, per field: `{ status: ['Inactive', 'Pending'] }`. */
  export let exclude: ExcludedValues = {};
  export let rowOrder: SortOrder = 'key_a_to_z';
  export let colOrder: SortOrder = 'key_a_to_z';
  /** The pivot's own tuning: hidden fields, menu limit, sort orders, derived fields. */
  export let options: PivotOptions = {};
  // New props for extensibility
  export let aggregators: Record<string, AggregatorFactory> = {};

  // "browser" = download all data, aggregate client-side
  // "duckdb" or "clickhouse" = aggregate server-side, only send results
  /** Where the cells are worked out: `browser`, `duckdb` or `clickhouse`. Without it, where the report's connection does it best. */
  export let engine: PivotEngine | '' = '';
  /** How many rows its query reads at most (`row-limit`): a pivot of as many says that its numbers are of these. */
  export let rowLimit: number = 0;
  /** Being arranged on a canvas: what is said of the rows also says what to do about it. */
  export let interactive: boolean = false;
  // What the server found the report's connection to be.
  let detectedEngine: PivotEngine = 'browser';
  $: usedEngine = engine || detectedEngine;

  // On a published dashboard the reader is shown the answer, not how the server worked it out: the
  // "Server-side processing" line is for the pages that explain the engines (the docs' warehouse
  // page), and on a demo it read as debugging output.
  let onPublishedDashboard = false;

  // ============================================================================
  // Internal state for self-fetch mode
  // ============================================================================
  let loading = false;
  let error: string | null = null;

  // The DSL source: configLoaded hands it to the host (a Configuration tab shows it).
  let configDsl = '';

  // Server-side pivot response metadata
  let serverMetadata: ServerPivotResponse['metadata'] | null = null;

  // ============================================================================
  // Internal State
  // ============================================================================
  
  let container: HTMLDivElement;
  /** What the dashboard around it says for all its widgets. */
  let dashboard: DashboardValues = {};
  let stopFollowing: (() => void) | undefined;
  let stopWatchingTheme: (() => void) | undefined;
  let outputContainer: HTMLDivElement;
  let chartCanvas: HTMLCanvasElement;
  let chartInstance: any = null;
  
  // Materialized data
  let attrValues: Record<string, Record<string, number>> = {};
  let materializedInput: Record<string, any>[] = [];
  
  // UI State
  let unusedOrder: string[] = [];
  let zIndices: Record<string, number> = {};
  let maxZIndex = 1000;
  let openDropdown: string | false = false;
  let openFilterBox: string | null = null;
  let filterText: string = '';
  
  // Drag state
  let draggedAttr: string | null = null;

  const dispatch = createEventDispatcher();

  // ============================================================================
  // Sort Icons
  // ============================================================================
  
  const sortIcons: Record<SortOrder, { rowSymbol: string; colSymbol: string; next: SortOrder }> = {
    'key_a_to_z': { rowSymbol: '↕', colSymbol: '↔', next: 'value_a_to_z' },
    'key_z_to_a': { rowSymbol: '↕', colSymbol: '↔', next: 'value_a_to_z' },
    'value_a_to_z': { rowSymbol: '↓', colSymbol: '→', next: 'value_z_to_a' },
    'value_z_to_a': { rowSymbol: '↑', colSymbol: '←', next: 'key_a_to_z' },
    'as_in_data': { rowSymbol: '↕', colSymbol: '↔', next: 'key_a_to_z' },
  };

  // ============================================================================
  // Computed Values
  // ============================================================================
  
  // Merge default aggregators with custom ones (custom overrides default)
  $: mergedAggregators = { ...defaultAggregators, ...aggregators };

  // The pivot's own tuning, read from `options` (a one-item list may come as a plain value).
  const listOf = (value: string[] | string | undefined): string[] =>
    Array.isArray(value) ? value : value == null ? [] : [value];
  $: hiddenAttributes = listOf(options.hiddenAttributes);
  $: hiddenFromAggregators = listOf(options.hiddenFromAggregators);
  $: hiddenFromDragDrop = listOf(options.hiddenFromDragDrop);
  $: unusedOrientationCutoff = options.unusedOrientationCutoff ?? 85;
  $: menuLimit = options.menuLimit ?? 500;
  $: sorters = parseSortersFromConfig(options.sorters ?? {});
  $: derivedAttributes = parseDerivedAttributeExpressions(options.derivedAttributes ?? {});
  
  $: allAttrs = Object.keys(attrValues);
  
  $: unusedAttrs = allAttrs
    .filter(e => !rows.includes(e) && !cols.includes(e) && !hiddenAttributes.includes(e) && !hiddenFromDragDrop.includes(e))
    .sort(sortAs(unusedOrder));
  
  $: visibleRows = rows.filter(e => !hiddenAttributes.includes(e) && !hiddenFromDragDrop.includes(e));
  $: visibleCols = cols.filter(e => !hiddenAttributes.includes(e) && !hiddenFromDragDrop.includes(e));
  
  $: unusedLength = unusedAttrs.reduce((r, e) => r + e.length, 0);
  $: horizUnused = unusedLength < unusedOrientationCutoff;
  
  $: aggregatorOptions = Object.keys(mergedAggregators);
  
  /** How many fields the aggregation works on; with one, each value stands in the pivot by itself. */
  $: numValsAllowed = aggregation ? mergedAggregators[aggregation]?.([])?.()?.numInputs || 0 : 1;
  $: valuePickers = numValsAllowed === 1 ? [...values, ''] : Array.from({ length: numValsAllowed }, (_, i) => values[i] ?? '');

  $: titleOf = (field: string) => columnTitles[field] || nameForReader(field);
  
  $: valOptions = allAttrs.filter(e => !hiddenAttributes.includes(e) && !hiddenFromAggregators.includes(e));
  
  $: rendererInfo = renderers[type] || renderers.table;
  $: isTableRenderer = rendererInfo.type === 'table';
  $: isChartRenderer = rendererInfo.type === 'chart';

  // ============================================================================
  // PivotData Computation
  // ============================================================================

  // The rows are materialized before the pivot is computed: the next statement reads
  // `materializedInput`, which materializeInput assigns, and Svelte runs the `$:` statements in the
  // order they are written (it cannot see an assignment made inside a function). Written after the
  // pivot, a new set of rows was only taken up one update later, and the pivot stayed on the old ones.
  $: if (data) {
    materializeInput(data, derivedAttributes);
  }

  /** What the pivot is made of. */
  $: ask = {
    data: materializedInput,
    aggregators: mergedAggregators,
    aggregation,
    cols,
    rows,
    values,
    exclude,
    sorters,
    derivedAttributes,
    rowOrder,
    colOrder,
    columnTitles,
    columnFormats,
    currency,
    dashboard,
    isWorkedOut: usedEngine !== 'browser' && !!reportId && serverMetadata !== null,
  };
  /** The pivot itself, made when it is drawn or asked for: a host sets its properties one by one, and each would make it anew. */
  let made: { of: unknown; table: PivotTable } | undefined;
  function tableNow(): PivotTable {
    if (made?.of !== ask) made = { of: ask, table: pivotTableOf(ask) };
    return made.table;
  }

  // ============================================================================
  // Server-side Processing (Auto-Detect or Explicit Engine)
  // ============================================================================

  // Reactive statement to trigger server-side pivot when conditions are met.
  // Dependencies must be inlined — Svelte can't see inside function calls.
  // Re-fires on any pivot parameter change so server re-aggregates.
  // Debounced to avoid rapid cancellations during config loading.
  let _serverPivotTimer: any = null;
  // The server makes one number of each cell and has to be told how; it makes them all the same way.
  $: serverAggregation = aggregation || (values.length > 0 ? summaryOf(values[0], [], false) : 'count');
  $: if (usedEngine !== 'browser' && reportId && rows && cols && values && serverAggregation && exclude && rowOrder && colOrder) {
    clearTimeout(_serverPivotTimer);
    _serverPivotTimer = setTimeout(() => executePivotOnServer(), 150);
  }

  // The server pivot this table is waiting for, if any.
  let pivotAsked: AbortController | null = null;

  async function executePivotOnServer() {
    let asked: AbortController | null = null;
    if (!reportId) {
      error = 'reportId is required for server-side processing';
      return;
    }

    loading = true;
    error = null;
    serverMetadata = null;

    try {
      // Server resolves connectionId + tableName from reportId internally
      const engineToUse = usedEngine as 'duckdb' | 'clickhouse' | undefined;

      const request = buildServerPivotRequest({
        rows,
        cols,
        values,
        aggregation: serverAggregation,
        exclude,
        rowOrder,
        colOrder,
      }, engineToUse, componentId || undefined, Object.fromEntries(reportQuery(reportParams)));

      // A newer pivot replaces the one still asked: only the last layout is shown.
      pivotAsked?.abort();
      asked = new AbortController();
      pivotAsked = asked;
      const response = await client().pivot<ServerPivotResponse>(reportId, request, asked.signal);

      // Check if backend returned 'browser' engine (non-OLAP connection)
      if ((response as any).engine === 'browser') {
        dispatch('pivotEngineDetected', { detectedEngine: 'browser' });
        loading = false;
        return;
      }

      // Inject missing columns so PivotData discovers all draggable fields.
      // Server returns only GROUP BY dimensions + aggregated value, but the source
      // table has more columns (continent, employee_name, etc.) that users can drag.
      const serverData = response.data;
      const availableCols = response.metadata.availableColumns;
      if (availableCols && availableCols.length > 0 && serverData.length > 0) {
        const existingKeys = new Set(Object.keys(serverData[0]));
        const missingCols = availableCols.filter(c => !existingKeys.has(c));
        if (missingCols.length > 0) {
          for (const row of serverData) {
            for (const col of missingCols) {
              row[col] = null;
            }
          }
        }
      }

      // Update data with server results
      data = serverData;
      serverMetadata = response.metadata;

      dispatch('pivotExecuted', { metadata: serverMetadata });

    } catch (err: any) {
      if (asked?.signal.aborted) return;
      error = err.message || 'Failed to execute server-side pivot';
      console.error('[rb-pivot-table] Server-side pivot error:', err);
      dispatch('fetchError', { message: error });
    } finally {
      if (pivotAsked === asked) {
        pivotAsked = null;
        loading = false;
      }
    }
  }

  // ============================================================================
  // Lifecycle
  // ============================================================================
  
  onMount(async () => {
    stopFollowing = followDashboard(container, (values) => { dashboard = values; });
    stopWatchingTheme = onThemeChange(takePageColors);
    await tick();
    injectStyles();
    
    // Read attributes directly from host element (Svelte props may not be populated yet)
    // Navigate from container up through shadow DOM to host element
    const shadowRoot = container?.getRootNode();
    const hostEl = (shadowRoot as ShadowRoot)?.host;
    onPublishedDashboard = !!hostEl?.closest?.('.rb-report-dashboard');
    if (hostEl) {
      if (!reportId) reportId = hostEl.getAttribute('report-id') || '';
      if (!apiBaseUrl) apiBaseUrl = hostEl.getAttribute('api-base-url') || '';
      if (!embedToken) embedToken = hostEl.getAttribute('embed-token') || '';
      if (!Object.keys(reportParams).length) {
        const rp = hostEl.getAttribute('report-params');
        if (rp) try { reportParams = JSON.parse(rp); } catch(e) {}
      }
      if (!testMode) {
        const tm = hostEl.getAttribute('test-mode');
        if (tm === 'true' || tm === '') testMode = true;
      }
      if (!componentId) componentId = hostEl.getAttribute('component-id') || '';
      if (!engine) engine = (hostEl.getAttribute('engine') || '') as PivotEngine | '';
      if (!rowLimit) rowLimit = Number(hostEl.getAttribute('row-limit')) || 0;
    }
    
    // ========================================================================
    // Hybrid Mode: if reportId provided, self-fetch config + optionally data
    // ========================================================================
    if (reportId && apiBaseUrl) {
      loading = true;
      error = null;

      try {
        // Fetch config (deduplicated across all rb-pivot-table instances with same report-id)
        const config = await client().config(reportId);
        applyConfig(config);
        if (config.pivotEngineMode) detectedEngine = config.pivotEngineMode as PivotEngine;

        // The browser works the cells out from all the rows; a server engine is asked for the cells alone
        // (executePivotOnServer, as soon as the engine is known).
        if ((engine || detectedEngine) === 'browser') {
          // Build data URL with user params + testMode + componentId
          const dataQueryParams = reportQuery(reportParams);
          if (testMode) dataQueryParams.set('testMode', 'true');
          if (componentId) dataQueryParams.set('componentId', componentId);
          const dataResult: any = await client().data(reportId, dataQueryParams);
          // Backend returns { data: [...] }, extract the array
          data = Array.isArray(dataResult) ? dataResult : (dataResult?.data || []);

          dispatch('dataFetched', {
            data,
            executionTimeMs: dataResult?.executionTimeMs || 0,
            totalRows: dataResult?.totalRows || data.length,
            truncated: dataResult?.truncated || false,
            reportColumnNames: dataResult?.reportColumnNames || [],
          });
        }

        // Dispatch event so host page knows config is ready
        dispatch('configLoaded', { configDsl, config });

      } catch (err: any) {
        error = err.message || 'Failed to load report';
        console.error('rb-pivot-table self-fetch error:', err);
        dispatch('fetchError', { message: error });
        loading = false;
        return;
      }
      loading = false;
    }
  });

  /** Only when something of the drawing changed, or the box it stands in (`fieldList`, `horizUnused`), and once for all that is set together. */
  $: wanted = { ask, type, rowTotals, colTotals, subtotals, fieldList, horizUnused };
  let drawn: unknown;
  let willDraw = false;
  afterUpdate(() => {
    if (willDraw || wanted === drawn) return;
    willDraw = true;
    queueMicrotask(() => {
      willDraw = false;
      drawn = wanted;
      renderOutput();
    });
  });

  onDestroy(() => {
    stopFollowing?.();
    stopWatchingTheme?.();
    destroyChart();
  });

  /** The pivot a report's config describes: the one of this component, or the report's only one. */
  function applyConfig(config: any) {
    const said = (componentId && config.namedPivotTableOptions?.[componentId]) || config.pivotTableOptions;
    if (said) {
      if (said.rows) rows = said.rows;
      if (said.cols) cols = said.cols;
      if (said.values) values = said.values;
      if (said.aggregation) aggregation = said.aggregation;
      if (said.type) type = said.type;
      if (said.exclude) exclude = said.exclude;
      if (said.rowOrder) rowOrder = said.rowOrder;
      if (said.colOrder) colOrder = said.colOrder;
      if (said.rowTotals != null) rowTotals = said.rowTotals;
      if (said.colTotals != null) colTotals = said.colTotals;
      if (said.subtotals != null) subtotals = said.subtotals;
      if (said.fieldList != null) fieldList = said.fieldList;
      if (said.columnTitles) columnTitles = said.columnTitles;
      if (said.columnFormats) columnFormats = said.columnFormats;
      if (said.currency) currency = said.currency;
      if (said.options) options = said.options;
    }
    // The DSL itself, for a page that shows it.
    if (config.pivotTableDsl) configDsl = config.pivotTableDsl;
  }

  // ============================================================================
  // Data Materialization
  // ============================================================================
  
  function materializeInput(nextData: any, derivedAttributes: Record<string, (record: Record<string, any>) => any>) {
    const newAttrValues: Record<string, Record<string, number>> = {};
    const newMaterializedInput: Record<string, any>[] = [];
    let recordsProcessed = 0;

    PivotData.forEachRecord(nextData, derivedAttributes, (record) => {
      newMaterializedInput.push(record);
      
      for (const attr of Object.keys(record)) {
        if (!(attr in newAttrValues)) {
          newAttrValues[attr] = {};
          if (recordsProcessed > 0) {
            newAttrValues[attr]['null'] = recordsProcessed;
          }
        }
      }
      
      for (const attr in newAttrValues) {
        const value = attr in record ? String(record[attr]) : 'null';
        if (!(value in newAttrValues[attr])) {
          newAttrValues[attr][value] = 0;
        }
        newAttrValues[attr][value]++;
      }
      
      recordsProcessed++;
    });

    attrValues = newAttrValues;
    materializedInput = newMaterializedInput;
  }

  // ============================================================================
  // Rendering
  // ============================================================================
  
  function renderOutput() {
    if (!outputContainer) return;
    // The table can stand in another box than before: the fields were put around it, or taken away.
    if (chartCanvas && !outputContainer.contains(chartCanvas)) destroyChart();

    try {
      if (isTableRenderer) {
        destroyChart();
        outputContainer.innerHTML = pivotTableHTML(tableNow(), {
          heatmapMode: rendererInfo.heatmapMode,
          showRowTotals: rowTotals,
          showColTotals: colTotals,
          showSubtotals: subtotals,
        });
        takePageColors();
      } else if (isChartRenderer) {
        renderChart();
      }
    } catch (err) {
      console.error('rb-pivot-table render error:', err);
      outputContainer.innerHTML = `<div class="pvtError">Error rendering: ${err}</div>`;
      dispatch('renderError', { message: String(err) });
    }
  }
  
  function takePageColors() {
    container.style.setProperty('--pvt-surface', colourBehind(container));
    if (chartInstance) renderChart();
  }

  /** The colour the table lies on: the names that stay in sight cover the numbers that pass under them. */
  function colourBehind(element: Element): string {
    for (let at: Element | null = element; at; at = at.parentElement ?? at.assignedSlot ?? (at.getRootNode() as ShadowRoot).host ?? null) {
      const colour = getComputedStyle(at).backgroundColor;
      if (colour && colour !== 'transparent' && !/^rgba\(.*, 0(\.\d+)?\)$|\/ 0(\.\d+)?\)$/.test(colour)) return colour;
    }
    return 'Canvas';
  }

  async function renderChart() {
    if (!outputContainer) return;
    
    // Ensure canvas exists
    if (!chartCanvas) {
      outputContainer.innerHTML = '<canvas></canvas>';
      chartCanvas = outputContainer.querySelector('canvas')!;
      if (!chartCanvas) return;
    }

    const [value] = tableNow().values;
    const config = getChartConfigForRenderer(type, value.pivot, value.title, pageColors(container));
    
    try {
      const mod = await import('chart.js/auto');
      const ChartCtor = (mod as any).Chart || (mod as any).default || mod;
      
      if (chartInstance) {
        // Update existing chart
        chartInstance.config.type = config.type;
        chartInstance.config.data = config.data;
        chartInstance.config.options = config.options;
        chartInstance.update();
      } else {
        // Create new chart
        const ctx2d = chartCanvas?.getContext('2d');
        if (!ctx2d) return;
        chartInstance = new ChartCtor(ctx2d, config);
      }
    } catch (err) {
      console.error('Chart.js error:', err);
      outputContainer.innerHTML = `<div class="pvtError">Chart error: ${err}</div>`;
      dispatch('renderError', { message: String(err) });
    }
  }

  function destroyChart() {
    if (chartInstance) {
      try { chartInstance.destroy(); } catch (e) {}
      chartInstance = null;
      chartCanvas = null as any;
    }
  }

  // ============================================================================
  // State Update & onChange
  // ============================================================================
  
  function emitChange() {
    const state: PivotTableState = {
      rows,
      cols,
      values,
      aggregation,
      type,
      exclude,
      rowOrder,
      colOrder,
    };
    dispatch('change', state);
  }

  function setType(word: string) {
    type = word;
    openDropdown = false;
    emitChange();
  }

  function setAggregation(word: string) {
    aggregation = word;
    openDropdown = false;
    emitChange();
  }

  /** The value at this place; without a field it is taken out. */
  function setVal(index: number, field: string) {
    values = [...values.slice(0, index), ...(field ? [field] : []), ...values.slice(index + 1)];
    openDropdown = false;
    emitChange();
  }

  function toggleRowOrder() {
    rowOrder = sortIcons[rowOrder].next;
    emitChange();
  }

  function toggleColOrder() {
    colOrder = sortIcons[colOrder].next;
    emitChange();
  }

  // ============================================================================
  // Filter Box
  // ============================================================================
  
  function toggleFilterBox(attr: string) {
    if (openFilterBox === attr) {
      openFilterBox = null;
    } else {
      openFilterBox = attr;
      filterText = '';
      moveToTop(attr);
    }
  }

  function moveToTop(attr: string) {
    maxZIndex++;
    zIndices = { ...zIndices, [attr]: maxZIndex };
  }

  function matchesFilter(x: string): boolean {
    return x.toLowerCase().trim().includes(filterText.toLowerCase().trim());
  }

  /** `exclude` with this field's values left out; a field with none left out is not named. */
  function withExcluded(attr: string, valuesLeftOut: string[]): ExcludedValues {
    const next: ExcludedValues = { ...exclude };
    delete next[attr];
    if (valuesLeftOut.length > 0) next[attr] = valuesLeftOut;
    return next;
  }

  function toggleValue(attr: string, value: string) {
    const leftOut = exclude[attr] ?? [];
    exclude = withExcluded(attr, leftOut.includes(value) ? leftOut.filter((v) => v !== value) : [...leftOut, value]);
    emitChange();
  }

  function selectOnly(attr: string, value: string) {
    exclude = withExcluded(attr, Object.keys(attrValues[attr] || {}).filter((v) => v !== value));
    emitChange();
  }

  function selectAllFiltered(attr: string) {
    exclude = withExcluded(attr, []);
    emitChange();
  }

  function deselectAllFiltered(attr: string) {
    const shown = Object.keys(attrValues[attr] || {}).filter(matchesFilter);
    exclude = withExcluded(attr, [...new Set([...(exclude[attr] ?? []), ...shown])]);
    emitChange();
  }

  function isValueFiltered(attr: string, value: string): boolean {
    return (exclude[attr] ?? []).includes(value);
  }

  function hasActiveFilter(attr: string): boolean {
    return (exclude[attr] ?? []).length > 0;
  }

  // ============================================================================
  // Drag and Drop
  // ============================================================================
  
  function onDragStart(e: DragEvent, attr: string) {
    draggedAttr = attr;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', attr);
    }
  }

  function onDragOver(e: DragEvent) {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
  }

  function onDropRows(e: DragEvent) {
    e.preventDefault();
    if (!draggedAttr) return;

    moveDimension(draggedAttr, 'rows');  // Use the public API
    draggedAttr = null;
  }

  function onDropCols(e: DragEvent) {
    e.preventDefault();
    if (!draggedAttr) return;

    moveDimension(draggedAttr, 'cols');  // Use the public API
    draggedAttr = null;
  }

  function onDropUnused(e: DragEvent) {
    e.preventDefault();
    if (!draggedAttr) return;

    moveDimension(draggedAttr, 'unused');  // Use the public API
    draggedAttr = null;
  }

  function removeFromRows(attr: string) {
    rows = rows.filter(r => r !== attr);
    emitChange();
  }

  function removeFromCols(attr: string) {
    cols = cols.filter(c => c !== attr);
    emitChange();
  }

  // ============================================================================
  // Public API for programmatic dimension movement (for tests)
  // ============================================================================

  /**
   * Move a dimension to a specific drop zone programmatically.
   * This is the SAME logic that onDropRows/onDropCols/onDropUnused use.
   * @param dimension - Name of the dimension to move
   * @param targetZone - Where to move it: 'rows', 'cols', or 'unused'
   */
  export function moveDimension(dimension: string, targetZone: 'rows' | 'cols' | 'unused'): void {
    switch (targetZone) {
      case 'rows':
        // Remove from cols if present
        cols = cols.filter(c => c !== dimension);
        // Add to rows if not already there
        if (!rows.includes(dimension)) {
          rows = [...rows, dimension];
        }
        break;

      case 'cols':
        // Remove from rows if present
        rows = rows.filter(r => r !== dimension);
        // Add to cols if not already there
        if (!cols.includes(dimension)) {
          cols = [...cols, dimension];
        }
        break;

      case 'unused':
        // Remove from both
        rows = rows.filter(r => r !== dimension);
        cols = cols.filter(c => c !== dimension);
        break;
    }

    // Trigger re-render
    emitChange();
  }

  /**
   * Change the value field programmatically.
   * This is the SAME logic that the dropdown click handler uses.
   * @param valueName - Name of the value field to select (e.g., 'Revenue', 'Profit')
   */
  export function changeValueField(valueName: string): void {
    setVal(0, valueName);
  }

  /**
   * Change how the cells are computed.
   * @param word - The aggregation word (e.g. 'sum', 'average', 'count')
   */
  export function changeAggregation(word: string): void {
    aggregation = word;
    emitChange();
  }

  /**
   * Change how the pivot is shown.
   * @param word - The type word (e.g. 'table', 'groupedColumnChart')
   */
  export function changeType(word: string): void {
    type = word;
    openDropdown = false;
    emitChange();
  }

  /**
   * Set filter values programmatically for a dimension.
   * This is the SAME logic that the filter dialog uses.
   * @param dimensionName - Name of the dimension to filter (e.g., 'Region')
   * @param valuesToExclude - Array of values to exclude/hide from the pivot table
   */
  export function setFilter(dimensionName: string, valuesToExclude: string[]): void {
    exclude = withExcluded(dimensionName, valuesToExclude);
    emitChange();
  }

  // ============================================================================
  // Styles Injection (Shadow DOM)
  // ============================================================================
  
  function injectStyles() {
    const root = container?.getRootNode();
    if (root instanceof ShadowRoot) {
      const style = document.createElement('style');
      style.textContent = PIVOT_CSS;
      root.appendChild(style);
    }
  }

  // ============================================================================
  // Export Functions
  // ============================================================================
  
  export function exportTSV(): string {
    return pivotTableTSV(tableNow());
  }

  /** The rows, columns and cells of its first value. */
  export function getPivotData(): PivotData {
    return tableNow().values[0].pivot;
  }

  export function getState(): PivotTableState {
    return { rows, cols, values, aggregation, type, exclude, rowOrder, colOrder };
  }

  // Public method to fetch data with parameters (for use after initial load)
  /** Asks for its config and rows again, with these parameters over its own. */
  export async function reload(params: Record<string, string> = {}) {
    if (!reportId || !apiBaseUrl) {
      console.warn('rb-pivot-table: reload requires reportId and apiBaseUrl');
      return;
    }
    
    loading = true;
    
    try {
      // Re-fetch config (uses module-level dedup cache)
      applyConfig(await client().config(reportId));

      // Build query string from params (merge reportParams + caller params + componentId)
      const mergedParams = reportQuery({ ...reportParams, ...params });
      if (testMode) mergedParams.set('testMode', 'true');
      if (componentId) mergedParams.set('componentId', componentId);
      const dataResult: any = await client().data(reportId, mergedParams);
      // Backend returns { data: [...] }, extract the array
      data = Array.isArray(dataResult) ? dataResult : (dataResult?.data || []);
      dispatch('dataFetched', {
        data,
        executionTimeMs: dataResult?.executionTimeMs || 0,
        totalRows: dataResult?.totalRows || data.length,
        truncated: dataResult?.truncated || false,
        reportColumnNames: dataResult?.reportColumnNames || [],
      });
    } catch (err: any) {
      error = err.message || 'Failed to fetch data';
      dispatch('fetchError', { message: error });
    }
    loading = false;
  }
  // TODO 5h: an id must be a single whitespace-free token, and a dashboard can hold more
  // than one pivot, so every control id is prefixed with this component's id when it has one.
  const pvtIdToken = (v: unknown) => String(v).replace(/[^A-Za-z0-9_-]+/g, '_');
  $: pvtId = (name: string) => (componentId ? `${componentId}_${name}` : name);
</script>

<!-- ============================================================================ -->
<!-- Template -->
<!-- ============================================================================ -->
{#if loading}
  <div class="rb-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>
    {#if usedEngine !== 'browser'}
      Loading pivot data from server ({usedEngine})...
    {:else}
      Loading...
    {/if}
  </div>
{/if}
{#if error}
  <div class="rb-error" id={componentId ? `widgetError-${componentId}` : undefined}>{error}</div>
{/if}
{#if serverMetadata && usedEngine !== 'browser' && !onPublishedDashboard}
  <div class="rb-server-info">
    ⚡ Server-side processing ({usedEngine}): {serverMetadata.totalRows} rows in {serverMetadata.executionTimeMs}ms
  </div>
{/if}
<!-- What to choose from, behind one button: `base` is its id, and each choice's id is that and the choice. -->
{#snippet menu(base: string, shown: string, chosen: string, choices: { value: string; name: string; id: string }[], choose: (value: string) => void)}
  <div class="pvtDropdown" style="z-index: {openDropdown === base ? maxZIndex + 1 : 1}">
    <button
      type="button"
      class="pvtDropdownValue pvtDropdownCurrent {openDropdown === base ? 'pvtDropdownCurrentOpen' : ''}"
      id={pvtId(base)}
      aria-expanded={openDropdown === base}
      on:click|stopPropagation={() => openDropdown = openDropdown === base ? false : base}
    >
      <span class="pvtDropdownIcon">{openDropdown === base ? '×' : '▾'}</span>
      {shown}
    </button>
    {#if openDropdown === base}
      <div class="pvtDropdownMenu">
        {#each choices as choice}
          <button
            type="button"
            class="pvtDropdownValue {choice.value === chosen ? 'pvtDropdownActiveValue' : ''}"
            id={pvtId(`${base}-${pvtIdToken(choice.id)}`)}
            on:click|stopPropagation={() => choose(choice.value)}
          >
            {choice.name}
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/snippet}

<!-- The values of one field, to be left out one by one. -->
{#snippet filterBox(attr: string)}
  <div
    class="pvtFilterBox"
    id={pvtId(`dlgPivotFilter-${pvtIdToken(attr)}`)}
    style="z-index: {zIndices[attr] || maxZIndex}"
    on:click|stopPropagation={() => moveToTop(attr)}
    on:keydown|stopPropagation={(e) => { if (e.key === 'Escape') openFilterBox = null; }}
    role="dialog" tabindex="-1"
    aria-label="Filter {titleOf(attr)}"
  >
    <button type="button" id={pvtId(`btnClosePivotFilter-${pvtIdToken(attr)}`)} class="pvtCloseX" aria-label="Close" on:click|stopPropagation={() => openFilterBox = null}>×</button>
    <h4>{titleOf(attr)}</h4>

    {#if Object.keys(attrValues[attr] || {}).length < menuLimit}
      <p>
        <input
          type="text"
          class="pvtSearch"
          id={pvtId(`txtPivotFilterSearch-${pvtIdToken(attr)}`)}
          placeholder="Filter values"
          bind:value={filterText}
        />
        <br />
        <button type="button" id={pvtId(`btnPivotFilterSelectAll-${pvtIdToken(attr)}`)} class="pvtButton" on:click={() => selectAllFiltered(attr)}>Select All</button>
        <button type="button" id={pvtId(`btnPivotFilterDeselectAll-${pvtIdToken(attr)}`)} class="pvtButton" on:click={() => deselectAllFiltered(attr)}>Deselect All</button>
      </p>

      <div class="pvtCheckContainer">
        {#each Object.keys(attrValues[attr] || {}).filter(matchesFilter).sort(getSort(sorters, attr)) as value}
          <button
            type="button"
            class="pvtCheckItem {isValueFiltered(attr, value) ? '' : 'selected'}"
            id={pvtId(`btnPivotFilterValue-${pvtIdToken(attr)}-${pvtIdToken(value)}`)}
            on:click={() => toggleValue(attr, value)}
          >
            <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions --><span id={pvtId(`btnPivotFilterOnly-${pvtIdToken(attr)}-${pvtIdToken(value)}`)} class="pvtOnly" on:click|stopPropagation={() => selectOnly(attr, value)}>only</span>
            <span class="pvtOnlySpacer">&nbsp;</span>
            {value === '' || value === 'null' ? NO_NAME : value}
          </button>
        {/each}
      </div>
    {:else}
      <p>(too many values to show)</p>
    {/if}
  </div>
{/snippet}

<!-- One of the places a field can be dragged to: the rows, the columns, or the fields that are not used. -->
{#snippet zone(className: string, attrs: string[], drop: (e: DragEvent) => void)}
  <td class="pvtAxisContainer {className}" on:dragover={onDragOver} on:drop={drop}>
    {#each attrs as attr}
      <li draggable="true" on:dragstart={(e) => onDragStart(e, attr)}>
        <span class="pvtAttr {hasActiveFilter(attr) ? 'pvtFilteredAttribute' : ''}">
          {titleOf(attr)}
          <button type="button" id={pvtId(`btnPivotFilter-${pvtIdToken(attr)}`)} class="pvtTriangle" aria-label="Filter {titleOf(attr)}" on:click|stopPropagation={() => toggleFilterBox(attr)}>▾</button>
        </span>
        {#if openFilterBox === attr}{@render filterBox(attr)}{/if}
      </li>
    {/each}
  </td>
{/snippet}

{#snippet typeCell()}
  <td class="pvtRenderers">
    {@render menu('btnPivotRenderer', rendererInfo.name, type, pivotTypes.map((word) => ({ value: word, name: renderers[word].name, id: renderers[word].name })), setType)}
  </td>
{/snippet}

<!-- How the cells are computed, in which order the rows and columns stand, and a list for each value. -->
{#snippet valuesCell()}
  <td class="pvtVals">
    {@render menu('btnPivotAggregator', aggregationLabel(aggregation), aggregation, ['', ...aggregatorOptions].map((word) => ({ value: word, name: aggregationLabel(word), id: aggregationLabel(word) })), setAggregation)}
    <button type="button" id={pvtId('btnPivotRowOrder')} class="pvtRowOrder" aria-label="Order of the rows" on:click={toggleRowOrder}>{sortIcons[rowOrder].rowSymbol}</button>
    <button type="button" id={pvtId('btnPivotColOrder')} class="pvtColOrder" aria-label="Order of the columns" on:click={toggleColOrder}>{sortIcons[colOrder].colSymbol}</button>
    {#each valuePickers as field, i}
      <br />
      {@render menu(`btnPivotVal-${i}`, field ? titleOf(field) : i > 0 && numValsAllowed === 1 ? '+ another value' : '(select)', field, [
        ...(field && numValsAllowed === 1 ? [{ value: '', name: '(take it out)', id: '' }] : []),
        ...valOptions.map((option) => ({ value: option, name: titleOf(option), id: option })),
      ], (value) => setVal(i, value))}
    {/each}
  </td>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  bind:this={container}
  class="pvtUi-container"
  class:rb-pivot-published={onPublishedDashboard}
  id={componentId ? `widgetPivot-${componentId}` : undefined}
  style:display={loading || (error && !(Array.isArray(data) && data.length)) ? 'none' : 'block'}
  on:click={() => openDropdown = false}
  on:keydown={(e) => { if (e.key === 'Escape') openDropdown = false; }}
  role="application"
  aria-label="Pivot Table"
  tabindex="-1"
>
  {#if rowLimit > 0 && data.length >= rowLimit}
    <div class="pvtCut" id={componentId ? `widgetPivotNote-${componentId}` : undefined}>First {writeNumber(data.length)} rows. The numbers are of these.{interactive ? ' Raise the limit in the Data tab to count more.' : ''}</div>
  {/if}
  {#if !fieldList}
    <div class="pvtOutput" bind:this={outputContainer}></div>
  {:else}
    <table class="pvtUi" class:pvtWithChart={isChartRenderer}>
      <tbody>
        {#if horizUnused}
          <tr>{@render typeCell()}{@render zone('pvtUnused pvtHorizList', unusedAttrs, onDropUnused)}</tr>
          <tr>{@render valuesCell()}{@render zone('pvtHorizList pvtCols', visibleCols, onDropCols)}</tr>
          <tr>{@render zone('pvtVertList pvtRows', visibleRows, onDropRows)}<td class="pvtOutput" bind:this={outputContainer}></td></tr>
        {:else}
          <!-- Many fields that are not used stand under each other, at the side. -->
          <tr>{@render typeCell()}{@render valuesCell()}{@render zone('pvtHorizList pvtCols', visibleCols, onDropCols)}</tr>
          <tr>
            {@render zone('pvtVertList pvtUnused', unusedAttrs, onDropUnused)}
            {@render zone('pvtVertList pvtRows', visibleRows, onDropRows)}
            <td class="pvtOutput" bind:this={outputContainer}></td>
          </tr>
        {/if}
      </tbody>
    </table>
  {/if}
</div>

<script context="module" lang="ts">

  // CSS embedded for shadow DOM.
  // Theme-inheriting & framework-agnostic: backgrounds inherit the page (transparent),
  // text uses currentColor, structure is derived from currentColor via color-mix, and
  // OPAQUE overlays fall back to the CSS system color `Canvas`. A host MAY override:
  //   rb-pivot-table { --rb-pivot-border/-header-bg/-surface/-accent }
  // No daisyUI / Tailwind hardcoded here.
  const PIVOT_CSS = `
/* Reset button styles for all buttons in component */
.pvtUi-container button {
  font-family: inherit;
  font-size: inherit;
  color: inherit;
  background: none;
  border: none;
  padding: 0;
  margin: 0;
  cursor: pointer;
}
.pvtUi {
  color: inherit;
  font-size: 13px;
  border-collapse: collapse;
}
.pvtUi td.pvtOutput {
  vertical-align: top;
}
/* A chart has no width of its own: it takes all that the fields around it leave. */
.pvtUi.pvtWithChart, .pvtUi.pvtWithChart td.pvtOutput {
  width: 100%;
}
.pvtUi.pvtWithChart .pvtDropdownCurrent {
  min-width: max-content;
}
/* The names stay in sight while the numbers pass under them, so they lie on the colour behind the table; and lines that
   move with a cell belong to it, which only separate borders do. */
table.pvtTable {
  --line: var(--rb-pivot-border, color-mix(in srgb, currentColor 16%, transparent));
  --tint: var(--rb-pivot-header-bg, color-mix(in srgb, currentColor 7%, transparent));
  min-width: 100%;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  text-align: left;
  border-collapse: separate;
  border-spacing: 0;
  border: solid var(--line);
  border-width: 1px 0 0 1px;
}
.pvtUi table.pvtTable {
  margin: 3px 0 0 3px;
}
table.pvtTable th, table.pvtTable td {
  padding: 5px 8px;
  border: solid var(--line);
  border-width: 0 1px 1px 0;
  color: inherit;
  vertical-align: top;
  white-space: nowrap;
}
table.pvtTable th {
  font-weight: 600;
  background: linear-gradient(var(--tint), var(--tint)), var(--rb-pivot-surface, var(--pvt-surface, Canvas));
}
table.pvtTable thead {
  position: sticky;
  top: 0;
  z-index: 2;
}
table.pvtTable .pvtAxisLabel, table.pvtTable .pvtValueLabel {
  font-weight: 500;
}
table.pvtTable thead .pvtColLabel, table.pvtTable thead tr:last-child .pvtValueLabel, table.pvtTable .pvtTotalLabel {
  text-align: right;
}
table.pvtTable .pvtColLabel[colspan] {
  text-align: center;
}
table.pvtTable tbody .pvtTotalLabel {
  text-align: left;
}
table.pvtTable .pvtRowLabel {
  font-weight: 400;
  text-align: left;
}
/* With one name in front of each row that stays in sight too, and what stands over it. */
table.pvtOneName tbody th, table.pvtOneName thead .pvtAxisLabel:first-child, table.pvtOneName thead .pvtValueLabel:first-child {
  position: sticky;
  left: 0;
  z-index: 1;
}
table.pvtTable td {
  text-align: right;
}
.pvtTotal, .pvtGrandTotal {
  font-weight: 600;
}
.pvtSubtotal td, .pvtSubtotal th, tr:last-child .pvtTotalLabel ~ td {
  background-color: var(--tint);
}
.pvtNote {
  padding: 12px;
  font-size: 13px;
  text-align: center;
  color: color-mix(in srgb, currentColor 75%, transparent);
}
.pvtCut {
  padding: 2px 4px;
  font-size: 11px;
  line-height: 16px;
  opacity: 0.7;
}
button.pvtRowOrder, button.pvtColOrder {
  cursor: pointer;
  width: 15px;
  margin-left: 5px;
  display: inline-block;
  user-select: none;
  background: none;
  border: none;
  font-size: inherit;
  color: inherit;
}
.pvtAxisContainer, .pvtVals {
  border: 1px solid var(--rb-pivot-border, color-mix(in srgb, currentColor 18%, transparent));
  background: var(--rb-pivot-header-bg, color-mix(in srgb, currentColor 6%, transparent));
  padding: 5px;
  min-width: 20px;
  min-height: 20px;
}
.pvtRenderers {
  padding-left: 5px;
  user-select: none;
}
.pvtDropdown {
  display: inline-block;
  position: relative;
  user-select: none;
  margin: 3px;
}
.pvtDropdownIcon {
  float: right;
  color: color-mix(in srgb, currentColor 55%, transparent);
}
.pvtDropdownCurrent {
  text-align: left;
  border: 1px solid var(--rb-pivot-border, color-mix(in srgb, currentColor 22%, transparent));
  border-radius: 4px;
  display: inline-block;
  position: relative;
  width: 210px;
  box-sizing: border-box;
  background: var(--rb-pivot-surface, Canvas);
  color: inherit;
  padding: 2px 5px;
  cursor: pointer;
  font-size: 12px;
}
.pvtDropdownCurrentOpen {
  border-radius: 4px 4px 0 0;
}
.pvtDropdownMenu {
  background: var(--rb-pivot-surface, Canvas);
  color: inherit;
  position: absolute;
  width: 100%;
  min-width: 200px;
  margin-top: -1px;
  border-radius: 0 0 4px 4px;
  border: 1px solid var(--rb-pivot-border, color-mix(in srgb, currentColor 22%, transparent));
  border-top: 1px solid var(--rb-pivot-border, color-mix(in srgb, currentColor 12%, transparent));
  box-sizing: border-box;
  max-height: 300px;
  overflow-y: auto;
}
.pvtDropdownValue {
  padding: 2px 5px;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  display: block;
  width: 100%;
  box-sizing: border-box;
}
.pvtDropdownValue:hover {
  background: color-mix(in srgb, currentColor 10%, transparent);
}
.pvtDropdownActiveValue {
  background: var(--rb-pivot-accent, color-mix(in srgb, currentColor 16%, transparent));
}
.pvtVals {
  text-align: center;
  white-space: nowrap;
  vertical-align: top;
  padding-bottom: 12px;
}
.pvtRows {
  height: 35px;
}
.pvtAxisContainer li {
  padding: 8px 6px;
  list-style-type: none;
  cursor: move;
}
.pvtAxisContainer li.pvtPlaceholder {
  border-radius: 5px;
  padding: 3px 15px;
  border: 1px dashed var(--rb-pivot-border, color-mix(in srgb, currentColor 30%, transparent));
}
.pvtAxisContainer li span.pvtAttr {
  background: var(--rb-pivot-header-bg, color-mix(in srgb, currentColor 8%, transparent));
  border: 1px solid var(--rb-pivot-border, color-mix(in srgb, currentColor 18%, transparent));
  color: inherit;
  padding: 2px 5px;
  white-space: nowrap;
  border-radius: 5px;
  user-select: none;
}
button.pvtTriangle {
  cursor: pointer;
  color: inherit;
  background: none;
  border: none;
  padding: 0 2px;
  font-size: inherit;
}
.pvtHorizList li {
  display: inline-block;
}
.pvtVertList {
  vertical-align: top;
}
.pvtFilteredAttribute {
  font-style: italic;
}
.pvtFilterBox {
  z-index: 100;
  width: 300px;
  border: 1px solid var(--rb-pivot-border, color-mix(in srgb, currentColor 30%, transparent));
  background-color: var(--rb-pivot-surface, Canvas);
  color: inherit;
  position: absolute;
  text-align: center;
  user-select: none;
  min-height: 100px;
  padding: 10px;
  border-radius: 4px;
  box-shadow: 0 2px 10px rgba(0,0,0,0.2);
}
.pvtFilterBox h4 {
  margin: 15px 0 10px;
}
.pvtFilterBox p {
  margin: 10px auto;
}
.pvtFilterBox input[type='text'] {
  width: 230px;
  padding: 5px;
  border: 1px solid var(--rb-pivot-border, color-mix(in srgb, currentColor 22%, transparent));
  background: transparent;
  color: inherit;
  border-radius: 4px;
  margin-bottom: 5px;
}
.pvtCheckContainer {
  text-align: left;
  font-size: 14px;
  white-space: nowrap;
  overflow-y: scroll;
  width: 100%;
  max-height: 30vh;
  border-top: 1px solid var(--rb-pivot-border, color-mix(in srgb, currentColor 14%, transparent));
}
.pvtCheckItem {
  display: block;
  width: 100%;
  margin: 0;
  margin-bottom: 1px;
  padding: 3px;
  cursor: pointer;
  text-align: left;
  background: none;
  border: none;
  font-size: 14px;
}
.pvtCheckItem.selected {
  background: var(--rb-pivot-accent, color-mix(in srgb, currentColor 16%, transparent));
}
.pvtCheckItem:hover .pvtOnly {
  display: block;
}
.pvtCheckItem:hover .pvtOnlySpacer {
  display: none;
}
.pvtOnly {
  display: none;
  width: 35px;
  float: left;
  font-size: 12px;
  padding-left: 5px;
  cursor: pointer;
  color: var(--rb-pivot-accent, currentColor);
}
.pvtOnlySpacer {
  display: block;
  width: 35px;
  float: left;
}
button.pvtCloseX {
  position: absolute;
  right: 8px;
  top: 5px;
  font-size: 18px;
  cursor: pointer;
  color: inherit;
  background: none;
  border: none;
  padding: 0;
}
button.pvtButton {
  color: inherit;
  border-radius: 5px;
  padding: 3px 6px;
  background: var(--rb-pivot-header-bg, color-mix(in srgb, currentColor 8%, transparent));
  border: 1px solid var(--rb-pivot-border, color-mix(in srgb, currentColor 18%, transparent));
  font-size: 14px;
  margin: 3px;
  cursor: pointer;
}
button.pvtButton:hover {
  background: color-mix(in srgb, currentColor 14%, transparent);
  border-color: var(--rb-pivot-border, color-mix(in srgb, currentColor 28%, transparent));
}
.pvtError {
  color: var(--color-error, #e15759);
  padding: 20px;
  text-align: center;
}
.pvtOutput canvas {
  max-width: 100%;
  min-height: 300px;
  max-height: 400px;
}
`;
</script>

<style>
  /* A pivot larger than its tile is scrolled in it rather than cut at its edge, sideways too: every pivot is, on a phone. */
  :host {
    display: block;
    max-width: 100%;
    overflow: auto;
  }
  .rb-loading {
    padding: 1rem;
    text-align: center;
    color: var(--color-base-content, #666);
  }
  .rb-error {
    padding: 1rem;
    text-align: center;
    color: var(--color-error, #dc3545);
    background: var(--color-base-100, #fff5f5);
    border: 1px solid var(--color-error, #dc3545);
    border-radius: 4px;
  }
  .rb-server-info {
    padding: 0.5rem 1rem;
    text-align: center;
    font-size: 0.875rem;
    color: var(--color-success, #059669);
    background: var(--color-base-100, #ecfdf5);
    border: 1px solid var(--color-success, #10b981);
    border-radius: 4px;
    margin-bottom: 0.5rem;
  }
</style>
