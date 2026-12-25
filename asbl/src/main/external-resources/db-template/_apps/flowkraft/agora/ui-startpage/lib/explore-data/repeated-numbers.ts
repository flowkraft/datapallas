/*
 * Which numbers add up to a wrong sum. Several rows of a question share one row of a linked table, so its numbers come once for each of them:
 * the shipping fee of an order, added up over its lines, counts once per line. The largest and the smallest are right, and so is every count.
 *
 * Pure: a question and what it calculates, no table and no database.
 */
import type { VisualQuery } from "@/lib/stores/canvas-store";
import { AGGREGATIONS } from "./aggregations";
import { saidOfLinked, titleOfWay } from "./link-names";
import { computedColumnsOf, isFormulaColumn, isNumberOperand, type ComputedColumn } from "./computed-columns";
import { parseFormula, type FormulaColumns, type FormulaNode } from "./formula";

/** `all`: nothing but numbers of linked tables. `part`: one of them is added to a number of the row itself. */
export type Repeated = "all" | "part";

/** What stands in a value: a column of the row itself, and a linked one that no column of the row is multiplied with. */
interface Holds { own: boolean; repeated: boolean }
const NOTHING: Holds = { own: false, repeated: false };

/** Added up side by side, or one of several values: what repeats in one of them repeats in the whole. */
const together = (parts: Holds[]): Holds => ({ own: parts.some((p) => p.own), repeated: parts.some((p) => p.repeated) });
/** The quantity of the line times the cost of its product is an amount of the line: another one on each row. */
const multiplied = (a: Holds, b: Holds): Holds => {
  const isOfRow = (one: Holds) => one.own && !one.repeated;
  return { own: a.own || b.own, repeated: (a.repeated && !isOfRow(b)) || (b.repeated && !isOfRow(a)) };
};

function holds(node: FormulaNode, isLinked: (column: string) => boolean): Holds {
  const inside = (n: FormulaNode) => holds(n, isLinked);
  switch (node.kind) {
    case "column": return { own: !isLinked(node.name), repeated: isLinked(node.name) };
    case "neg": return inside(node.arg);
    case "binary": return (node.op === "*" || node.op === "/" ? multiplied(inside(node.left), inside(node.right)) : together([inside(node.left), inside(node.right)]));
    case "call": {
      const { fn, args } = node;
      // A condition only says which value it is.
      if (fn === "IF" || fn === "CASE") return together(args.filter((_, i) => i % 2 === 1 || i === args.length - 1).map(inside));
      // The days since the order, for each of its lines: a number of the line, as soon as one of the two dates is.
      if (fn === "DAYS") { const both = together(args.map(inside)); return { own: both.own, repeated: both.repeated && !both.own }; }
      return together(args.map(inside));
    }
    default: return NOTHING;
  }
}

const part = (text: string): FormulaNode => (isNumberOperand(text) ? { kind: "number", value: Number(text) } : { kind: "column", name: text, type: "number" });

/** Does a calculated column repeat a number of a linked table? `linked`: the names of the linked columns. */
export function repeatedIn(one: ComputedColumn, linked: ReadonlySet<string>, columns?: FormulaColumns): Repeated | undefined {
  if (linked.size === 0) return undefined;
  let node: FormulaNode = { kind: "binary", op: one.operator, left: part(one.left), right: part(one.right) };
  if (isFormulaColumn(one)) {
    const read = parseFormula(one.formula!, columns);
    if (read.ok === false) return undefined;
    node = read.node;
  }
  const { own, repeated } = holds(node, (name) => linked.has(name));
  return !repeated ? undefined : own ? "part" : "all";
}

/** The columns of a list of rows, as the question names them, that hold such a number: whoever adds them up counts it again on each row. A
 *  question that groups or sums has none left. */
export function repeatedNumbersOf(query: Pick<VisualQuery, "linked" | "computed" | "groupBy" | "summarize"> | undefined): string[] {
  if (!query?.linked?.length || query.groupBy.length > 0 || query.summarize.length > 0) return [];
  const linked = new Set(query.linked.map((one) => one.name));
  return [...linked, ...computedColumnsOf(query.computed).filter((c) => repeatedIn(c, linked)).map((c) => c.name)];
}

/** The aggregations that a number repeated on several rows makes wrong. What a column of the row itself takes part in has an average of its own. */
export const isWrongOf = (aggregation: string, repeated: Repeated | undefined): boolean =>
  repeated !== undefined && (repeated === "all" ? ["SUM", "AVG", "MEDIAN"] : ["SUM"]).includes(aggregation.toUpperCase());

/** Why a question would answer a wrong number, for one that did not come from the lists of the Data tab; null when it does not. */
export function wrongSumIn(query: Pick<VisualQuery, "table" | "linked" | "computed" | "summarize">, columns?: FormulaColumns): string | null {
  const { linked = [], table } = query;
  if (linked.length === 0) return null;
  const names = new Set(linked.map((one) => one.name)), computed = computedColumnsOf(query.computed, columns);
  for (const { aggregation, field } of query.summarize) {
    const one = linked.find((l) => l.name === field), calculated = computed.find((c) => c.name === field);
    const repeated = one ? "all" : calculated ? repeatedIn(calculated, names, columns) : undefined;
    if (!isWrongOf(aggregation, repeated)) continue;
    const label = AGGREGATIONS.find((a) => a.value === aggregation.toUpperCase())!.label.toLowerCase();
    const said = one ? saidOfLinked({ title: titleOfWay(one.way), column: one.column }) : field;
    const other = one?.way[one.way.length - 1].table;
    return `The ${label} of “${said}” would be wrong here. ${one
      ? `Several rows of ${table} share one row of ${other}, and each would count it again. Ask ${other} for it, or take the largest or the smallest.`
      : repeated === "all" ? `It is calculated from numbers of linked tables only, and several rows of ${table} share each of them.`
        : `A number of a linked table is added in it, and several rows of ${table} share that number. Multiply it by a number of ${table}, or leave it out.`}`;
  }
  return null;
}
