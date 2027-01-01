<svelte:options customElement={{ tag: "rb-tabulator", shadow: "none" }} />

<!-- @component A report's rows as a table (Tabulator), with paging, sorting and filtering. -->

<script context="module" lang="ts">
  import { reportQuery } from '../shared/report-query';
  import { CROSS_FILTER_EVENT } from '../shared/slicer-selections';
</script>

<script lang="ts">
  import { colorUnder, onThemeChange } from '../shared/color-under';
  import { columnButton } from '../shared/column-button';
  import { fitColumnsToContent, withColumnFloor } from '../shared/column-widths';
  import { followDashboard, type DashboardValues } from '../shared/dashboard-values';
  import { writeNumber, writtenLike } from '../shared/number-format';
  import { highlighter, tableColumns, type Column, type SaidOfColumns, type TableColumns } from '../shared/table-columns';
  import { ownCopy, tabulatorSettingsOf, type TableTheme, type TabulatorConfig } from '../shared/tabulator-config';
  import { failureIn, rbClient } from '../shared/rb-client';
  import {
    onMount,
    afterUpdate,
    onDestroy,
    tick,
    createEventDispatcher,
  } from 'svelte';
  import {
    TabulatorFull as Tabulator,
    type Options,
    type ColumnDefinition,
  } from 'tabulator-tables';

  // Inline CSS at build time via Vite ?raw imports.
  // Injected once into document <head> — no shadow DOM, no async CDN loads.
  // @ts-ignore — Vite ?raw import
  import lightCSS from 'tabulator-tables/dist/css/tabulator.min.css?raw';
  // @ts-ignore — Vite ?raw import
  import midnightCSS from 'tabulator-tables/dist/css/tabulator_midnight.min.css?raw';
  // @ts-ignore — Vite ?raw import
  import simpleCSS from 'tabulator-tables/dist/css/tabulator_simple.min.css?raw';
  // @ts-ignore — Vite ?raw import
  import modernCSS from 'tabulator-tables/dist/css/tabulator_modern.min.css?raw';
  // @ts-ignore — Vite ?raw import
  import siteDarkCSS from 'tabulator-tables/dist/css/tabulator_site_dark.min.css?raw';
  // @ts-ignore — Vite ?raw import
  import bootstrap3CSS from 'tabulator-tables/dist/css/tabulator_bootstrap3.min.css?raw';
  // @ts-ignore — Vite ?raw import
  import bootstrap4CSS from 'tabulator-tables/dist/css/tabulator_bootstrap4.min.css?raw';
  // @ts-ignore — Vite ?raw import
  import bootstrap5CSS from 'tabulator-tables/dist/css/tabulator_bootstrap5.min.css?raw';
  // @ts-ignore — Vite ?raw import
  import semanticuiCSS from 'tabulator-tables/dist/css/tabulator_semanticui.min.css?raw';
  // @ts-ignore — Vite ?raw import
  import bulmaCSS from 'tabulator-tables/dist/css/tabulator_bulma.min.css?raw';
  // @ts-ignore — Vite ?raw import
  import materializeCSS from 'tabulator-tables/dist/css/tabulator_materialize.min.css?raw';

  // Two ways to use it:
  //  1. The host has the rows and hands them over (`data`), with the table as its DSL says (`config`: the Canvas, `<rb-report>`) or
  //     as Tabulator takes it (`columns`, `options`: Configuration > Test SQL, where one answer feeds the table, chart and pivot previews).
  //  2. It asks for its config and its rows itself (`reportId`, `apiBaseUrl`, `componentId`): a published dashboard, and Processing >
  //     View Data, where a large report is read page by page.

  export let reportId: string = '';
  export let apiBaseUrl: string = '';
  /** Short-lived token minted by the embedding page's server; unlocks only this report. */
  export let embedToken: string = '';
  /** This widget's client: the address and embed token as they are when it asks. */
  const client = () => rbClient(apiBaseUrl, embedToken);
  export let componentId: string = '';
  export let reportParams: Record<string, string> = {};
  export let testMode: boolean = false;

  /** Which of Tabulator's looks: 'light', 'midnight', 'simple', 'modern', ... Empty is the page's own colors. */
  export let theme: string = '';

  // Clicks that filter the dashboard (`clicksFilter` in the table's DSL): a cell click selects
  // that column's value, the way a slicer pick does. A published table is told by its own config
  // file; the canvas sets the prop.
  export let clicksFilter: boolean = false;

  // The currency of the table's money that names none (`currency` in the table's DSL).
  export let currency: string = '';

  export let data: Record<string, any>[] = [];
  /** The table as its DSL says. */
  export let config: TabulatorConfig | undefined = undefined;
  /** Without a `config`: Tabulator's own columns and options. */
  export let columns: ColumnDefinition[] = [];
  export let options: any = {};

  /** Fill the box it sits in (`fill-height`), as `<rb-chart>` does: as tall as its rows, never taller than its tile, and without pages unless they are asked for. */
  export let fillHeight: boolean = false;
  /** How many rows its query reads at most (`row-limit`): a table that has as many says that there may be more. */
  export let rowLimit: number = 0;
  /**
   * For the person who builds the table, on the Canvas: each header has a button that opens the settings of its column
   * (`columnSettings`), and what is done to a column by hand is told to the host, to keep it: its edge dragged
   * (`columnResized`), its header dragged (`columnMoved`) or clicked (`columnSorted`).
   */
  export let interactive: boolean = false;

  /** This table's config from /config: its own when named. */
  function configIn(all: { tabulatorOptions?: TabulatorConfig; namedTabulatorOptions?: Record<string, TabulatorConfig> }): TabulatorConfig | undefined {
    return (componentId && all.namedTabulatorOptions?.[componentId]) || all.tabulatorOptions || config;
  }

  let loading = false;
  let error: string | null = null;

  // The DSL source: configLoaded hands it to the host (a Configuration tab shows it).
  let configDsl = '';

  // Exact colour overrides matching tabulator.info/examples/6.3.
  const MIDNIGHT_SITE_CSS = `
    .tabulator { background-color:#1a1a1a; border:1px solid #333; font-size:14px; }
    .tabulator .tabulator-header { background-color:#1a1a1a; border-bottom:3px solid #00bc8c; color:#fff; }
    .tabulator .tabulator-header .tabulator-col { background-color:#1a1a1a; border-right:1px solid #333; font-weight:700; color:#fff; }
    .tabulator .tabulator-header .tabulator-col.tabulator-sortable:hover { background-color:#222 !important; color:#fff !important; }
    .tabulator .tabulator-tableholder { background-color:#1a1a1a; }
    .tabulator .tabulator-tableholder .tabulator-table { background-color:#1a1a1a; color:#ddd; }
    .tabulator .tabulator-row { background-color:#1a1a1a; color:#ddd; border-bottom:1px solid #333; min-height:38px; }
    .tabulator .tabulator-row.tabulator-row-even { background-color:#222; }
    .tabulator .tabulator-row:hover, .tabulator .tabulator-row.tabulator-row-even:hover { background-color:#2a2a2a !important; color:#ddd !important; cursor:pointer; }
    .tabulator .tabulator-row:hover .tabulator-cell { color:#ddd !important; }
    .tabulator .tabulator-row .tabulator-cell { border-right:1px solid #333; color:#ddd; }
    .tabulator .tabulator-footer { background-color:#1a1a1a; border-top:1px solid #333; color:#ddd; }
    .tabulator .tabulator-footer .tabulator-page { background-color:#222; color:#ddd; border:1px solid #444; }
    .tabulator .tabulator-footer .tabulator-page:hover { background-color:#333; color:#fff; }
    .tabulator .tabulator-footer .tabulator-page-size { background-color:#222; color:#ddd; border:1px solid #444; }
    .tabulator .tabulator-footer .tabulator-page.active { background-color:#00bc8c; color:#fff; border-color:#00bc8c; }
    .tabulator .tabulator-col-resize-handle { border-right:2px solid #444; }
    .tabulator .tabulator-header-filter input, .tabulator .tabulator-header-filter select { background-color:#222; color:#ddd; border:1px solid #444; }
    .tabulator-row.tabulator-row-moving { background-color:#333 !important; color:#ddd !important; border:1px solid #555 !important; }
    .tabulator-row.tabulator-row-moving .tabulator-cell { color:#ddd !important; }
    .tabulator-row.tabulator-moving { background-color:#1a1a1a !important; color:#ddd !important; border:1px solid #00bc8c !important; }
    .tabulator-row.tabulator-moving .tabulator-cell { color:#ddd !important; }
    .tabulator .tabulator-row.tabulator-selected { background-color:#00bc8c !important; color:#fff !important; }
    .tabulator .tabulator-row.tabulator-selected:hover { background-color:#00d6a0 !important; color:#fff !important; }
    .tabulator .tabulator-row.tabulator-selectable:hover { background-color:#2a2a2a !important; color:#ddd !important; }
    .tabulator .tabulator-editing input, .tabulator .tabulator-editing select { background-color:#222; color:#fff; border:1px solid #00bc8c; }
    .tabulator .tabulator-group { background-color:#111; border-bottom:1px solid #333; color:#aaa; }
  `;

  // CSS fix: explicit text contrast — prevents host-page color leakage via no-shadow-DOM.
  // Uses !important because host-page dark/light mode CSS can override normal specificity.
  const CONTRAST_FIX_CSS = `
/* The table's own controls (the pager's buttons) take their system colours from color-scheme:
   without it a light table on a dark page shows white page numbers on its light footer. */
/* The arrow says how a column is sorted; one that is not shows it while it is pointed at. */
.rb-tabulator-root .tabulator .tabulator-col.tabulator-sortable:not([aria-sort="ascending"], [aria-sort="descending"]):not(:hover) .tabulator-col-sorter { opacity: 0; }
/* On the Canvas the button of the column's settings stands where the arrow is, while the header is pointed at. */
.rb-tabulator-root .rb-col-settings { position: absolute; z-index: 1; right: 4px; top: 0; bottom: 0; margin: auto 0; height: 18px; opacity: 0; }
.rb-tabulator-root .tabulator-col:hover .rb-col-settings, .rb-tabulator-root .rb-col-settings:focus-visible { opacity: 1; }
.rb-tabulator-root .tabulator-col:hover:has(.rb-col-settings) .tabulator-col-sorter { opacity: 0 !important; }
.rb-tabulator-root[data-rb-theme-mode="light"] { color-scheme: light; }
.rb-tabulator-root[data-rb-theme-mode="dark"] { color-scheme: dark; }
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator,
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-header .tabulator-col,
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-header .tabulator-col .tabulator-col-content .tabulator-col-title,
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-row .tabulator-cell,
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-footer { color: #333 !important; }
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-header .tabulator-col:hover,
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-header .tabulator-col.tabulator-sortable:hover { color: #111 !important; }
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-row:hover,
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-row.tabulator-row-even:hover { background-color: #e6e6e6 !important; }
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-row:hover .tabulator-cell { color: #111 !important; }
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-row.tabulator-selected,
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-row.tabulator-selected .tabulator-cell { background-color: #1976D2 !important; color: #fff !important; }
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-footer .tabulator-page-size { background-color: #fff !important; color: #333 !important; border: 1px solid #aaa !important; }
.rb-tabulator-root[data-rb-theme-mode="light"] .tabulator .tabulator-footer .tabulator-page:hover { color: #111 !important; }

.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator,
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-header .tabulator-col,
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-header .tabulator-col .tabulator-col-content .tabulator-col-title,
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-row .tabulator-cell,
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-footer { color: #ddd !important; }
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-header .tabulator-col:hover,
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-header .tabulator-col.tabulator-sortable:hover { color: #fff !important; background-color: #444 !important; }
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-row:hover,
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-row.tabulator-row-even:hover { background-color: #2a2a2a !important; }
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-row:hover .tabulator-cell { color: #fff !important; }
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-row.tabulator-selected,
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-row.tabulator-selected .tabulator-cell { color: #fff !important; }
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-footer .tabulator-page-size { background-color: #222 !important; color: #ddd !important; border: 1px solid #444 !important; }
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-footer .tabulator-page:hover { color: #fff !important; }
/* The midnight theme writes the page numbers it does not show in #333: dark grey on its grey buttons. */
.rb-tabulator-root[data-rb-theme-mode="dark"] .tabulator .tabulator-footer .tabulator-page:not(.active) { color: #ddd !important; }

/* Moving row clone — Tabulator appends it to <body>, outside .rb-tabulator-root.
   Default theme gives it a white/light background, so force dark text for contrast. */
.tabulator-row.tabulator-moving,
.tabulator-row.tabulator-moving .tabulator-cell { color: #333 !important; }
`;

  // ──────────────────────────────────────────────────────────────────────────
  // "inherit" theme — framework-agnostic. Sits on top of Tabulator's structural
  // (light) CSS and overrides only COLORS so the table inherits the page:
  //   • background → transparent (theme shows through)
  //   • text       → inherit (currentColor = page text color)
  //   • borders/header/hover → derived from currentColor via color-mix
  // No daisyUI / Tailwind hardcoded. A host MAY override from outside:
  //   rb-tabulator { --rb-table-border/-header-bg/-row-alt-bg/-row-hover-bg/-accent/-accent-text }
  // ──────────────────────────────────────────────────────────────────────────
  const INHERIT_OVERRIDE_CSS = `
.rb-theme-inherit .tabulator { background: transparent !important; color: inherit !important; border: 1px solid var(--rb-table-border, color-mix(in srgb, currentColor 18%, transparent)) !important; }
.rb-theme-inherit .tabulator .tabulator-header { background: var(--rb-table-header-bg, color-mix(in srgb, currentColor 7%, transparent)) !important; color: inherit !important; border-bottom: 1px solid var(--rb-table-border, color-mix(in srgb, currentColor 18%, transparent)) !important; }
.rb-theme-inherit .tabulator .tabulator-header .tabulator-col { background: transparent !important; color: inherit !important; border-right: 1px solid var(--rb-table-border, color-mix(in srgb, currentColor 10%, transparent)) !important; }
.rb-theme-inherit .tabulator .tabulator-header .tabulator-col.tabulator-frozen { background: var(--rb-table-header-bg, color-mix(in srgb, currentColor 7%, var(--rb-table-surface, transparent))) !important; }
.rb-theme-inherit .tabulator .tabulator-header .tabulator-col.tabulator-sortable:hover { background: color-mix(in srgb, currentColor 10%, var(--rb-table-surface, transparent)) !important; }
.rb-theme-inherit .tabulator .tabulator-tableholder { background: transparent !important; }
.rb-theme-inherit .tabulator .tabulator-tableholder .tabulator-table { background: transparent !important; color: inherit !important; }
.rb-theme-inherit .tabulator .tabulator-row { background: var(--rb-table-surface, transparent) !important; color: inherit !important; border-bottom: 1px solid var(--rb-table-border, color-mix(in srgb, currentColor 9%, transparent)) !important; }
.rb-theme-inherit .tabulator .tabulator-row.tabulator-row-even { background: var(--rb-table-row-alt-bg, color-mix(in srgb, currentColor 4%, var(--rb-table-surface, transparent))) !important; }
.rb-theme-inherit .tabulator .tabulator-row:hover, .rb-theme-inherit .tabulator .tabulator-row.tabulator-row-even:hover { background: var(--rb-table-row-hover-bg, color-mix(in srgb, currentColor 10%, var(--rb-table-surface, transparent))) !important; color: inherit !important; }
.rb-theme-inherit .tabulator .tabulator-row .tabulator-cell { border-right: 1px solid var(--rb-table-border, color-mix(in srgb, currentColor 7%, transparent)) !important; color: inherit !important; }
.rb-theme-inherit .tabulator .tabulator-row .tabulator-cell.tabulator-row-header { background: var(--rb-table-header-bg, color-mix(in srgb, currentColor 7%, var(--rb-table-surface, transparent))) !important; border-bottom: none !important; }
.rb-theme-inherit .tabulator .tabulator-row.tabulator-selected, .rb-theme-inherit .tabulator .tabulator-row.tabulator-selected .tabulator-cell { background: var(--rb-table-accent, color-mix(in srgb, currentColor 22%, var(--rb-table-surface, transparent))) !important; color: var(--rb-table-accent-text, inherit) !important; }
.rb-theme-inherit .tabulator .tabulator-footer { background: transparent !important; color: inherit !important; border-top: 1px solid var(--rb-table-border, color-mix(in srgb, currentColor 18%, transparent)) !important; }
.rb-theme-inherit .tabulator .tabulator-footer .tabulator-paginator { color: inherit !important; }
.rb-theme-inherit .tabulator .tabulator-footer .tabulator-page { background: var(--rb-table-header-bg, color-mix(in srgb, currentColor 7%, transparent)) !important; color: inherit !important; border: 1px solid var(--rb-table-border, color-mix(in srgb, currentColor 18%, transparent)) !important; }
.rb-theme-inherit .tabulator .tabulator-footer .tabulator-page:hover { background: color-mix(in srgb, currentColor 14%, transparent) !important; }
.rb-theme-inherit .tabulator .tabulator-footer .tabulator-page.active { background: var(--rb-table-accent, color-mix(in srgb, currentColor 30%, transparent)) !important; color: var(--rb-table-accent-text, inherit) !important; border-color: var(--rb-table-accent, transparent) !important; }
.rb-theme-inherit .tabulator .tabulator-footer .tabulator-page-size, .rb-theme-inherit .tabulator .tabulator-header-filter input, .rb-theme-inherit .tabulator .tabulator-header-filter select { background: transparent !important; color: inherit !important; border: 1px solid var(--rb-table-border, color-mix(in srgb, currentColor 18%, transparent)) !important; }
/* Where a column can be dragged wider: seen while it is pointed at, one line between two columns otherwise. */
.rb-theme-inherit .tabulator .tabulator-col-resize-handle { border-right: none !important; }
.rb-theme-inherit .tabulator .tabulator-col-resize-handle:hover { border-right: 2px solid var(--rb-table-accent, color-mix(in srgb, currentColor 45%, transparent)) !important; }
.rb-theme-inherit .tabulator .tabulator-calcs-holder, .rb-theme-inherit .tabulator .tabulator-calcs-holder .tabulator-row, .rb-theme-inherit .tabulator .tabulator-row.tabulator-calcs, .rb-theme-inherit .tabulator .tabulator-row.tabulator-calcs:hover { background: var(--rb-table-header-bg, color-mix(in srgb, currentColor 7%, var(--rb-table-surface, transparent))) !important; color: inherit !important; font-weight: bold; }
.rb-theme-inherit .tabulator .tabulator-calcs-holder { border-top: 1px solid var(--rb-table-border, color-mix(in srgb, currentColor 18%, transparent)) !important; border-bottom: none !important; }
`;

  // Map theme names → embedded CSS strings
  const THEME_CSS_MAP: Record<TableTheme, string> = {
    'light': lightCSS, 'default': lightCSS,
    'simple': simpleCSS,
    'midnight': midnightCSS,
    'modern': modernCSS,
    'site-dark': siteDarkCSS,
    'bootstrap3': bootstrap3CSS,
    'bootstrap4': bootstrap4CSS,
    'bootstrap5': bootstrap5CSS,
    'semanticui': semanticuiCSS,
    'bulma': bulmaCSS,
    'materialize': materializeCSS,
    'midnight-site': midnightCSS,
  };

  // Themes that use light text on a dark background
  const DARK_THEMES = new Set(['midnight', 'midnight-site', 'site-dark']);

  // Prefix .tabulator selectors with a wrapper class for CSS isolation.
  // Enables multiple differently-themed tables on the same page.
  function scopeCSS(css: string, scopeClass: string): string {
    return css.replace(/(^|[},]\s*)(\.tabulator)/gm, `$1.${scopeClass} $2`);
  }

  // Strip sourceMappingURL comments from raw CSS strings.
  // The ?raw Vite imports include these from the tabulator-tables package;
  // when injected into <style> tags the browser tries to fetch the .map file → 404.
  function stripSourceMapComment(css: string): string {
    return css.replace(/\/\*#\s*sourceMappingURL=.*?\*\//g, '');
  }

  let container: HTMLDivElement;
  /** What the dashboard around it says for all its widgets. */
  let dashboard: DashboardValues = {};
  let stopFollowing: (() => void) | undefined;
  let table: any = null;
  let isReady = false;
  let isMounted = false;
  // See watchSize() below.
  let sizeObserver: ResizeObserver | null = null;
  let hadSize = false;
  let [drawnWidth, drawnHeight] = [0, 0];
  let resettled: ReturnType<typeof setTimeout> | undefined;
  // See fitToContent() below.
  let fitPending = true;
  let fitWidth = 0;
  let readerSized = false;
  const dispatch = createEventDispatcher();

  /** The table's settings in Tabulator's words. */
  $: settings = (config ? tabulatorSettingsOf(config) : options ?? {}) as Record<string, any>;
  $: said = {
    columns: columns?.length ? columns : settings.columns,
    definitions: settings.autoColumnsDefinitions,
    hiddenColumns: config?.hiddenColumns,
    columnOrder: config?.columnOrder,
    totals: config?.totals,
    currency: currency || config?.currency,
    dashboard,
  } as SaidOfColumns;
  $: clicks = clicksFilter || config?.clicksFilter === true;
  $: look = theme || String(settings.theme ?? '');
  $: if (isMounted) injectCSS(look);
  /** Fills its tile, unless its author gave it a height of its own. */
  $: fills = fillHeight && [settings.height, settings.minHeight, settings.maxHeight].every((h) => h === undefined);
  /** A top 5 has the length its author wanted; the Canvas itself stops a list of rows here, and nobody asked for that. */
  const LONG_LIST = 500;
  $: isCut = rowLimit > 0 && (data?.length ?? 0) >= rowLimit && (rowLimit >= LONG_LIST || !!config?.totals);
  $: note = !isCut ? '' : `First ${writeNumber(data.length)} rows.`
    + (config?.totals ? ' The total is of these.' : '')
    + (interactive ? ' Raise the limit in the Data tab to see more.' : '');

  // Inject Tabulator CSS into document <head>.
  // - No theme / 'light' / 'default' → global injection (default styling)
  // - Named theme → scoped injection with .rb-theme-{name} prefix so the
  //   theme only affects descendants of an opted-in element
  function injectCSS(resolvedTheme: string) {
    // Always inject contrast fix CSS (once) — ensures readable text on any host page
    const contrastId = 'rb-tabulator-contrast-fix';
    if (!document.getElementById(contrastId)) {
      const contrastStyle = document.createElement('style');
      contrastStyle.id = contrastId;
      contrastStyle.textContent = CONTRAST_FIX_CSS;
      document.head.appendChild(contrastStyle);
    }

    // Default (no theme) / 'inherit' → inherit the host theme; 'light' → stock light.
    const isInherit = !resolvedTheme || resolvedTheme === 'default' || resolvedTheme === 'inherit';
    if (isInherit || resolvedTheme === 'light') {
      // Tabulator's structural (layout) CSS — always needed.
      const cssId = 'rb-tabulator-css';
      if (!document.getElementById(cssId)) {
        const style = document.createElement('style');
        style.id = cssId;
        style.textContent = stripSourceMapComment(lightCSS);
        document.head.appendChild(style);
      }
      // Color override: inherit page bg/text, derive structure from currentColor.
      if (isInherit && !document.getElementById('rb-tabulator-inherit')) {
        const style = document.createElement('style');
        style.id = 'rb-tabulator-inherit';
        style.textContent = INHERIT_OVERRIDE_CSS;
        document.head.appendChild(style);
      }
      return;
    }

    // Themed → inject scoped CSS (deduplicated per theme name)
    const scopeClass = `rb-theme-${resolvedTheme}`;
    const cssId = `rb-tabulator-css-${resolvedTheme}`;
    if (document.getElementById(cssId)) return;

    const rawCSS = stripSourceMapComment(THEME_CSS_MAP[resolvedTheme as TableTheme] || lightCSS);
    const style = document.createElement('style');
    style.id = cssId;
    style.textContent = scopeCSS(rawCSS, scopeClass);
    document.head.appendChild(style);

    if (resolvedTheme === 'midnight-site') {
      const siteId = 'rb-tabulator-css-midnight-site-overrides';
      if (!document.getElementById(siteId)) {
        const siteStyle = document.createElement('style');
        siteStyle.id = siteId;
        siteStyle.textContent = scopeCSS(MIDNIGHT_SITE_CSS, scopeClass);
        document.head.appendChild(siteStyle);
      }
    }
  }

  // Default (no theme) / 'inherit' → inherit the host theme via .rb-theme-inherit.
  $: isInheritTheme = !look || look === 'default' || look === 'inherit';

  // Computed theme wrapper class for CSS scoping
  $: themeWrapperClass = isInheritTheme
    ? 'rb-tabulator-root rb-theme-inherit'
    : (look !== 'light' ? `rb-tabulator-root rb-theme-${look}` : 'rb-tabulator-root');

  // Text color: inherit (page currentColor) for the inherit theme; explicit for
  // named light/dark themes (Tabulator themes don't set their own text color).
  $: themeTextColor = isInheritTheme ? 'inherit' : (DARK_THEMES.has(look) ? '#ddd' : '#333');
  // 'inherit' mode keeps the hardcoded contrast-fix CSS (light/dark only) inert.
  $: themeMode = isInheritTheme ? 'inherit' : (DARK_THEMES.has(look) ? 'dark' : 'light');

  // TODO 5h: Tabulator draws its own footer, so the reader's page controls get their ids
  // from here, right after it renders, and again on every render because Tabulator rebuilds
  // the footer when the page changes. Ids only — no class, listener, order or option changes.
  function tagPagerControls(): void {
    if (!container) return;
    const pagerId = (name: string) => (componentId ? `${componentId}_${name}` : name);
    container.querySelectorAll('.tabulator-footer .tabulator-page').forEach((el) => {
      const page = (el as HTMLElement).getAttribute('data-page');
      if (page) (el as HTMLElement).id = pagerId(`btnTabulatorPage-${page}`);
    });
    const size = container.querySelector('.tabulator-footer .tabulator-page-size');
    if (size) (size as HTMLElement).id = pagerId('selectTabulatorPageSize');
  }

  // The rows and cells Tabulator draws get ids too, so a reader names "row n of this table"
  // and not Tabulator's classes: tabRow-<cid>-<n> and tabCell-<cid>-<n>-<field>, n the row's
  // place as drawn on the page (0 is the top row, after the table's own sort and filter), and
  // tabLink-<cid>-<n>-<field> is the link a cell shows. A row
  // is named when Tabulator first lays it out (rowFormatter), and the drawn rows again after every
  // render, scroll and row added, taken away or moved, since Tabulator keeps a row's element.
  // Only a table with a component id. Ids only — no class, listener, order or option changes.
  const drawnRows = new WeakMap<Element, any>();
  function tagRow(row: any, el: Element): void {
    const position = row.getPosition();
    if (position === false) return;
    const n = position - 1;
    el.id = `tabRow-${componentId}-${n}`;
    row.getCells().forEach((cell: any) => {
      const field = cell.getField();
      if (!field) return;
      const box = cell.getElement(), link = box.querySelector('a');
      box.id = `tabCell-${componentId}-${n}-${field}`;
      if (link) link.id = `tabLink-${componentId}-${n}-${field}`;
    });
  }
  /** The name of a column, which sorts, and the box in it that filters: tabHeading-<cid>-<field>, tabHeadingFilter-<cid>-<field>. */
  function tagHeadings(): void {
    if (!container || !componentId) return;
    table?.getColumns().forEach((column: any) => {
      const field = column.getField(), heading = column.getElement();
      if (!field) return;
      heading.id = `tabHeading-${componentId}-${field}`;
      const box = heading.querySelector('.tabulator-header-filter input, .tabulator-header-filter select');
      if (box) box.id = `tabHeadingFilter-${componentId}-${field}`;
    });
  }
  function tagRows(): void {
    if (!container || !componentId) return;
    container.querySelectorAll('.tabulator-row').forEach((el) => {
      const row = drawnRows.get(el);
      if (row) tagRow(row, el);
    });
  }

  // ── What the table is made of ─────────────────────────────────────────────

  const rows = (): Record<string, any>[] => (asksPages() ? page : data ?? []);
  /** The rows of the page Tabulator asked for last. */
  let page: Record<string, any>[] = [];
  const isSheet = () => !!settings.spreadsheet;
  /** Tabulator asks the server for its rows itself, page by page. */
  const asksPages = () => !!(reportId && apiBaseUrl) && (settings.paginationMode === 'remote' || !!settings.progressiveLoad);

  let drawn: TableColumns = { columns: [], highlights: new Map() };
  /** Tabulator makes its columns: a spreadsheet, and a table that has to ask for its rows to know them. */
  const makesColumns = () => isSheet() || (!said.columns?.length && (asksPages() || settings.autoColumns === false));
  /** Its columns, or nothing where Tabulator makes them. A table with no rows has none, when they are not listed. */
  function columnsNow(): TableColumns | null {
    if (makesColumns()) return null;
    const next = tableColumns(said, rows);
    if (interactive) for (const c of next.columns) if (c.field) c.titleFormatter = titleWithButton;
    return next;
  }
  function titleWithButton(cell: any): HTMLElement {
    const field = cell.getColumn().getField();
    const title = document.createElement('span');
    title.textContent = cell.getValue();
    title.append(columnButton(`btnColumnSettings-${componentId}-${field}`, field, cell.getValue(), () => dispatch('columnSettings', { field })));
    return title;
  }

  /** What is said of the columns, and what their rows make of them: another kind of value is written, sorted and added up otherwise. */
  const keyOfColumns = ({ columns: all }: TableColumns): string => JSON.stringify(
    [said, writtenLike(), all.map((c: Column) => [c.field, c.title, c.sorter, c.hozAlign, !!c.bottomCalc]).sort()],
    (key, value) => (key === 'width' || key === 'columnOrder' ? undefined : value));
  /** Their places and their widths: a person who drags a column has given the table those already. */
  const placesOf = ({ columns: all }: TableColumns): Column[] => all.map(({ field, width }) => ({ field, width }));
  const hasTotals = (columns: Column[] = []): boolean => columns.some((c) => !!c.bottomCalc || hasTotals(c.columns));
  /** Everything Tabulator takes only when it is built: another one of these is another table. Its line of totals never goes away by itself. */
  function keyOfTable(): string {
    const { columns: _c, autoColumnsDefinitions: _d, theme: _t, initialSort: _s, ...own } = settings;
    const now = columnsNow();
    return JSON.stringify([own, fills, interactive, hasPages(), now === null, hasTotals(now?.columns)]);
  }
  let [builtTable, builtColumns, builtSort]: string[] = ['', '', ''];
  let builtPlaces: Column[] = [];
  let builtRows: unknown = null;

  /** One page needs no pages. */
  function hasPages(): boolean {
    if (settings.pagination === false || settings.progressiveLoad || isSheet()) return false;
    if (asksPages() || settings.paginationSizeSelector) return true;
    const isAsked = settings.pagination !== undefined || !!settings.paginationMode;
    if (!isAsked && fillHeight) return false;
    const size = isAsked ? settings.paginationSize : 50;
    return typeof size !== 'number' || rows().length > size;
  }

  const fieldsOf = (columns: Column[]): string[] => columns.flatMap((c) => c.columns ?? [c]).map((c) => c.field);

  type Sort = { column: string; dir: string }[];
  /** The sort its settings ask for, by the columns it has: a question can be sorted by one that is hidden. */
  function sortAsked(): Sort {
    const fields = fieldsOf(drawn.columns);
    return (Array.isArray(settings.initialSort) ? settings.initialSort : [])
      .map(({ column, dir }: Sort[number]) => ({ column, dir })) // entries of its own: Tabulator writes into the ones it is given
      .filter(({ column }: Sort[number]) => fields.includes(column) || (fields.length === 0 && makesColumns()));
  }
  const sortNow = (): Sort => table.getSorters().map((s: any) => ({ column: s.field, dir: s.dir }));

  /** Scrolls to a column, once the table has drawn its rows and given its columns their widths. */
  const showColumn = (field: string) => requestAnimationFrame(() => requestAnimationFrame(() => {
    table?.scrollToColumn(field, 'left', false).catch(() => {}); // it can be gone again by now
  }));

  /** Brings a table that stands up to date with its settings and its rows, and touches nothing that did not change. */
  function updateTable() {
    if (!isReady || !table) return;
    if (keyOfTable() !== builtTable) return build();
    try {
      const next = columnsNow();
      const fieldsBefore = fieldsOf(drawn.columns);
      const hasNewRows = builtRows !== data;
      builtRows = data;
      const now = sortNow();
      const key = next ? keyOfColumns(next) : '';
      const hasNewColumns = !!next && (key !== builtColumns || JSON.stringify(placesOf(next)) !== JSON.stringify(builtPlaces));
      if (hasNewColumns) {
        [drawn, builtColumns, builtPlaces, fitPending, readerSized] = [next, key, placesOf(next), true, false];
        table.setColumns(next.columns);
      }
      // Sorted as asked when another sort is asked for; else as it stands, by a reader or not, which new columns know nothing of.
      const asked = sortAsked();
      const isAskedAnew = JSON.stringify(asked) !== builtSort;
      builtSort = JSON.stringify(asked);
      const sort = isAskedAnew ? asked : now;
      if (hasNewColumns ? sort.length > 0 : JSON.stringify(sort) !== JSON.stringify(now)) table.setSort(sort);
      const filled = hasNewRows && !asksPages() && !isSheet() ? table.replaceData(rows()) : undefined;
      if (fitPending) fitToContent();
      // The one column a person just added stands at the far end of a wide table: it is shown.
      const added = interactive && hasNewColumns && fieldsBefore.length ? fieldsOf(drawn.columns).filter((field) => !fieldsBefore.includes(field)) : [];
      if (added.length === 1) void Promise.resolve(filled).then(() => showColumn(added[0]));
    } catch (err) {
      console.error('rb-tabulator update error', err);
      dispatch('renderError', { message: String(err) });
    }
  }

  /**
   * Redraw once, the first time the table is actually on screen.
   *
   * A Tabulator built inside a hidden container has nothing to measure: every height reads 0,
   * so its virtual renderer decides that no rows fit and creates no row elements at all. The
   * table still holds the data — its own footer says "Showing 1-3 of 3 rows" — but the grid is
   * empty, and nothing inside Tabulator notices when the container is shown later, so it stays
   * empty for good. This is not an exotic state: tab panels here are hidden with the `hidden`
   * attribute rather than removed from the DOM, so any preview tab that receives its data before
   * the user switches to it builds its table this way.
   *
   * So watch the container and redraw when it first gains a size: `hadSize` is seeded from the
   * current measurement, so a table that was built on screen does not redraw for it.
   *
   * A table on screen whose tile is made larger or smaller (a widget pulled at its corner, a window,
   * a phone turned) is laid out again once, when the size stands still. Tabulator's own `autoResize`
   * does it at every step of the way: a table with many columns takes half a second for each, and
   * the hand that pulls the corner waits for it.
   */
  function watchSize() {
    if (sizeObserver || !container || typeof ResizeObserver === 'undefined') return;

    hadSize = container.offsetWidth > 0 || container.offsetHeight > 0;

    sizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const hasSize = container.offsetWidth > 0 || container.offsetHeight > 0;
      if (hasSize && !hadSize && isReady && table) {
        try {
          table.redraw(true);
        } catch (err) {
          console.error('rb-tabulator redraw-on-show error', err);
        }
      } else if (hasSize && isReady && (container.clientWidth !== drawnWidth || container.clientHeight !== drawnHeight)) {
        clearTimeout(resettled);
        resettled = setTimeout(layOutAgain, 100);
      }
      hadSize = hasSize;
    });

    sizeObserver.observe(container);
  }

  function layOutAgain() {
    if (!table || !isReady || !container) return;
    [drawnWidth, drawnHeight] = [container.clientWidth, container.clientHeight];
    try {
      table.columnManager.rerenderColumns(true);
      table.redraw();
      if (Math.abs(drawnWidth - fitWidth) >= 2) fitToContent();
    } catch (err) {
      console.error('rb-tabulator redraw-on-resize error', err);
    }
  }

  /**
   * Columns as wide as what they hold (`shared/column-widths.ts`): once the rows are drawn after
   * new data, and again when the tile's width changes - not on a change of page, so the columns
   * do not jump as a reader pages. A column the reader dragged wider or narrower leaves the table
   * to them.
   */
  function fitToContent() {
    if (!table || !isReady || readerSized || !container) return;
    try {
      if (fitColumnsToContent(table, container)) {
        fitPending = false;
        fitWidth = container.clientWidth;
      }
    } catch (err) {
      console.error('rb-tabulator column widths error', err);
    }
  }

  let stopWatchingTheme = () => {};

  onMount(async () => {
    stopFollowing = followDashboard(container, (values) => { dashboard = values; });
    await tick();

    // Read attributes from host custom element (light DOM — just walk up)
    const hostEl = container?.closest('rb-tabulator');
    if (hostEl) {
      if (!reportId) reportId = hostEl.getAttribute('report-id') || '';
      if (!apiBaseUrl) apiBaseUrl = hostEl.getAttribute('api-base-url') || '';
      if (!embedToken) embedToken = hostEl.getAttribute('embed-token') || '';
      if (!componentId) componentId = hostEl.getAttribute('component-id') || '';
      if (!Object.keys(reportParams).length) {
        const rp = hostEl.getAttribute('report-params');
        if (rp) try { reportParams = JSON.parse(rp); } catch(e) {}
      }
      if (!testMode) {
        const tm = hostEl.getAttribute('test-mode');
        if (tm === 'true' || tm === '') testMode = true;
      }
      if (!theme) theme = hostEl.getAttribute('theme') || '';
      if (hostEl.getAttribute('clicks-filter') === 'true') clicksFilter = true;
      if (hostEl.hasAttribute('fill-height') && hostEl.getAttribute('fill-height') !== 'false') fillHeight = true;
      if (!rowLimit) rowLimit = Number(hostEl.getAttribute('row-limit')) || 0;
    }

    if (!container) {
      dispatch('renderError', { message: 'Missing container element' });
      return;
    }

    // ========================================================================
    // Smart Mode: if reportId provided, fetch config + data from server
    // ========================================================================
    if (reportId && apiBaseUrl) {
      loading = true;
      error = null;

      try {
        const answer: any = await client().config(reportId);
        config = configIn(answer);
        // What opens the rows behind a row (`drill-through.ts`) reads here whether a click filters instead.
        if (config?.clicksFilter === true) clicksFilter = true;
        if (answer.tabulatorDsl) configDsl = answer.tabulatorDsl;
        dispatch('configLoaded', { configDsl, config: answer });
        await tick();
        if (!asksPages() && !settings.progressiveLoad && !isSheet() && !data?.length) await fetchRows(reportParams);
      } catch (err: any) {
        error = err.message || 'Failed to load report';
        console.error('rb-tabulator self-fetch error:', err);
        dispatch('fetchError', { message: error });
        loading = false;
        return;
      }
      loading = false;
    }

    isMounted = true;
    await tick();
    build();
    watchSize();
    stopWatchingTheme = onThemeChange(coverWhatScrolls);
  });

  async function fetchRows(params: Record<string, string>) {
    const asked = reportQuery(params);
    if (testMode) asked.set('testMode', 'true');
    if (componentId) asked.set('componentId', componentId);
    const answer: any = await client().data(reportId, asked);
    data = Array.isArray(answer) ? answer : (answer?.data || []);
    dispatch('dataFetched', {
      data,
      executionTimeMs: answer?.executionTimeMs || 0,
      totalRows: answer?.totalRows || data.length,
      truncated: answer?.truncated || false,
      reportColumnNames: answer?.reportColumnNames || [],
    });
  }

  /** The settings of the table and what it needs beside them, as Tabulator takes them. */
  function tabulatorOptions(): Record<string, any> {
    const { theme: _theme, autoColumnsDefinitions: _said, ...own } = settings;
    const opts: Record<string, any> = ownCopy(own);
    if (opts.pagination === undefined && !opts.paginationMode && !opts.progressiveLoad && !isSheet()) {
      Object.assign(opts, { pagination: true, paginationSize: 50, paginationCounter: 'rows' });
    }
    // Page by page from the server only where there is one: rows that were handed over are paged here.
    const isServed = !!(reportId && apiBaseUrl);
    const isPaged = opts.paginationMode === 'remote' || !!opts.progressiveLoad;
    if (isPaged && !isServed) {
      delete opts.progressiveLoad;
      Object.assign(opts, { pagination: true, paginationMode: 'local', paginationSize: opts.paginationSize || 25 });
    }
    if (!isServed) for (const mode of ['filterMode', 'sortMode']) if (opts[mode] === 'remote') opts[mode] = 'local';
    if (!hasPages()) opts.pagination = false;
    if (opts.paginationCounter === 'rows') {
      opts.paginationCounter = (size: number, first: number, _page: number, all: number) =>
        (all > 0 ? `Showing ${writeNumber(first)}-${writeNumber(Math.min(first + size - 1, all))} of ${writeNumber(all)} rows` : '');
    }

    if (fills) opts.maxHeight = '100%';
    else opts.height ||= '400px'; // with a height Tabulator draws only the rows in sight
    if (fillHeight) opts.layout ??= 'fitColumns';
    opts.autoResize ??= false; // see watchSize()

    // Tabulator 6: a spreadsheet takes its rows as `spreadsheetData`.
    if (isSheet()) {
      if (rows().length && !opts.spreadsheetData && !opts.spreadsheetSheets) opts.spreadsheetData = data;
    } else if (!(isServed && isPaged)) opts.data = rows();

    const made = columnsNow();
    if (made) {
      drawn = made;
      opts.columns = made.columns;
      delete opts.autoColumns;
    } else drawn = { columns: [], highlights: new Map() };
    if (opts.initialSort) opts.initialSort = sortAsked();
    if (!made && !isSheet()) opts.autoColumnsDefinitions = () => (drawn = tableColumns(said, rows)).columns; // once its first page is there

    if (isServed && (isPaged || opts.filterMode === 'remote' || opts.sortMode === 'remote')) {
      opts.ajaxURL = client().dataUrl(reportId);
      // Every page Tabulator asks for carries the page's credential, as the widget's own requests do.
      opts.ajaxConfig = { method: 'GET', headers: client().headers() };
      const params: Record<string, string> = {};
      for (const [k, v] of Object.entries(reportParams ?? {})) params[k] = String(v);
      if (testMode) params.testMode = 'true';
      if (componentId) params.componentId = componentId;
      if (Object.keys(params).length > 0) opts.ajaxParams = params;
      // Tabulator takes the rows out of the answer itself only where it asks for pages.
      opts.ajaxResponse = (_url: string, _params: any, response: any) => {
        const failed = failureIn(response);
        if (failed) {
          error = failed;
          dispatch('fetchError', { message: failed });
        }
        page = failed ? [] : Array.isArray(response) ? response : (response?.data ?? []);
        return isPaged && !failed ? response : isPaged ? { data: [], last_page: 1 } : page;
      };
    }

    withColumnFloor(opts);
    if (interactive) {
      opts.columnDefaults = { headerSortTristate: true, ...opts.columnDefaults }; // the third click takes the sort away
      opts.movableColumns = true;
    }

    const color = highlighter(() => drawn.highlights, rows, opts.rowFormatter);
    opts.rowFormatter = (row: any) => {
      color(row);
      // An export or print lays out its own copy of the row through this same formatter, and a totals row has no place among
      // the rows: only the table's own rows are named.
      const el = row.getElement();
      if (!componentId || !el?.classList?.contains('tabulator-row') || el.classList.contains('tabulator-calcs')) return;
      drawnRows.set(el, row);
      tagRow(row, el);
    };
    return opts;
  }

  /** The columns that stay while the others scroll have the color of the page behind them, so nothing shows through. */
  function coverWhatScrolls() {
    const root = container?.parentElement;
    if (!root) return;
    if (container.querySelector('.tabulator-frozen')) root.style.setProperty('--rb-table-surface', colorUnder(root));
    else root.style.removeProperty('--rb-table-surface');
  }

  /** Makes the table, in the place of the one that stands. */
  function build() {
    if (!container) return;
    table?.destroy();
    [isReady, fitPending, readerSized] = [false, true, false];
    try {
      const opts = tabulatorOptions();
      [builtTable, builtColumns, builtSort, builtRows] = [keyOfTable(), keyOfColumns(drawn), JSON.stringify(sortAsked()), data];
      builtPlaces = placesOf(drawn);
      const place = document.createElement('div');
      container.replaceChildren(place);
      const made: any = new Tabulator(place, opts as Options);
      table = made;
      made.on('tableBuilt', () => {
        if (table !== made) return;
        isReady = true;
        [drawnWidth, drawnHeight] = [container.clientWidth, container.clientHeight];
        dispatch('ready', { table });
        updateTable(); // what arrived while it was built
        coverWhatScrolls();
        tagPagerControls();
        tagHeadings();
        if (fitPending) fitToContent();
      });
      made.on('dataProcessed', () => { fitPending = true; });
      made.on('renderComplete', () => {
        tagPagerControls();
        tagHeadings();
        tagRows();
        if (fitPending) requestAnimationFrame(fitToContent);
      });
      made.on('scrollVertical', tagRows);
      made.on('rowDeleted', tagRows);
      made.on('rowMoved', tagRows);
      // A row that came by itself (reactive data, one dragged in from another table) has no place until Tabulator counts again.
      made.on('rowAdded', () => queueMicrotask(() => { made.rowManager.regenerateRowPositions(); tagRows(); }));
      made.on('scrollHorizontal', coverWhatScrolls);
      made.on('columnResized', (column: any) => {
        if (!interactive) { readerSized = true; return; }
        // The author's width from now on: the other columns share what is left, as they will on the published page.
        const [field, width] = [column.getField(), Math.round(column.getWidth())];
        column.getDefinition().width = width;
        builtPlaces = builtPlaces.map((c) => (c.field === field ? { field, width } : c));
        fitToContent();
        dispatch('columnResized', { field, width });
      });
      made.on('columnMoved', (_column: any, all: any[]) => {
        if (!interactive) return;
        const columnOrder = all.map((c) => c.getField());
        builtPlaces = columnOrder.map((field) => builtPlaces.find((c) => c.field === field) ?? { field });
        dispatch('columnMoved', { columnOrder });
      });
      made.on('rowClick', (e: any, row: any) => dispatch('rowClick', { event: e, row, rowData: row.getData() }));
      // One cell, not the whole row: a cube's drill-through is a question about the number that
      // was clicked, so the field it belongs to travels with the row it is in.
      made.on('cellClick', (e: any, cell: any) => {
        dispatch('cellClick',
          { event: e, field: cell.getField(), value: cell.getValue(), rowData: cell.getRow().getData() });
        // Clicks that filter the dashboard (`clicksFilter` in this table's DSL): the cell clicked
        // is a value of its own column, so that column is the field selected - one event, the
        // same shape a slicer's pick has. Nothing is sent when the author did not tick the box,
        // and nothing when the cell is empty: a selection of nothing takes every row away.
        if (!clicks) return;
        const field = cell.getField();
        const raw = cell.getValue();
        const value = raw == null ? '' : String(raw);
        if (!field || !value) return;
        dispatch(CROSS_FILTER_EVENT, { field, value });
      });
      made.on('dataLoaded', (d: any) => dispatch('dataLoaded', { data: d }));
      made.on('dataFiltered', (filters: any[], all: any[]) => dispatch('dataFiltered', { filters, rowCount: all.length }));
    } catch (err) {
      console.error('rb-tabulator init error', err);
      dispatch('renderError', { message: String(err) });
    }
  }

  /** A header that was clicked has sorted the table by now: the Canvas keeps it. */
  function onClick(e: MouseEvent) {
    const target = e.target as Element;
    if (!interactive || !table || !target.closest('.tabulator-col.tabulator-sortable') || target.closest('.tabulator-header-filter')) return;
    const [by] = table.getSorters();
    dispatch('columnSorted', { field: by?.field ?? '', dir: by?.dir ?? '' });
  }

  afterUpdate(() => { if (isMounted) updateTable(); });

  onDestroy(() => {
    stopFollowing?.();
    stopWatchingTheme();
    if (sizeObserver) {
      clearTimeout(resettled);
      sizeObserver.disconnect();
      sizeObserver = null;
    }
    table?.destroy();
    table = null;
  });

  export { updateTable as updateTable };

  export function redraw() {
    if (table) table.redraw(true);
  }

  /** Asks for its config and rows again, with these parameters over its own. */
  export async function reload(params: Record<string, string> = {}) {
    if (!reportId || !apiBaseUrl) {
      console.warn('rb-tabulator: reload requires reportId and apiBaseUrl');
      return;
    }
    loading = true;
    try {
      const answer: any = await client().config(reportId);
      config = configIn(answer);
      if (answer.tabulatorDsl) configDsl = answer.tabulatorDsl;
      if (asksPages()) {
        reportParams = { ...reportParams, ...params };
        build();
      } else await fetchRows({ ...reportParams, ...params });
    } catch (err: any) {
      error = err.message || 'Failed to fetch data';
      dispatch('fetchError', { message: error });
    }
    loading = false;
  }
</script>

<div class={themeWrapperClass} class:rb-table-fill={fills} class:rb-table-noted={note} data-rb-theme-mode={themeMode} style:color={themeTextColor}>
  {#if loading}
    <div class="rb-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>Loading...</div>
  {/if}
  {#if error}
    <div class="rb-error" id={componentId ? `widgetError-${componentId}` : undefined}>{error}</div>
  {/if}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div bind:this={container} class="rb-table-room" id={componentId ? `widgetTabulator-${componentId}` : undefined}
       style:display={loading || error ? 'none' : 'block'} on:click={onClick}></div>
  {#if note && !loading && !error}
    <div class="rb-table-note" id={componentId ? `widgetTableNote-${componentId}` : undefined}>{note}</div>
  {/if}
</div>

<style>
  /* Filling its tile: the host has the height of its box, and the table nothing of its own to add to it. */
  .rb-table-fill, .rb-table-fill .rb-table-room {
    position: absolute;
    inset: 0;
  }
  .rb-table-fill.rb-table-noted .rb-table-room {
    bottom: 18px;
  }
  /* What a reader has to know of what is not there: "First 500 rows." */
  .rb-table-note {
    font-size: 11px;
    line-height: 16px;
    opacity: 0.7;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rb-table-fill .rb-table-note {
    position: absolute;
    left: 4px;
    right: 4px;
    bottom: 0;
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
</style>
