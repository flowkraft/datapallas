package com.flowkraft.reporting.dsl.common;

import java.util.Map;

import com.flowkraft.reporting.dsl.common.BlockFormEmitter.BuilderBlock;
import com.flowkraft.reporting.dsl.common.BlockFormEmitter.NamedItemBlock;
import com.flowkraft.reporting.dsl.common.BlockFormEmitter.PluralRule;

/**
 * <h2>BlockFormRules — single source of truth for per-widget plural-key rules.</h2>
 *
 * <p>See {@link DSLPrinciplesReadme#iAmImportantReadme()} for full DSL
 * architecture principles + GOOD/BAD examples. Static init below compile-pins
 * this class to that readme.
 *
 * <p>Per-widget plural-key rules for {@link BlockFormEmitter}.
 *
 * <p>Each rule maps a plural list-of-maps key to its emission strategy:
 * <ul>
 *   <li>{@link BuilderBlock} — {@code key { item { k 'v' } item { k 'v' } }}
 *       (chart's datasets, tabulator's columns)</li>
 *   <li>{@link NamedItemBlock} — {@code item('id') { k 'v' ... }} per entry
 *       (reportparameters' parameter list)</li>
 * </ul>
 *
 * <p>Adding a new widget type or a new plural-keyed field is a one-line addition.
 * Widget types with no list-of-maps fields use {@link #EMPTY}.
 */
public final class BlockFormRules {

    static { DSLPrinciplesReadme.iAmImportantReadme(); }

    private BlockFormRules() {}

    /** Default — no plural rules (flat scalars / nested maps / list-of-strings only). */
    public static final Map<String, PluralRule> EMPTY = Map.of();

    /** Chart: {@code datasets} renders as {@code datasets { dataset { ... } }}.
     *  {@code inlineMaps=true}: {@code DatasetDelegate} uses only {@code methodMissing}, so every
     *  Map or List-valued dataset property (backgroundColor array, etc.) must be
     *  emitted as an inline literal, not a closure block or varargs. */
    public static final Map<String, PluralRule> CHART = Map.of(
        "datasets", new BuilderBlock("dataset", true)
    );

    /** Tabulator: {@code columns} renders as {@code columns { column { ... } }}.
     *  {@code inlineMaps=true}: ColumnDelegate uses only methodMissing, so every
     *  Map-valued column property (formatterParams, editorParams, etc.) must be
     *  emitted as an inline literal, not a closure block. */
    public static final Map<String, PluralRule> TABULATOR = Map.of(
        "columns", new BuilderBlock("column", true)
    );

    /** Pivot: rows/cols/vals are lists of strings — no plural rules needed. */
    public static final Map<String, PluralRule> PIVOT = EMPTY;

    /** Slicer: flat scalars only — no plural rules needed. */
    public static final Map<String, PluralRule> SLICER = EMPTY;

    /** Cube: same default — extensible via parser methodMissing. */
    public static final Map<String, PluralRule> CUBE = EMPTY;

    /**
     * Report parameters: input shape is {@code { parameters: [...] }}. Each list entry becomes a
     * {@code parameter('id') { type 'date'; label 'From'; ... }} block directly inside
     * {@code reportParameters { ... }}; fixed choices are written as {@code choices { choice 5, '5' }}.
     */
    public static final Map<String, PluralRule> REPORTPARAMETERS = Map.of(
        "parameters", new NamedItemBlock("parameter", "id", "choice")
    );

    /** Resolve rules for a DSL type discriminator (matches {@code DslController}). */
    public static Map<String, PluralRule> forType(String type) {
        return switch (type) {
            case "chart"            -> CHART;
            case "tabulator"        -> TABULATOR;
            case "pivot"            -> PIVOT;
            case "slicer"           -> SLICER;
            case "cube"             -> CUBE;
            case "reportparameters" -> REPORTPARAMETERS;
            default                 -> EMPTY;
        };
    }
}
