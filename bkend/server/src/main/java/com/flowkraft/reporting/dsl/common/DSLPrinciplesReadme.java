package com.flowkraft.reporting.dsl.common;

/**
 * <h1>DataPallas DSL — architecture principles and conventions (read before changing any DSL code)</h1>
 *
 * <p><b>Single source of truth for the DSL principles.</b> All other DSL-related
 * files (parsers, emitter, controller, publisher, frontend mappers) reference
 * this class via Javadoc {@code @see} so the principles live in exactly one
 * place. The API contracts module's README (section Conventions) and
 * {@code contracts/common/glossary.json} ({@code dslKeywords}) say the same.
 *
 * <p>This is a {@code final} no-instance class — it carries no runtime code.
 * Its only purpose is to host this Javadoc as the canonical reference.
 *
 * <h2>Each DSL's purpose</h2>
 *
 * <ul>
 *   <li>{@code chart}: a chart of the report's rows: the column its labels come from, its series and values, and
 *       how it looks.</li>
 *   <li>{@code tabulator}: a table of the report's rows: its columns, what each shows, and how the table pages and
 *       sorts.</li>
 *   <li>{@code pivotTable}: a pivot of the report's rows: the fields down the side, across the top and in the
 *       cells, and how the cells are aggregated and drawn.</li>
 *   <li>{@code slicer}: a list of one field's values to pick from; the picks filter the dashboard's other
 *       tiles.</li>
 *   <li>{@code reportParameters}: the values a report asks for before it runs: each one's type, label, default,
 *       limits and the input that asks for it.</li>
 *   <li>{@code cube}: a cube over the database: the tables it reads and how they join, the dimensions to slice by
 *       and the measures to aggregate.</li>
 *   <li>The data script: where the report's rows come from: the query or code that answers each of its
 *       components.</li>
 * </ul>
 *
 * <h2>The conventions</h2>
 *
 * <ol>
 *   <li><b>One shape.</b> {@code <dsl> { keyword value }}; a thing with a name of its own is
 *       {@code keyword('id') { ... }} (a component {@code chart('salesByRegion')}, a parameter
 *       {@code parameter('startDate')}, a cube's {@code dimension('country')}); a list is {@code keyword 'a', 'b'};
 *       a nested block only where the thing has parts ({@code columns { column { ... } }}). No named-argument maps
 *       in parentheses and no second form of the same keyword, no {@code new}, no {@code return}, no semicolons, no
 *       imports.</li>
 *   <li><b>camelCase words that mean what they say</b> for that DSL's purpose. A word used elsewhere stays when it
 *       is simply the clear one ({@code rows}, {@code cols}, {@code sql}, {@code measure}, {@code dimension});
 *       nothing changes only to be different; a Groovy word is never dodged with a trailing underscore. Comments
 *       explain a DSL in its own words and name no other product; a library a DSL really feeds may be named.</li>
 *   <li><b>One keyword per shared concept</b>, the same in every DSL and in the JSON options: {@code field} (the
 *       column a thing reads; a second column with a role of its own is {@code <role>Field}, as {@code labelField}),
 *       {@code label} (the name a person sees), {@code description}, {@code type}, {@code control} (the input a
 *       person uses), {@code defaultValue}, {@code required}, {@code min}, {@code max}, {@code format},
 *       {@code currency}, {@code decimals}, {@code compact}, {@code height}, {@code values}, {@code aggregation},
 *       {@code table}.</li>
 *   <li><b>Values as words</b>: {@code type 'date'}, {@code aggregation 'sum'}, dates as {@code '2024-01-01'};
 *       never a Java class, a constructor or a library's display name.</li>
 *   <li><b>A library keeps its own words, in one place.</b> A widget that feeds a library says what it shows in
 *       DataPallas's words and passes the library's tuning in its {@code options { }} block, in the library's
 *       names; a Tabulator column's own settings stay in the column, as Tabulator names them.</li>
 *   <li><b>A data script gets what it needs ready</b>: {@code params} (the report's parameters, typed),
 *       {@code component('id') { ... }} (answers one component, run when that component is asked for or when none
 *       is; {@code ctx.reportData = rows} hands over the rows, in a block that component's), {@code query(sql)} (the rows of an SQL text whose {@code :name} placeholders take {@code params}, a
 *       list as one {@code ?} per item, and whose line naming an empty parameter is left out); the common imports
 *       implicit. {@code ctx} keeps its names.</li>
 *   <li><b>Generated code follows the same rules</b>: the canvas writes the DSL files, the JSON options and most
 *       data scripts, and what it writes reads like a person wrote it.</li>
 * </ol>
 *
 * <h2>The architecture principles</h2>
 *
 * <ol>
 *   <li><b>Single canonical syntax: Groovy-idiomatic block form</b>, as the conventions above write it:
 *       command-chain scalars ({@code key 'value'}, no parens), single-quoted strings, builder blocks for
 *       list-of-maps ({@code datasets { dataset { ... } }}), nested map blocks ({@code data { ... }},
 *       {@code options { ... }}), command-chain varargs for list-of-strings ({@code rows 'a', 'b'}).
 *       No parallel/drifted alternative form is allowed.</li>
 *
 *   <li><b>DRY.</b> {@link BlockFormEmitter} is THE emitter for every DSL
 *       surface (chart, tabulator, pivot, slicer, cube, reportparameters).
 *       Per-widget rules live in {@link BlockFormRules}. Bidirectional
 *       UI↔DSL flows through ONE controller endpoint, {@link DslController}.
 *       Do not create parallel emitter classes; do not hand-roll
 *       {@code sb.append} DSL generation. Extend the rule taxonomy here when a
 *       genuinely new pattern is needed.</li>
 *
 *   <li><b>The settings of a widget ARE the Map its DSL reads to.</b> A chart, a table, a pivot and a slicer of
 *       the Canvas save them as {@code displayConfig.dslConfig}; the panel, the code view and the widget read and
 *       write that one Map, and nothing translates between them. {@link BlockFormEmitter} writes it as text, the
 *       {@code *OptionsScript} reads the text back to the same Map, for these four and for the parameters. A
 *       round trip that loses something must fail loud (test), never be papered over with a "backward-compat
 *       fallback".
 * <pre>
 *   displayConfig.dslConfig (Map) ─BlockFormEmitter─► DSL text ─*OptionsScript─► the same Map
 * </pre>
 *   </li>
 *
 *   <li><b>One Map, one component, one picture.</b> The Canvas hands that Map to the very web component the
 *       published page has ({@code <rb-chart>}, {@code <rb-tabulator>}, {@code <rb-pivot-table>},
 *       {@code <rb-slicer>}), and what nobody set is worked out in the component, for both. So a mistake is seen
 *       at the click that makes it, never only after publishing.</li>
 *
 *   <li><b>A mistake is told loudly, where it is made, in words a report author knows.</b> {@link DslCheck} reads
 *       the text without running it and names each mistake with its line, its word and what can stand there: a word
 *       that does not exist, a value it does not take, an axis that ends before it starts, a column the data does
 *       not have, a brace that is never closed. {@code POST /api/dsl/{type}/parse} answers them as
 *       {@code problems}, the code view of the Canvas says them beside the text and keeps the last good widget,
 *       and publishing is refused with the same words ({@code CanvasExportService}).
 *       <ul>
 *         <li>What a keyword takes is said once: by the type of its setter, and by {@link Takes} where the type
 *             does not say it (a list of words, a column).</li>
 *         <li>A library's own words are not written by hand: {@code dsl/widget-words.txt} is written from the
 *             libraries by {@code frend/rb-webcomponents/src/shared/widget-words.test.ts} (WRITE=1) and checked by
 *             the same test.</li>
 *         <li>Nothing is said of code that is right: what only a run can tell is left alone.</li>
 *         <li>A number below zero is written in brackets, {@code min(-10)}: Groovy reads {@code min -10} as
 *             "min minus 10".</li>
 *       </ul>
 *   </li>
 * </ol>
 *
 * <h2>Concrete GOOD vs BAD per DSL</h2>
 *
 * <h3>Chart</h3>
 * <pre>
 * ✅ GOOD — the columns in DataPallas's words, Chart.js's tuning in options:
 *     chart('equityCurve') {
 *       type 'line'
 *       data {
 *         labelField 'ts'
 *         seriesField 'strategy_run_id'
 *         datasets {
 *           dataset { field 'equity_avg'; label 'Equity' }
 *         }
 *       }
 *       goal 100000                     // ← what a chart of rows needs and Chart.js has no word for:
 *       format 'currency'               //   the order, the top ones, the stack, the goal, the format
 *       options { plugins { title { display true; text 'Equity Curve' } } }
 *     }
 *
 * ❌ BAD — flat top-level + parens-wrapped + list-of-maps literal:
 *     chart {
 *       type('line')
 *       labelField('ts')               // ← belongs inside data { }
 *       datasets([[field: 'equity_avg', label: 'Equity']])  // ← list-of-maps literal
 *     }
 * </pre>
 *
 * <h3>Tabulator</h3>
 * <pre>
 * ✅ GOOD — builder-block columns, the shared words, Tabulator's table settings in options:
 *     tabulator('topCustomers') {
 *       height 400
 *       columns {
 *         column { field 'name';  label 'Name';  width 200 }
 *         column { field 'score'; label 'Score'; sorter 'number' }
 *       }
 *       options { layout 'fitColumns'; pagination true }
 *     }
 *
 * ❌ BAD — list-of-maps literal for columns, a second word for the name a person sees:
 *     tabulator {
 *       columns([[title: 'Name', field: 'name']])
 *     }
 *
 * Note: a column's own settings beyond field and label are Tabulator's column
 * options (about 80), passed on as Tabulator names them — intentional openness, NOT drift.
 * </pre>
 *
 * <h3>Pivot</h3>
 * <pre>
 * ✅ GOOD — command-chain varargs for field lists, values as words:
 *     pivotTable('salesByRegion') {
 *       rows 'region', 'country'
 *       cols 'productLine'
 *       values 'revenue'
 *       aggregation 'sum'
 *       type 'table'
 *     }
 *
 * ❌ BAD — list literals and a library's display names as values:
 *     pivotTable {
 *       rows(['region', 'country'])
 *       aggregatorName 'Sum'
 *       rendererName 'Table Heatmap'
 *     }
 * </pre>
 *
 * <h3>Slicer</h3>
 * <pre>
 * ✅ GOOD — flat block, single-quoted scalars (9-property fixed surface):
 *     slicer('countryFilter') {
 *       field 'ShipCountry'
 *       label 'Country'
 *       sort 'asc'
 *       maxValues 500
 *       showSearch true
 *       control 'multiselect'
 *       defaultValue 'Germany', 'France'
 *     }
 *
 * ❌ BAD — parens form:
 *     slicer('countryFilter') {
 *       field('ShipCountry')
 *       label('Country')
 *     }
 *
 * </pre>
 *
 * <h3>Parameters (reportParameters)</h3>
 * <pre>
 * ✅ GOOD — one block per parameter, one keyword per setting, types as words:
 *     reportParameters {
 *       parameter('startDate') {
 *         type 'date'
 *         label 'Start date'
 *         defaultValue '2024-01-01'
 *         required true
 *         min '2020-01-01'
 *         control 'date'
 *         format 'yyyy-MM-dd'
 *       }
 *       parameter('region') {
 *         type 'string'
 *         label 'Region'
 *         control 'select'
 *         choices {
 *           choice 'EU', 'Europe'
 *           choice 'NA', 'North America'
 *           choice 'APAC'
 *         }
 *       }
 *     }
 *
 * ❌ BAD — named-argument maps, a Java class as the type, an import:
 *     import java.time.LocalDate
 *     reportParameters {
 *       parameter(id: 'startDate', type: LocalDate, defaultValue: LocalDate.of(2024, 1, 1)) {
 *         constraints(required: true)
 *         ui(control: 'date')
 *       }
 *     }
 * </pre>
 *
 * <h3>Data script</h3>
 * <pre>
 * ✅ GOOD — the parameters ready, one block per component, one SQL helper:
 *     component('salesByCountry') {
 *       ctx.reportData = query('''
 *         SELECT country, SUM(amount) AS revenue FROM orders
 *         WHERE order_date &gt;= :startDate
 *           AND country IN (:countries)
 *         GROUP BY country
 *       ''')
 *     }
 *
 * ❌ BAD — imports, the parameters read and parsed by hand, the component guard, a StringBuilder:
 *     import java.time.LocalDate
 *     def componentId = ctx.variables?.get('componentId')
 *     def userVars = ctx.variables.getUserVariables(ctx.token ?: '')
 *     if (!componentId || componentId == 'salesByCountry') {
 *       def sql = new StringBuilder()
 *       ...
 *     }
 * </pre>
 *
 * <h2>Anti-patterns to refuse in code review</h2>
 *
 * <ul>
 *   <li><b>Parallel emitter</b> — a new class duplicating {@link BlockFormEmitter}
 *       logic for one widget type. Extend the rule taxonomy on
 *       {@link BlockFormEmitter} instead.</li>
 *   <li><b>Parallel parser surfaces</b> — a single {@code *OptionsScript} that
 *       supports both unnamed ({@code widget { … }}) and named
 *       ({@code widget('id') { … }}) forms MUST dispatch both closures to the
 *       SAME delegate class. Do not duplicate the field set + setters +
 *       {@code methodMissing} on the script body to mirror the named delegate's
 *       state — there must be exactly one parse-state owner per widget DSL.
 *       (Chart precedent: {@code ChartOptionsScript.chart(Closure)} routes the
 *       unnamed form through {@code NamedChartDelegate}, identical to the
 *       named form.)</li>
 *   <li><b>Two forms of one keyword</b> — a {@code Map} overload next to the block form, or a list literal next to
 *       varargs. One form, the block form.</li>
 *   <li><b>Hand-rolled {@code sb.append}</b> generating DSL strings in the
 *       publisher or controller. Build a Map → call {@link BlockFormEmitter}.</li>
 *   <li><b>"Backward-compat fallback"</b> in the round-trip mappers (e.g.
 *       {@code opts.data ?? opts}) or in a parser (an old keyword accepted next
 *       to the new one). If the canonical shape isn't there, fail loud — don't
 *       paper over drift.</li>
 *   <li><b>Adding top-level setters</b> in a parser to receive flat keys that
 *       belong inside a nested block (e.g. chart's {@code labelField} at top
 *       level).</li>
 *   <li><b>Different indentation / quoting between code paths.</b> All emitted
 *       DSL uses 2-space indent and single-quoted strings, period.</li>
 *   <li><b>A picture worked out in the Canvas</b> - columns, options or defaults a React widget adds to what its
 *       component is given. The published page has only the Map and the component. (See Principle 4.)</li>
 *   <li><b>A mistake that is swallowed</b> - an unknown word ignored, a wrong value replaced by a default, a
 *       message without its line. (See Principle 5.)</li>
 * </ul>
 *
 * @see BlockFormEmitter
 * @see BlockFormRules
 * @see DslController
 * @see DslCheck
 */
public final class DSLPrinciplesReadme {
    private DSLPrinciplesReadme() {}

    /**
     * No-op "compile-pin" function. Important DSL files call this from a
     * {@code static {}} initializer block, creating a compile-time dependency
     * on this readme. Two effects:
     * <ol>
     *   <li>This file cannot be silently deleted — removing it breaks every
     *       caller's compile, forcing the deletion to be intentional.</li>
     *   <li>"Find usages" on this method shows every file that has agreed to
     *       follow the principles — and lands the reader on this Javadoc and
     *       the inline-comment principles inside the body.</li>
     * </ol>
     *
     * <p>The conventions and principles are repeated as comments INSIDE this
     * function body (below) so a developer who navigates to the function — by
     * Ctrl-click / Go-to-definition / Find Usages — sees them immediately in
     * source view; the GOOD vs BAD examples per DSL are in the class Javadoc.
     */
    public static void iAmImportantReadme() {
        // ─────────────────────────────────────────────────────────────────────
        // DATAPALLAS DSL — CONVENTIONS (read before changing DSL code)
        // ─────────────────────────────────────────────────────────────────────
        //
        // 1. ONE SHAPE. <dsl> { keyword value }; a thing with a name of its own
        //    is keyword('id') { ... }; a list is keyword 'a', 'b'; a nested block
        //    only where the thing has parts. No named-argument maps, no second
        //    form of a keyword, no new, no return, no semicolons, no imports.
        //
        // 2. camelCase WORDS THAT MEAN WHAT THEY SAY for the DSL's purpose. A
        //    clear word used elsewhere stays; nothing changes only to be
        //    different; never a trailing underscore around a Groovy word.
        //
        // 3. ONE KEYWORD PER SHARED CONCEPT, in every DSL and the JSON options:
        //    field (<role>Field for a second column), label, description, type,
        //    control, defaultValue, required, min, max, format, currency, decimals,
        //    compact, height, values, aggregation, table
        //    (contracts/common/glossary.json, dslKeywords).
        //
        // 4. VALUES AS WORDS: type 'date', aggregation 'sum', '2024-01-01';
        //    never a Java class, a constructor or a library's display name.
        //
        // 5. A LIBRARY KEEPS ITS OWN WORDS, IN ONE PLACE: its tuning goes in the
        //    widget's options { } block; a Tabulator column's own settings stay
        //    in the column.
        //
        // 6. A DATA SCRIPT GETS WHAT IT NEEDS READY: params (typed),
        //    component('id') { ... }, query(sql) with :name placeholders,
        //    ctx.reportData = rows; the common imports implicit; ctx keeps its
        //    names.
        //
        // 7. GENERATED CODE FOLLOWS THE SAME RULES.
        //
        // ─────────────────────────────────────────────────────────────────────
        // ARCHITECTURE PRINCIPLES
        // ─────────────────────────────────────────────────────────────────────
        //
        // 1. SINGLE CANONICAL SYNTAX: Groovy-idiomatic block form.
        //    Command-chain scalars (key 'value'), single-quoted strings,
        //    builder blocks for list-of-maps (datasets { dataset { ... } }),
        //    nested map blocks (data { ... }, options { ... }),
        //    command-chain varargs for list-of-strings (rows 'a', 'b').
        //    NO parallel/drifted alternative form is allowed.
        //
        // 2. DRY. BlockFormEmitter is THE emitter for every DSL surface
        //    (chart, tabulator, pivot, slicer, cube, reportparameters).
        //    Per-widget rules live in BlockFormRules. Bidirectional UI↔DSL
        //    flows through ONE controller, DslController. Do not create
        //    parallel emitter classes; do not hand-roll sb.append DSL.
        //    Extend the rule taxonomy on BlockFormEmitter when a genuinely
        //    new pattern is needed.
        //
        // 3. THE SETTINGS OF A WIDGET ARE THE MAP ITS DSL READS TO, saved as
        //    displayConfig.dslConfig (chart, table, pivot, slicer). The panel, the
        //    code view and the widget share that one Map; nothing translates
        //    between them.
        //
        //        dslConfig (Map) ─ BlockFormEmitter ► DSL text ─ *OptionsScript ► the same Map
        //
        //    A round trip that loses something must fail loud (test), never be
        //    papered over with a "backward-compat fallback".
        //
        // 4. ONE MAP, ONE COMPONENT, ONE PICTURE. The Canvas hands that Map to the
        //    very web component the published page has; what nobody set is worked
        //    out in the component, for both.
        //
        // 5. A MISTAKE IS TOLD LOUDLY, WHERE IT IS MADE, in words a report author
        //    knows: its line, its word and what can stand there (DslCheck), beside
        //    the text in the code view, and with the same words when publishing.
        //    What a keyword takes is said once (its setter, @Takes); a library's
        //    words are written from the library (dsl/widget-words.txt). Nothing is
        //    said of code that is right. A number below zero stands in brackets:
        //    min(-10).
        //
        // ─────────────────────────────────────────────────────────────────────
        // ANTI-PATTERNS TO REFUSE IN CODE REVIEW
        // ─────────────────────────────────────────────────────────────────────
        //
        //   • Parallel emitter — a new class duplicating BlockFormEmitter
        //     logic for one widget type. Extend the rule taxonomy instead.
        //
        //   • Parallel parser surfaces — a single *OptionsScript that supports
        //     both unnamed (widget { ... }) and named (widget('id') { ... })
        //     forms MUST dispatch BOTH closures to the same delegate class.
        //     Chart precedent: ChartOptionsScript.chart(Closure) routes the
        //     unnamed form through NamedChartDelegate, identical to the named form.
        //
        //   • Two forms of one keyword (a Map overload next to the block form,
        //     a list literal next to varargs). One form, the block form.
        //
        //   • Hand-rolled sb.append generating DSL strings in publisher or
        //     controller. Build a Map → call BlockFormEmitter.
        //
        //   • "Backward-compat fallback" in round-trip mappers (e.g.
        //     opts.data ?? opts) or an old keyword accepted next to the new one.
        //     If the canonical shape isn't there, fail loud.
        //
        //   • Adding top-level setters in a parser to receive flat keys that
        //     belong inside a nested block (e.g. chart's labelField).
        //
        //   • Different indentation / quoting between code paths. All emitted
        //     DSL: 2-space indent, single-quoted strings. Period.
        //
        //   • A picture worked out in the Canvas: columns, options or defaults a
        //     React widget adds to what its component is given.
        //
        //   • A mistake that is swallowed: an unknown word ignored, a wrong value
        //     replaced by a default, a message without its line.
        //
        // ─────────────────────────────────────────────────────────────────────
        // intentionally no executable code below — this method is a compile pin
    }
}
