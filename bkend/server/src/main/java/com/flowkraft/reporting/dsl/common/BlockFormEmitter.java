package com.flowkraft.reporting.dsl.common;

import java.beans.Introspector;
import java.lang.reflect.Method;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.codehaus.groovy.runtime.DefaultGroovyMethods;

import groovy.lang.Closure;

/**
 * <h2>BlockFormEmitter — the single canonical DSL emitter.</h2>
 *
 * <p>See {@link DSLPrinciplesReadme#iAmImportantReadme()} for full DSL
 * architecture principles + concrete GOOD/BAD examples per widget type.
 * Static init below compile-pins this class to that readme.
 *
 * <p>Emits an options Map back into Groovy DSL text in <b>block form</b> style
 * — idiomatic Groovy / Gradle-flavoured output. Used by every DSL surface:
 * chart, tabulator, pivot, slicer, cube, reportparameters.
 *
 * <p>Output conventions (in priority order):
 * <ul>
 *   <li><b>Scalars</b>: {@code key 'value'} — command-chain syntax (no parens),
 *       matches Gradle / MarkupBuilder idiom. Groovy treats {@code key 'v'} and
 *       {@code key('v')} identically at parse time.</li>
 *   <li><b>List of primitives</b>: {@code key 'a', 'b', 'c'} — varargs form,
 *       command-chain. Empty lists are skipped.</li>
 *   <li><b>List of maps with a registered builder rule</b>:
 *       {@code key { item { k 'v' }; item { k 'v' } }} — nested builder block.
 *       The singular item name comes from the rule (e.g. {@code datasets → dataset}).</li>
 *   <li><b>List of maps WITHOUT a rule</b>: falls back to {@code key([[a:b], ...])}
 *       literal — preserves backward compat for ad-hoc list shapes.</li>
 *   <li><b>Nested map</b>: {@code key { ... }} block; {@code key(['Total amount': 'Revenue'])} where a name in it cannot
 *       start a line of a block.</li>
 * </ul>
 *
 * <p>Round-trip contract: the emitted text re-parses to a Map equivalent to the
 * input (modulo comments and original formatting, which the parsers don't expose).
 *
 * <p>Builder rules are static per widget type (see {@link BlockFormRules}).
 * Adding a new widget type or a new builder-block field is a one-line declaration.
 */
public final class BlockFormEmitter {

    static { DSLPrinciplesReadme.iAmImportantReadme(); }

    private BlockFormEmitter() {}

    /** The words of the Groovy language: none can name a method without quotes. */
    private static final Set<String> KEYWORDS = Set.of(
        "abstract", "as", "assert", "boolean", "break", "byte", "case", "catch", "char", "class", "const", "continue", "def",
        "default", "do", "double", "else", "enum", "extends", "false", "final", "finally", "float", "for", "goto", "if",
        "implements", "import", "in", "instanceof", "int", "interface", "long", "native", "new", "null", "package", "private",
        "protected", "public", "return", "short", "static", "strictfp", "super", "switch", "synchronized", "this", "throw",
        "throws", "trait", "transient", "true", "try", "var", "void", "volatile", "while");

    /** What a closure answers to itself ({@code owner}, {@code print}, {@code find}, ...): in a block it never gets to the DSL. */
    private static final Set<String> CLOSURE_NAMES = Stream.concat(
            Stream.of(Closure.class.getMethods()),
            Stream.of(DefaultGroovyMethods.class.getMethods()).filter(m -> m.getParameterCount() > 0 && m.getParameterTypes()[0] == Object.class))
        .map(Method::getName)
        .flatMap(name -> name.matches("get[A-Z].*") ? Stream.of(name, Introspector.decapitalize(name.substring(3))) : Stream.of(name))
        .collect(Collectors.toUnmodifiableSet());

    /** Sealed taxonomy of plural-key emission rules. Each variant tells the
     *  emitter how to render a list-of-maps under a given key. */
    public sealed interface PluralRule
        permits BuilderBlock, NamedItemBlock {}

    /** List-of-maps → builder block. Emits as
     *  {@code key { item { k 'v' } item { k 'v' } }}. Use for chart's {@code datasets}
     *  and tabulator's {@code columns}.
     *
     *  <p>{@code inlineMaps}: when true, any Map-valued entry inside an item of this block
     *  is emitted as an inline literal {@code key([k: v])} rather than a closure block
     *  {@code key { k 'v' }}. Set this on builder blocks whose item parser uses only
     *  {@code methodMissing} (no explicit closure-accepting methods) — e.g. tabulator's
     *  {@code column} block, where every property including Map-valued ones like
     *  {@code formatterParams} goes through {@code ColumnDelegate.methodMissing}. */
    public record BuilderBlock(String singularName, boolean inlineMaps) implements PluralRule {
        public BuilderBlock(String singularName) { this(singularName, false); }
    }

    /** List-of-maps → one named block per item, written as direct children of the parent block:
     *  {@code item('id') { k 'v'; k 'v' }}. Use for {@code reportParameters}' {@code parameter('id') { }}.
     *  Inside an item: the {@code idKey} entry is the block's name, not a line; a {@code {name: x}} map
     *  is a reference to another item, written as the bare {@code x}; a list of {@code {value, label}}
     *  maps is written as {@code key { choiceName value, 'label' }} ({@code choiceName value} alone when
     *  the label is the value's own text); null, blank and empty values are left out. */
    public record NamedItemBlock(String singularName, String idKey, String choiceName) implements PluralRule {}

    /** Emit a top-level DSL block: {@code rootKeyword { ... }}. */
    public static String emit(String rootKeyword, Map<String, Object> options,
                              Map<String, PluralRule> rules) {
        StringBuilder sb = new StringBuilder();
        sb.append(rootKeyword).append(" {\n");
        emitBlock(sb, options, 1, rules, false, false);
        sb.append("}\n");
        return sb.toString();
    }

    /** Emit a top-level DSL block with an id: {@code rootKeyword('id') { ... }}. */
    public static String emitNamed(String rootKeyword, String id, Map<String, Object> options,
                                   Map<String, PluralRule> rules) {
        StringBuilder sb = new StringBuilder();
        sb.append(rootKeyword).append("('").append(escapeSingle(id)).append("') {\n");
        emitBlock(sb, options, 1, rules, false, false);
        sb.append("}\n");
        return sb.toString();
    }

    /**
     * @param inlineMaps  when true, Map-valued entries emit as inline literals (not closure blocks)
     * @param inlineLists when true, List-valued entries emit as inline literals — skips both
     *                    varargs (which loses elements past args[0]) and BuilderBlock rules
     *                    (which produce a Closure). Set both from {@link BuilderBlock#inlineMaps()}
     *                    so items inside a pure-methodMissing block always round-trip correctly.
     */
    private static void emitBlock(StringBuilder sb, Map<String, Object> block, int indent,
                                  Map<String, PluralRule> rules,
                                  boolean inlineMaps, boolean inlineLists) {
        for (Map.Entry<String, Object> e : block.entrySet()) {
            emitEntry(sb, e.getKey(), e.getValue(), indent, rules, inlineMaps, inlineLists);
        }
    }

    @SuppressWarnings("unchecked")
    private static void emitEntry(StringBuilder sb, String key, Object value, int indent,
                                  Map<String, PluralRule> rules,
                                  boolean inlineMaps, boolean inlineLists) {
        if (value == null) return;
        String pad = pad(indent);

        // Nested map: if we're inside a block whose parser uses only methodMissing
        // (inlineMaps=true), emit as inline literal so it re-parses as a Map, not a Closure.
        // Otherwise emit as a closure block for explicit DSL sub-scopes.
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> m = (Map<String, Object>) map;
            if (m.isEmpty()) return; // Skip empty blocks.
            if (inlineMaps || !m.keySet().stream().allMatch(BlockFormEmitter::canStartALine)) {
                sb.append(pad).append(key).append("(").append(emitMapInline(m)).append(")\n");
                return;
            }
            sb.append(pad).append(key).append(" {\n");
            emitBlock(sb, m, indent + 1, rules, false, false);
            sb.append(pad).append("}\n");
            return;
        }

        if (value instanceof List<?> list) {
            if (list.isEmpty()) return; // Skip empty lists.

            // Registered plural rules take priority over inlineLists — the BuilderBlock rule defines
            // the exact DSL form for that key (e.g. columns → column { ... }).
            PluralRule rule = rules == null ? null : rules.get(key);
            if (rule != null && list.stream().allMatch(it -> it instanceof Map<?, ?>)) {
                if (rule instanceof BuilderBlock bb) {
                    emitBuilderBlock(sb, key, list, indent, bb, rules);
                    return;
                }
                if (rule instanceof NamedItemBlock nib) {
                    emitNamedItemBlocks(sb, list, indent, nib);
                    return;
                }
            }

            // When inlineLists=true: we're inside a pure-methodMissing block (e.g. column {}).
            // ALL remaining list values must be inline literals because:
            //   varargs (key 'a', 'b') → methodMissing stores only args[0]='a' (loses the rest)
            //   builder-block (key { item { ... } }) → methodMissing stores a Closure, not a List
            // Only key([...]) stores the full List as args[0]. ✅
            if (inlineLists) {
                sb.append(pad).append(key).append("(").append(emitListLiteral(list, indent)).append(")\n");
                return;
            }

            // List of primitives → command-chain varargs: key 'a', 'b', 'c'
            if (list.stream().allMatch(BlockFormEmitter::isPrimitive)) {
                StringBuilder args = new StringBuilder();
                for (int i = 0; i < list.size(); i++) {
                    if (i > 0) args.append(", ");
                    args.append(emitScalar(list.get(i)));
                }
                boolean startsBelowZero = list.get(0) instanceof Number && args.charAt(0) == '-';
                sb.append(pad).append(key).append(startsBelowZero ? "(" + args + ")" : " " + args).append("\n");
                return;
            }

            // List of maps without a rule, or mixed list — fall back to literal.
            sb.append(pad).append(key).append("(").append(emitListLiteral(list, indent)).append(")\n");
            return;
        }

        // Scalar → command-chain (no parens) for Groovy-idiomatic flow.
        sb.append(pad).append(key).append(emitAfterWord(value)).append("\n");
    }

    /** A value after its word: {@code topN 10}, and in brackets a number below zero, as {@code min -10} is {@code min} less 10. */
    private static String emitAfterWord(Object value) {
        String scalar = emitScalar(value);
        return value instanceof Number && scalar.startsWith("-") ? "(" + scalar + ")" : " " + scalar;
    }

    /** Whether a line of a block can start with it. A block keyed by the columns of the data has names of any kind. */
    private static boolean canStartALine(String key) {
        return key.matches("[a-zA-Z_][a-zA-Z0-9_]*") && !KEYWORDS.contains(key) && !CLOSURE_NAMES.contains(key);
    }

    private static void emitBuilderBlock(StringBuilder sb, String key, List<?> list, int indent,
                                          BuilderBlock rule, Map<String, PluralRule> rules) {
        String pad = pad(indent);
        String innerPad = pad(indent + 1);
        sb.append(pad).append(key).append(" {\n");
        for (Object item : list) {
            Map<String, Object> entry = (Map<String, Object>) item;
            sb.append(innerPad).append(rule.singularName()).append(" {\n");
            // inlineMaps=true means item parser uses ONLY methodMissing — it has no explicit
            // closure-accepting methods. Therefore NO plural rule applies inside items (applying
            // a BuilderBlock rule inside would produce Closures that methodMissing stores as-is).
            // Pass null for rules so nested lists (e.g. column groups' inner columns=[...]) fall
            // through to the inlineLists=true literal branch, not the BuilderBlock branch.
            // Real-world: Tabulator column groups have nested columns=[{...},{...}] inside a
            // column { } — with rules != null, the "columns" BuilderBlock rule fires and
            // ColumnDelegate.methodMissing stores a Closure, breaking the round-trip.
            Map<String, PluralRule> innerRules = rule.inlineMaps() ? null : rules;
            emitBlock(sb, entry, indent + 2, innerRules, rule.inlineMaps(), rule.inlineMaps());
            sb.append(innerPad).append("}\n");
        }
        sb.append(pad).append("}\n");
    }

    /** Emit each item of a list-of-maps as {@code item('id') { ... }} at the current indent. */
    private static void emitNamedItemBlocks(StringBuilder sb, List<?> list, int indent, NamedItemBlock rule) {
        String itemPad = pad(indent);
        for (Object item : list) {
            Map<?, ?> entry = (Map<?, ?>) item;
            sb.append(itemPad).append(rule.singularName()).append("(")
              .append(emitScalar(String.valueOf(entry.get(rule.idKey())))).append(") {\n");
            for (Map.Entry<?, ?> e : entry.entrySet()) {
                String key = String.valueOf(e.getKey());
                if (!rule.idKey().equals(key)) {
                    emitItemLine(sb, key, e.getValue(), indent + 1, rule);
                }
            }
            sb.append(itemPad).append("}\n");
        }
    }

    /** One line of a named item: a reference, a choices block, a list literal or a scalar. */
    private static void emitItemLine(StringBuilder sb, String key, Object value, int indent, NamedItemBlock rule) {
        if (value == null || (value instanceof String s && s.isBlank())) return;
        String pad = pad(indent);
        String reference = referenceName(value);
        if (reference != null) {
            sb.append(pad).append(key).append(" ").append(reference).append("\n");
            return;
        }
        if (value instanceof List<?> list) {
            if (list.isEmpty()) return;
            if (list.stream().allMatch(it -> it instanceof Map<?, ?> m && m.containsKey("value"))) {
                sb.append(pad).append(key).append(" {\n");
                for (Object it : list) {
                    Map<?, ?> choice = (Map<?, ?>) it;
                    Object v = choice.get("value");
                    Object label = choice.get("label");
                    boolean hasLabel = label != null && !String.valueOf(label).equals(String.valueOf(v));
                    String all = emitScalar(v) + (hasLabel ? ", " + emitScalar(label) : "");
                    sb.append(pad(indent + 1)).append(rule.choiceName())
                      .append(v instanceof Number && all.startsWith("-") ? "(" + all + ")" : " " + all).append("\n");
                }
                sb.append(pad).append("}\n");
                return;
            }
            // In command-chain form a list literal would read as an index, so it goes in parentheses.
            sb.append(pad).append(key).append("(").append(emitNamedArgValue(list)).append(")\n");
            return;
        }
        sb.append(pad).append(key).append(emitAfterWord(value)).append("\n");
    }

    /** The {@code x} of a {@code {name: x}} map (a reference to another item), else null. */
    private static String referenceName(Object value) {
        if (value instanceof Map<?, ?> map && map.size() == 1
                && map.get("name") instanceof String name && name.matches("[a-zA-Z_][a-zA-Z0-9_]*")) {
            return name;
        }
        return null;
    }

    /** Emit a value in named-arg position: scalars quoted, lists as {@code [a, b]},
     *  maps as {@code [k: v]} literal. Different from block-position emission. */
    @SuppressWarnings("unchecked")
    private static String emitNamedArgValue(Object v) {
        if (v instanceof List<?> list) {
            StringBuilder sb = new StringBuilder("[");
            for (int i = 0; i < list.size(); i++) {
                if (i > 0) sb.append(", ");
                Object item = list.get(i);
                if (item instanceof Map<?, ?> nested) sb.append(emitMapInline((Map<String, Object>) nested));
                else if (item instanceof List<?> inner) sb.append(emitNamedArgValue(inner));
                else sb.append(emitScalar(item));
            }
            sb.append("]");
            return sb.toString();
        }
        if (v instanceof Map<?, ?> map) {
            return emitMapInline((Map<String, Object>) map);
        }
        return emitScalar(v);
    }

    private static String emitMapInline(Map<String, Object> map) {
        if (map.isEmpty()) return "[:]";
        StringBuilder sb = new StringBuilder("[");
        int i = 0;
        for (Map.Entry<String, Object> e : map.entrySet()) {
            if (i++ > 0) sb.append(", ");
            sb.append(quoteKey(e.getKey())).append(": ").append(emitNamedArgValue(e.getValue()));
        }
        sb.append("]");
        return sb.toString();
    }

    @SuppressWarnings("unchecked")
    private static String emitListLiteral(List<?> list, int indent) {
        if (list.isEmpty()) return "[]";
        String pad = pad(indent);
        String innerPad = pad(indent + 1);
        StringBuilder sb = new StringBuilder("[\n");
        for (int i = 0; i < list.size(); i++) {
            Object item = list.get(i);
            sb.append(innerPad);
            if (item instanceof Map<?, ?> map) {
                sb.append(emitMapLiteral((Map<String, Object>) map, indent + 1));
            } else if (item instanceof List<?> inner) {
                sb.append(emitListLiteral(inner, indent + 1));
            } else {
                sb.append(emitScalar(item));
            }
            if (i < list.size() - 1) sb.append(",");
            sb.append("\n");
        }
        sb.append(pad).append("]");
        return sb.toString();
    }

    @SuppressWarnings("unchecked")
    private static String emitMapLiteral(Map<String, Object> map, int indent) {
        if (map.isEmpty()) return "[:]";
        String pad = pad(indent);
        String innerPad = pad(indent + 1);
        StringBuilder sb = new StringBuilder("[\n");
        int i = 0;
        for (Map.Entry<String, Object> e : map.entrySet()) {
            sb.append(innerPad).append(quoteKey(e.getKey())).append(": ");
            Object v = e.getValue();
            if (v instanceof Map<?, ?> nested) {
                sb.append(emitMapLiteral((Map<String, Object>) nested, indent + 1));
            } else if (v instanceof List<?> l) {
                sb.append(emitListLiteral(l, indent + 1));
            } else {
                sb.append(emitScalar(v));
            }
            if (++i < map.size()) sb.append(",");
            sb.append("\n");
        }
        sb.append(pad).append("]");
        return sb.toString();
    }

    private static String emitScalar(Object v) {
        if (v == null) return "null";
        if (v instanceof String s) return "'" + escapeSingle(s) + "'";
        if (v instanceof Boolean) return v.toString();
        if (v instanceof Number) return v.toString();
        return "'" + escapeSingle(String.valueOf(v)) + "'";
    }

    private static boolean isPrimitive(Object v) {
        return v == null || v instanceof String || v instanceof Number || v instanceof Boolean;
    }

    private static String escapeSingle(String s) {
        return s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n").replace("\r", "\\r");
    }

    private static String quoteKey(String k) {
        if (k.matches("[a-zA-Z_][a-zA-Z0-9_]*")) return k;
        return "'" + escapeSingle(k) + "'";
    }

    private static String pad(int indent) {
        return "  ".repeat(indent);
    }
}
