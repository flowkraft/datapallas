# DataPallas Web Components

Reusable web components for data visualization. Works in **any framework**: Angular, React, Vue, Grails, WordPress, plain HTML.

## Quick Start

```html
<rb-report
    report-id="sales-summary"
    api-base-url="https://your-server/api">
</rb-report>
```

The component:
1. Asks the server for the report's configuration
2. Renders a parameter form (if configured)
3. Asks for the data when the user submits
4. Displays the visualizations (table, chart, pivot, or the published dashboard) the configuration names

**Server is the single source of truth.** All configuration comes from Groovy DSL files on the server.

---

## Available Components

Every component, with its purpose in one line, its attributes, events and methods, is listed in
`argus/api-contracts/contracts/web-components/custom-elements.json`, written from the components' sources.
The ones most pages use:

| Component | Purpose |
|-----------|---------|
| `<rb-report>` | A whole report: its parameters and visualizations, or its published dashboard |
| `<rb-tabulator>` | A data table with sorting, filtering, pagination |
| `<rb-chart>` | A chart (bar, line, pie, etc.) |
| `<rb-pivot-table>` | A pivot table with aggregation |
| `<rb-parameters>` | A report's parameter form |
| `<rb-value>` | One value of a report's data |

The data widgets share the same attributes:

| Attribute | Required | Description |
|-----------|----------|-------------|
| `report-id` | Yes | Report folder name (e.g., `"sales-summary"`) |
| `api-base-url` | Yes | Base URL of the API (e.g., `"https://your-server/api"`) |
| `embed-token` | On a page outside DataPallas | The credential a report's **Usage** tab gives; a signed-in visitor's session needs none |
| `component-id` | No | Which of the report's named configurations the widget shows |
| `report-params` | No | The report's parameters, as JSON (`{"year": "2025"}`) |
| `test-mode` | No | Run the report in its test mode |

They send the same events, each a `CustomEvent` with its `detail`:

| Event | Sent when |
|-------|-----------|
| `configLoaded` | The configuration arrived (`detail.configDsl` is its DSL source) |
| `dataFetched` | The rows arrived (`detail.data` is the rows) |
| `fetchError` | The server could not be asked, or refused (`detail.message`) |
| `renderError` | The answer could not be drawn (`detail.message`) |

---

## Installation

### Load via Script Tag

```html
<!-- UMD format (works everywhere) -->
<script src="path/to/rb-webcomponents.umd.js"></script>

<!-- ES module format (modern browsers) -->
<script type="module" src="path/to/rb-webcomponents.es.js"></script>
```

### Build from Source

```bash
npm install
npm run build
# Copy dist/rb-webcomponents.umd.js to your project
```

---

## Component Usage

### Report (`<rb-report>`)

Shows the parameters form and all visualizations (table, chart, pivot) in one component, or the report's
published dashboard:

```html
<rb-report report-id="sales-summary" api-base-url="https://your-server/api"></rb-report>
```

### Data Table (`<rb-tabulator>`)

```html
<rb-tabulator report-id="sales-summary" api-base-url="https://your-server/api"></rb-tabulator>
```

### Chart (`<rb-chart>`)

```html
<rb-chart report-id="sales-summary" api-base-url="https://your-server/api" style="height: 300px;"></rb-chart>
```

### Pivot Table (`<rb-pivot-table>`)

```html
<rb-pivot-table report-id="sales-summary" api-base-url="https://your-server/api"></rb-pivot-table>
```

### Parameter Form (`<rb-parameters>`)

```html
<rb-parameters report-id="sales-summary" api-base-url="https://your-server/api"></rb-parameters>
```

---

## Said Once for the Whole Page

What several components share stands on the element around them, `<div class="rb-dashboard-root">`. A component that says it
itself keeps its own.

| Attribute | Example | What it does |
|---|---|---|
| `data-currency` | `EUR` | the currency of every amount that names none. Without one an amount has no sign |
| `data-decimals` | `0` | how many decimals numbers have. Without it, as many as suit the number |
| `data-compact` | `true` | large numbers are short: 1.2K |
| `data-locale` | `de-DE` | the language numbers and dates are written in. Without it, the reader's own |
| `data-palette` | `warm` | the colors of the charts: `warm`, `cool`, `pastel`, `mono` |
| `data-auto-refresh` | `5` | how often all data is asked again, in minutes |

## Refreshing Data

Every data widget has a `reload(params)` method: it asks for its config and rows again, with these parameters.

```javascript
const table = document.getElementById('myTable');

table.reload({ startDate: '2025-01-01', endDate: '2025-12-31' });
```

---

## Integration Examples

### Angular

```typescript
@Component({
  template: `
    <rb-report
        [attr.report-id]="reportId"
        [attr.api-base-url]="apiBaseUrl"
        (dataFetched)="onRows($any($event).detail.data)">
    </rb-report>
  `,
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class ReportViewComponent {
  reportId = 'sales-summary';
  apiBaseUrl = 'https://your-server/api';
}
```

### Grails

```gsp
<!DOCTYPE html>
<html>
<head>
    <asset:javascript src="rb-webcomponents.umd.js"/>
</head>
<body>
    <rb-report
        report-id="sales-summary"
        api-base-url="${grailsApplication.config.DataPallas.apiUrl}"
        embed-token="${embedToken}">
    </rb-report>
</body>
</html>
```

### WordPress

```php
<?php
// In your theme's functions.php
function enqueue_rb_components() {
    wp_enqueue_script(
        'rb-webcomponents',
        get_template_directory_uri() . '/js/rb-webcomponents.umd.js',
        array(),
        '1.0.0',
        true
    );
}
add_action('wp_enqueue_scripts', 'enqueue_rb_components');
```

```php
<!-- In your template -->
<rb-report
    report-id="sales-summary"
    api-base-url="<?php echo esc_attr(get_option('rb_api_url')); ?>"
    embed-token="<?php echo esc_attr(get_option('rb_embed_token')); ?>">
</rb-report>
```

### Plain HTML

```html
<!DOCTYPE html>
<html>
<head>
    <script src="rb-webcomponents.umd.js"></script>
</head>
<body>
    <rb-tabulator report-id="sales-summary" api-base-url="https://your-server/api"></rb-tabulator>

    <script>
        // Optional: refresh the data with new parameters
        document.querySelector('rb-tabulator').reload({ year: '2025' });
    </script>
</body>
</html>
```

---

## API Endpoints

Components communicate with the DataPallas Spring Boot server:

### GET `/api/reports/{reportId}/config`

Returns the report's configuration (parsed from its Groovy DSL).

### GET `/api/reports/{reportId}/data?{parameters}`

Returns the report's rows for these parameters.

---

## Server Configuration (Groovy DSL)

Reports are configured via Groovy DSL files on the server:

```
config/reports/sales-summary/
├── settings.xml
├── reporting.xml
├── sales-summary-report-parameters-spec.groovy
├── sales-summary-tabulator-config.groovy
├── sales-summary-chart-config.groovy
└── sales-summary-pivot-config.groovy
```

### Example: Parameters DSL

```groovy
reportParameters {
    parameter('startDate') {
        type 'date'
        label 'Start Date'
        defaultValue '2025-01-01'
        required true
    }
    parameter('endDate') {
        type 'date'
        label 'End Date'
        required true
        min startDate
    }
    parameter('region') {
        type 'string'
        label 'Region'
        control 'select'
        choices 'SELECT DISTINCT region AS value, region AS label FROM sales ORDER BY 1'
    }
}
```

### Example: Tabulator DSL

```groovy
tabulator {
    options {
        pagination true
        paginationSize 20
    }
    columns {
        column { field 'region'; label 'Region' }
        column { field 'sales'; label 'Sales'; format 'currency' }
    }
}
```

### Example: Chart DSL

```groovy
chart {
    type 'bar'
    data {
        labelField 'region'
        datasets {
            dataset { field 'sales'; label 'Total Sales'; backgroundColor '#3b82f6' }
        }
    }
}
```

### Example: Pivot Table DSL

```groovy
pivotTable {
    rows 'region'
    cols 'quarter'
    values 'sales'
    aggregation 'sum'
    type 'heatmap'
    exclude {
        status 'Cancelled'
    }
}
```

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│  Host Application (Angular / Grails / WordPress / HTML)      │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  <rb-tabulator report-id="X" api-base-url="Y">              │
│  └────────────────────────────────────────────────────────┘  │
│         │                                                     │
│         │ 1. GET /reports/{id}/config                         │
│         │ 2. GET /reports/{id}/data                           │
│         ▼                                                     │
└──────────────────────────────────────────────────────────────┘
          │
          │ HTTP
          ▼
┌──────────────────────────────────────────────────────────────┐
│  DataPallas Spring Boot Server                             │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  Groovy DSL Files (Single Source of Truth)               │ │
│  │  - parameters-spec.groovy                                │ │
│  │  - tabulator-config.groovy                               │ │
│  │  - chart-config.groovy                                   │ │
│  │  - pivot-config.groovy                                   │ │
│  └─────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

**Key Design Principle:** Server is the single source of truth. Web components fetch config and data from the server - you only need to provide `report-id` and `api-base-url` (and `embed-token` on a page outside DataPallas).

---

## Development

```bash
npm install     # Install dependencies
npm run dev     # Dev server with HMR
npm run build   # Production build
npm run check   # TypeScript validation
```

### Build Outputs

- `dist/rb-webcomponents.umd.js` - Universal (works everywhere)
- `dist/rb-webcomponents.es.js` - ES modules (modern bundlers)

---

## Contributor Rule — Svelte reactive-write discipline

**Do not write to a template-bound top-level `let` from inside `render()`,
`renderX()`, or an `afterUpdate` callback.** Doing so triggers an infinite
render loop that freezes the browser.

### Why

Every assignment to a top-level `let` that is read from the template (or from
a `$:` block, or from another reactive expression) calls Svelte's
`$invalidate` — which marks the component dirty → scheduled `afterUpdate` →
fires the same callback again → re-writes the variable → loops forever. The
`_dirty` counter trick we tried earlier makes it worse, because the counter
variable is itself a top-level `let` that the callback mutates.

### Example — WRONG (CPU will peg)

```svelte
<script>
  let container;
  let error = null;  // ← read from template below

  function render() {
    error = null;   // ← triggers $invalidate → next afterUpdate → render() → loop
    // ... build DOM ...
    if (somethingBad) error = "bad";  // ← same story
  }

  afterUpdate(() => { render(); });
</script>

{#if error}<div class="err">{error}</div>{/if}
<div bind:this={container}></div>
```

### Example — RIGHT

```svelte
<script>
  let container;
  let error = null;  // only written from onMount's async fetch path

  function render() {
    if (!container) return;
    container.innerHTML = "";             // direct DOM — not reactive
    if (somethingBad) {
      container.innerHTML = '<div class="err">bad</div>';  // direct DOM
      return;
    }
    // ... build SVG / HTML into container.innerHTML or via appendChild ...
  }

  afterUpdate(() => { render(); });
</script>

{#if error}<div class="err">{error}</div>{/if}
<div bind:this={container}></div>
```

### The allowed exceptions

A top-level `let` that is **never read from the template, from a `$:`
block, or from another reactive expression** is NOT reactive — Svelte's
compiler does not generate `$invalidate` calls for it. You can safely write
to it from `afterUpdate`. Example: `_afterUpdateCount` and
`_lastAfterUpdateLogTime` in `RbTabulator` are used only for
internal logging and are safe.

### The quick audit

For every `.wc.svelte` file:
1. List top-level `let` declarations.
2. For each, ask: is this variable read from the template, a `{#if}`,
   `class:`, `style:`, `$:` block, or another reactive expression?
3. If YES, grep for assignments to it inside any function called from
   `render()`/`renderX()`/`afterUpdate`. If found, that's a loop risk.
4. Either (a) hoist the write outside the render cycle, (b) use
   `container.innerHTML = ...` / imperative DOM instead, or (c) verify the
   write is idempotent AND guarded (e.g. only fires once, like `isReady = true`
   inside a single-fire callback).

### Current status

As of the reliability audit, none of the `.wc.svelte` components have a
template-bound reactive write inside their `render()`/`afterUpdate` path.
Row-2 components (`RbSankey`, `RbGauge`, `RbTrend`, `RbProgress`, `RbDetail`)
were refactored to use `container.innerHTML` for error states. `RbMap` uses
an async `renderMap` which yields the event loop and allows the `_dirty`
counter debounce to work. `RbTabulator`'s `_afterUpdateCount`
writes are to non-template lets (safe).

---

## License

MIT © DataPallas

