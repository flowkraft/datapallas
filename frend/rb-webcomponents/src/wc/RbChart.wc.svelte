<svelte:options customElement="rb-chart" accessors={true} />

<!-- @component A chart of a report's rows (Chart.js): the bar, line, pie or other type its chart DSL names. -->

<script lang="ts">
  import { onMount, afterUpdate, onDestroy, tick, createEventDispatcher } from 'svelte';
  import { reportQuery } from '../shared/report-query';
  import { CROSS_FILTER_EVENT } from '../shared/slicer-selections';
  import { VALUE_LABELS_PLUGIN_ID, valueLabelsPlugin } from '../shared/value-labels';
  import { goalLinePlugin } from '../shared/chart-goal';
  import { buildChart, type ChartGiven, type ChartSettings } from '../shared/chart-build';
  import { PALETTES, paletteOf, seenThrough } from '../shared/chart-colors';
  import { followDashboard, type DashboardValues } from '../shared/dashboard-values';
  import { numberSettings } from '../shared/number-settings';
  import { rbClient } from '../shared/rb-client';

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
  // Props Mode - a host hands over the settings and the rows: `{ chartConfig, reportData }`, what a
  // report's own config and data are. `{ labels, datasets }` is data somebody has drawn already, and
  // `type` and `options` are its settings.
  // ============================================================================
  export let data: any = { labels: [], datasets: [] };
  export let options: any = {};
  export let type: string = ''; // empty: the config's type, or each dataset's own
  export let loading: boolean = false;
  export let plugins: any[] = [];
  export let responsive: boolean = true;
  export let width: string | number | undefined = undefined;
  export let height: string | number | undefined = undefined;

  // Clicks that filter the dashboard (`clicksFilter` in the chart's DSL): a bar click selects the
  // value its label stands for, the way a slicer pick does. `crossFilterField` is which field that
  // label is a value of, when it is not the chart's own `labelField`.
  export let clicksFilter: boolean = false;
  export let crossFilterField: string = '';

  // The named colour set this chart is drawn in (`palette 'warm'` in its DSL). Empty is the house
  // colours, which is every chart whose author never picked another set.
  export let palette: string = '';

  // How its numbers are written, on its axes, in its tooltips and in its labels (shared/number-format):
  // `number`, `currency`, `percent` (0.34 is 34%), `percent100` (34 is 34%) or `raw`. A chart without a
  // format writes each series as its column's name says.
  export let format: string = '';
  export let currency: string = '';
  export let decimals: number | string | undefined = undefined;
  export let compact: boolean | string | undefined = undefined;
  /** The most rows its question reads. With so many there are more, and a slice of several rows would be only a part of itself. */
  export let rowLimit: number = 0;

  // Fill the box it sits in (`fill-height`), as the Canvas draws a chart in its tile: a published
  // dashboard's tile has the height its author gave it, and a chart that kept a shape of its own
  // stood in the top of it. Without it a chart keeps Chart.js's own shape, for hosts with no box.
  export let fillHeight: boolean = false;

  let selfFetchLoading = false;
  let error: string | null = null;
  // The DSL source: configLoaded hands it to the host (a Configuration tab shows it).
  let configDsl = '';

  let container: HTMLDivElement;
  /** What the dashboard around it says for all its widgets. */
  let dashboard: DashboardValues = {};
  let stopFollowing: (() => void) | undefined;
  let canvas: HTMLCanvasElement;
  let chart: any = null;
  /** What is not drawn and why, under the chart. */
  let note = '';
  /** Why there is no drawing, in its place. */
  let problem = '';
  const dispatch = createEventDispatcher();

  /** The settings the chart came with; what the element says itself stands over them. */
  $: own = (data?.chartConfig ?? { type, options }) as ChartSettings & { clicksFilter?: boolean; warnings?: { message?: string }[] };
  $: settings = { ...own, type: own.type || type, ...numberSettings({ format, currency, decimals, compact }, own), palette: palette || own.palette, rowLimit };
  $: clicks = clicksFilter || own.clicksFilter === true;
  $: clickedField = crossFilterField || own.labelField || '';
  /** Everything a drawing is made of: another one of these is another drawing. */
  $: wanted = { settings, data, plugins, responsive, fillHeight, dashboard };

  /**
   * What the chart DSL could not make sense of in this chart's own configuration.
   *
   * The parser keeps the list (see ChartOptionsScript, "Unknown chart-level keys are kept, and said
   * out loud"); a chart written the way the DSL asks has none, which is every shipped chart. Shown
   * under the chart rather than instead of it: the chart still draws whatever it can, and the note
   * is for whoever wrote the configuration.
   */
  $: chartWarnings = (own.warnings ?? []).filter((warning) => warning && warning.message);

  // reuse ResizeObserver patch from RbTabulator
  function patchResizeObserver() {
    if (typeof ResizeObserver === 'undefined') return;

    try {
      const proto = ResizeObserver.prototype as any;
      if (proto.__rbPatched__) return;
      proto.__rbPatched__ = true;

      const origObserve = proto.observe;
      const origUnobserve = proto.unobserve;
      const origDisconnect = proto.disconnect;

      proto.observe = function (target: any) {
        try {
          if (target instanceof Element) {
            return origObserve.call(this, target);
          }
        } catch (err) {
          // swallow
        }
      };

      proto.unobserve = function (target: any) {
        try {
          if (target instanceof Element) {
            return origUnobserve.call(this, target);
          }
        } catch (err) {
          // swallow
        }
      };

      proto.disconnect = function () {
        try {
          return origDisconnect.call(this);
        } catch (err) {
          // swallow
        }
      };
    } catch (err) {
      // No-op
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // What the chart takes from the page (framework-agnostic). A <canvas> can't use currentColor,
  // var() or color-mix, so concrete values come from the host's computed style + an OPTIONAL
  // CSS-variable contract, read again when the theme changes.
  // Fallbacks are neutral — NO daisyUI / Tailwind hardcoded here. A host MAY map its own theme from
  // outside:
  //   rb-chart { --rb-chart-grid: …; --rb-chart-palette: c1,c2,… }
  // ──────────────────────────────────────────────────────────────────────────

  function hostOf(ChartJs: any) {
    const styles = getComputedStyle(container);
    const said = (name: string) => styles.getPropertyValue(name).trim();
    const text = styles.color.trim() || '#333';
    const pageColors = said('--rb-chart-palette').split(',').map((color) => color.trim()).filter(Boolean);
    const legendOf = (options: any) => options?.plugins?.legend?.labels?.generateLabels;
    return {
      text,
      grid: said('--rb-chart-grid') || seenThrough(text, 0.12),
      // The author's own pick first: a named set beats the host's CSS contract and the house colours,
      // because it is this chart's own setting rather than the page's. A chart that names none is
      // drawn in the set its dashboard names for all its charts (#31), if any.
      colors: paletteOf(settings.palette) ?? paletteOf(dashboard.palette) ?? (pageColors.length ? pageColors : PALETTES[0].colors),
      fills: fillHeight,
      isWide: container.clientWidth > 1.4 * container.clientHeight,
      // A report opens with a movement; a chart its host is changing answers at once.
      animates: Boolean(reportId),
      dashboard,
      plugins,
      legendItems: (kind: string) => legendOf(ChartJs.overrides?.[kind]) ?? legendOf(ChartJs.defaults),
    };
  }

  let themeObserver: MutationObserver | null = null;
  /** Another theme is another text and grid colour (data-theme / class / style on <html>). */
  function watchTheme() {
    if (themeObserver || typeof MutationObserver === 'undefined') return;
    themeObserver = new MutationObserver(() => { if (chart) void draw('none'); });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
  }

  /** Chart.js with what this component adds to it, the box plot only when there is one to draw. */
  async function chartJs(kind: string | undefined): Promise<any> {
    const module: any = await import('chart.js/auto');
    const ChartJs = module.Chart || module.default;
    if (!ChartJs.registry.plugins.items[VALUE_LABELS_PLUGIN_ID]) ChartJs.register(valueLabelsPlugin, goalLinePlugin);
    if (kind === 'boxplot' && !ChartJs.registry.controllers.items.boxplot) {
      const box: any = await import('@sgratzl/chartjs-chart-boxplot');
      ChartJs.register(box.BoxPlotController, box.BoxAndWiskers);
    }
    return ChartJs;
  }

  function given(): ChartGiven {
    if (Array.isArray(data)) return { rows: data };
    return Array.isArray(data?.reportData) ? { rows: data.reportData } : (data ?? {});
  }

  /** Draws the chart from its settings and rows as they are now: into the one that is there, or a new one for another kind. */
  async function draw(how?: 'none') {
    try {
      const ChartJs = await chartJs(settings.type);
      const pen = canvas?.getContext('2d');
      if (!pen) return;
      const built = buildChart(settings, given(), hostOf(ChartJs));
      const { config } = built;
      if (!responsive) config.options.responsive = false;
      note = built.note ?? '';
      problem = built.problem ?? '';
      if (chart && (chart.config.type !== config.type || chart.config.options.indexAxis !== config.options.indexAxis)) destroyChart();
      if (chart) {
        chart.data = config.data;
        chart.options = config.options;
        chart.update(how);
        return;
      }
      // A chart that could not be drawn still holds the canvas.
      ChartJs.getChart(pen.canvas)?.destroy();
      chart = new ChartJs(pen, config);
      watchTheme();
      dispatch('ready', { chart });
    } catch (err: any) {
      // Said where the chart would be: an empty box tells nobody what to mend.
      const unknown = /^"(.+)" is not a registered controller/.exec(err?.message ?? '');
      problem = unknown ? `There is no chart type "${unknown[1]}".` : `The chart could not be drawn: ${err?.message ?? err}`;
      console.error('rb-chart cannot draw its chart:', err);
      dispatch('renderError', { message: String(err) });
    }
  }

  /** The bar, point or slice under the mouse; on a line without points the nearest moment. */
  function pointAt(event: MouseEvent): any {
    const [hit] = chart.getElementsAtEventForMode(event, 'nearest', { intersect: true }, false);
    return hit ?? (chart.config.type === 'line' ? chart.getElementsAtEventForMode(event, 'index', { intersect: false }, false)[0] : undefined);
  }

  function onClick(event: MouseEvent) {
    const point = chart && pointAt(event);
    const { data: drawnData } = chart ?? {};
    // "Other" (#29) is many values at once, and a total is all of them: a click on it selects and opens nothing.
    if (!point || drawnData.rbOtherIndex === point.index || drawnData.rbTotalIndex === point.index) return;
    // What the bar, the slice or the point is called in the data.
    const label = drawnData.datasets[point.datasetIndex]?.data?.[point.index]?.name ?? (drawnData.rbValues ?? drawnData.labels)?.[point.index];
    dispatch('chartClick', { event, datasetIndex: point.datasetIndex, index: point.index, element: point, label });
    const field = crossFilterField || drawnData.rbNamedBy || clickedField;
    if (!clicks || !field) return;
    // It is a selection of its field. A selection of nothing would take every row away.
    const value = String(label ?? '');
    if (value) dispatch(CROSS_FILTER_EVENT, { field, value });
  }

  function destroyChart() {
    chart?.destroy();
    chart = null;
  }

  // allow external callers to update data/options via named exports
  export function updateChartData(newData: any) {
    data = newData;
  }

  export function updateChartOptions(newOptions: any) {
    options = newOptions;
  }

  export function getChartInstance() {
    return chart;
  }

  /** The report's config and rows, asked for with these parameters. */
  async function load(params: Record<string, string>): Promise<void> {
    // Fetch config (deduplicated across all rb-chart instances with same report-id)
    const config = await client().config(reportId);
    const chartConfig = (componentId && config.namedChartOptions?.[componentId]) || config.chartOptions;
    if (config.chartDsl) configDsl = config.chartDsl;
    dispatch('configLoaded', { configDsl, config });

    const query = reportQuery(params);
    if (testMode) query.set('testMode', 'true');
    if (componentId) query.set('componentId', componentId);
    const answer: any = await client().data(reportId, query);
    // Backend returns { data: [...] }, extract the array
    const reportData = Array.isArray(answer) ? answer : (answer?.data || []);
    if (chartConfig) data = { chartConfig, reportData };
    dispatch('dataFetched', {
      data: reportData,
      executionTimeMs: answer?.executionTimeMs || 0,
      totalRows: answer?.totalRows || reportData.length,
      truncated: answer?.truncated || false,
      reportColumnNames: answer?.reportColumnNames || [],
    });
  }

  async function fetchReport(params: Record<string, string>): Promise<void> {
    selfFetchLoading = true;
    error = null;
    try {
      await load(params);
    } catch (err: any) {
      error = err.message || 'Failed to load report';
      console.error('rb-chart self-fetch error:', err);
      dispatch('fetchError', { message: error });
    }
    selfFetchLoading = false;
  }

  /** The settings and the rows are there to be drawn. */
  let isReady = false;

  onMount(async () => {
    stopFollowing = followDashboard(container, (values) => { dashboard = values; });
    patchResizeObserver();
    await tick();

    // Read attributes directly from host element (Svelte props may not be populated yet)
    // Navigate from container up through shadow DOM to host element
    const shadowRoot = container?.getRootNode();
    const hostEl = (shadowRoot as ShadowRoot)?.host;
    if (hostEl) {
      if (!reportId) reportId = hostEl.getAttribute('report-id') || '';
      if (!apiBaseUrl) apiBaseUrl = hostEl.getAttribute('api-base-url') || '';
      if (!embedToken) embedToken = hostEl.getAttribute('embed-token') || '';
      if (!componentId) componentId = hostEl.getAttribute('component-id') || '';
      if (!format) format = hostEl.getAttribute('format') || '';
      if (!currency) currency = hostEl.getAttribute('currency') || '';
      decimals ??= hostEl.getAttribute('decimals') ?? undefined;
      compact ??= hostEl.getAttribute('compact') ?? undefined;
      if (hostEl.getAttribute('clicks-filter') === 'true') clicksFilter = true;
      if (hostEl.hasAttribute('fill-height') && hostEl.getAttribute('fill-height') !== 'false') fillHeight = true;
      if (!palette) palette = hostEl.getAttribute('palette') || '';
      if (!rowLimit) rowLimit = Number(hostEl.getAttribute('row-limit')) || 0;
      if (!crossFilterField) crossFilterField = hostEl.getAttribute('cross-filter-field') || '';
      if (!Object.keys(reportParams).length) {
        const rp = hostEl.getAttribute('report-params');
        if (rp) try { reportParams = JSON.parse(rp); } catch(e) {}
      }
      if (!testMode) {
        const tm = hostEl.getAttribute('test-mode');
        if (tm === 'true' || tm === '') testMode = true;
      }
    }

    if (reportId && apiBaseUrl) await fetchReport(reportParams);
    isReady = true;
    await tick();
    drawWhatChanged();
  });

  /** Only when something of the drawing changed: what `draw` writes itself (`note`) comes through here too. */
  function drawWhatChanged() {
    if (!isReady || selfFetchLoading || error || wanted === drawn) return;
    drawn = wanted;
    void draw();
  }
  let drawn: unknown;
  afterUpdate(drawWhatChanged);

  onDestroy(() => {
    stopFollowing?.();
    themeObserver?.disconnect();
    destroyChart();
  });

  // Public method to fetch data with parameters (for use after initial load)
  /** Asks for its config and rows again, with these parameters over its own. */
  export async function reload(params: Record<string, string> = {}) {
    if (!reportId || !apiBaseUrl) {
      console.warn('rb-chart: reload requires reportId and apiBaseUrl');
      return;
    }
    await fetchReport({ ...reportParams, ...params });
  }
</script>

<style>
  :host {
    display: block;
    position: relative;
    width: 100%;
  }
  .rb-chart-root { 
    width: 100%; 
    position: relative; 
  }
  /* Filling its box: the host has the box's height, and the chart nothing of its own to add to it. */
  .rb-chart-root.rb-chart-fill {
    position: absolute;
    inset: 0;
  }
  .rb-chart-root.rb-chart-fill.rb-chart-noted {
    bottom: 18px;
  }
  /* What a reader has to know of what is not drawn: "The 20 largest of 142". */
  .rb-chart-note {
    font-size: 11px;
    line-height: 16px;
    opacity: 0.7;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* In the place of the drawing: why there is none. */
  .rb-chart-problem {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    text-align: center;
    font-size: 13px;
    line-height: 1.45;
    opacity: 0.8;
  }
  canvas.rb-chart-hidden {
    visibility: hidden;
  }
  .rb-chart-fill ~ .rb-chart-note {
    position: absolute;
    left: 4px;
    right: 4px;
    bottom: 0;
  }
  /* Let Chart.js control canvas sizing when responsive/maintainAspectRatio are set */
  canvas {
    display: block;
  }
  canvas.rb-clickable {
    cursor: pointer;
  }
  .rb-chart-overlay {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; z-index: 2; background: rgba(255,255,255,0.6);
  }
  .rb-chart-spinner {
    width: 32px; height: 32px; border: 4px solid var(--color-base-300, #ddd); border-top-color: var(--color-primary, #007bff); border-radius: 50%; animation: spin 1s linear infinite;
  }
  @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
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
  /* A note about the configuration, not a failure of the chart: quieter than .rb-error. */
  .rb-chart-warnings {
    margin-top: 0.5rem;
    padding: 0.5rem 0.75rem;
    font-size: 12px;
    line-height: 1.45;
    color: var(--color-base-content, #334155);
    background: var(--color-base-200, #f8fafc);
    border-left: 3px solid var(--color-warning, #d97706);
    border-radius: 0 4px 4px 0;
  }
  .rb-chart-warnings ul {
    margin: 0;
    padding-left: 1.1rem;
  }
</style>

{#if selfFetchLoading}
  <div class="rb-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>Loading...</div>
{/if}
{#if error}
  <div class="rb-error" id={componentId ? `widgetError-${componentId}` : undefined}>{error}</div>
{/if}
<div class="rb-chart-root" class:rb-chart-fill={fillHeight} class:rb-chart-noted={note} bind:this={container}
     id={componentId ? `widgetChart-${componentId}` : undefined}
     style:display={selfFetchLoading || error ? 'none' : 'block'} style:width={width ? String(width) : undefined} style:height={height ? String(height) : undefined}>
  {#if loading}
    <div class="rb-chart-overlay"><div class="rb-chart-spinner"></div></div>
  {/if}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <canvas bind:this={canvas} id={componentId ? `chartCanvas-${componentId}` : undefined} class:rb-clickable={clicks} class:rb-chart-hidden={problem} on:click={onClick}></canvas>
  {#if problem}
    <div class="rb-chart-problem" id={componentId ? `widgetChartProblem-${componentId}` : undefined}>{problem}</div>
  {/if}
</div>
{#if note && !selfFetchLoading && !error}
  <div class="rb-chart-note" id={componentId ? `widgetChartNote-${componentId}` : undefined}>{note}</div>
{/if}
{#if chartWarnings.length > 0}
  <div class="rb-chart-warnings"
       id={componentId ? `widgetChartWarnings-${componentId}` : undefined}>
    <ul>
      {#each chartWarnings as warning}
        <li>{warning.message}</li>
      {/each}
    </ul>
  </div>
{/if}
