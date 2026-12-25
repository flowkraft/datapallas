/*
 * What "Your own HTML" starts from: a few lines that show the rows the widget has. Nobody meets an empty box, and the first thing somebody
 * sees is how a column of theirs is written.
 *
 * Pure: no React, no store.
 */
import { titleOfColumn } from "./column-settings";
import { formatOfColumn, type NumberFormat } from "./number-format";
import type { WidgetFacts } from "./widget-data";

/** More names or numbers than these make a line that nobody learns from. */
const AT_MOST = 2;

/** A column of a row as Freemarker reads it: `r.total`, `r["Ship city"]`. */
export function columnOfRow(name: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? `r.${name}` : `r["${name.replace(/["\\{]/g, "\\$&")}"]`;
}

/** How Freemarker writes a number as the other widgets do, and what stands after it. */
const HOW: Partial<Record<NonNullable<NumberFormat["format"]>, [format: string, after?: string]>> = {
  currency: ["#,##0.00"], number: ["#,##0.##"], percent: ["0.#%"], percent100: ["0.#", "%"],
};

function valueOf(facts: WidgetFacts, name: string): string {
  const values = facts.rows.map((r) => r[name]).filter((v) => v !== null && v !== undefined);
  // Only a number takes a format: some databases send theirs as text.
  const isNumber = values.length > 0 && values.every((v) => typeof v === "number");
  const [format, after = ""] = (isNumber ? HOW[formatOfColumn(name, values).format!] : undefined) ?? [];
  return `\${${columnOfRow(name)}${format ? `?string["${format}"]` : ""}}${after}`;
}

/** Text of the data's own, as it stands in HTML that Freemarker reads. */
const asText = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/([$#])\{/g, "$1&#123;");

/** The rows as a list. `names`: the columns that name a row, the best one first. */
export function startHtml(facts: WidgetFacts, names: string[]): string {
  // A question asks for its numbers. The rows of a table have many, and nobody chose one yet.
  const numbers = facts.numbers.map((c) => c.columnName).slice(0, facts.isAggregated === false ? 1 : AT_MOST);
  const said = names.slice(0, AT_MOST).map((name) => valueOf(facts, name)).join(", ") || (numbers.length === 0 ? valueOf(facts, facts.columns[0].columnName) : "");
  // One number after a name says what it is. Two do not, and neither does one alone.
  const isNamed = numbers.length > 1 || !said;
  const much = numbers.map((name) => `${isNamed ? `${asText(titleOfColumn(name, undefined))} ` : ""}${valueOf(facts, name)}`).join(", ");
  const line = [said, much].filter(Boolean).join(": ");
  return `<ul>\n  <#list rows as r>\n    <li>${line}</li>\n  </#list>\n</ul>`;
}

/** The same lines, but for how their numbers are written: without a row nobody can tell that. */
export function isSameStart(one: unknown, other: string): boolean {
  const bare = (html: string) => html.replace(/\?string\["[^"]*"\]\}%?/g, "}");
  return typeof one === "string" && bare(one) === bare(other);
}
