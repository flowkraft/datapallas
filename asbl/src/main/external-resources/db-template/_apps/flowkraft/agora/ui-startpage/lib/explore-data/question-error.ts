/*
 * What is wrong with a question a person wrote, as they can use it: what the database or Groovy said, without the wrapping the server put
 * around it. The line and the place it points at stay.
 */

import type { OwnText } from "@/lib/stores/canvas-store";
import { NEXT_DAY_SUFFIX, isDayParam } from "./date-parameters";
import { extractParamIds, extractParamTypes, paramRefOf } from "./sql-builder";

const NO_ANSWER = /connection (?:refused|reset|timed out|is closed|has been closed|attempt failed)|communications link failure|connect(?:ion)? timed? ?out|could not (?:connect|open|get|acquire)\b|(?:unable|failed) to (?:connect|acquire|obtain|open)\b.*(?:connection|connect|server|database)|no route to host|unknown host/i;

/** Whether nobody answered: then the question may be as good as before, and asking it again is what there is to do. */
export const isUnanswered = (says: string): boolean => /^(?:The database|DataPallas) did not answer\./.test(says);

/** `asked`: what was sent. `parameters`: the filters of the dashboard. */
export function whatIsWrong(error: string, asked: OwnText, parameters: { id?: string; type?: string }[] | null | undefined): string {
  const filters = extractParamIds(parameters);
  // The database only sees odd signs where SQL names a filter that is not there. (`dp_…` and `__…` are set by the server and by the page.)
  const named = asked.language === "sql" ? (asked.text.match(/\$\{[A-Za-z_]\w*\}/g) ?? []).map((ref) => ref.slice(2, -1)) : [];
  // The day after a filter exists for a Date only.
  const dayBefore = (name: string) => (name.endsWith(NEXT_DAY_SUFFIX) ? name.slice(0, -NEXT_DAY_SUFFIX.length) : "");
  const missing = named.find((name) => !/^(__|dp_)/.test(name) && !filters.includes(name) && !isDayParam(paramRefOf(dayBefore(name)), extractParamTypes(parameters)));
  const day = missing && dayBefore(missing);
  if (day && filters.includes(day)) return `\${${missing}} is the day after a Date, and the filter “${day}” is not a Date any more. Write \${${day}} instead, or make the filter a Date again.`;
  if (missing) {
    const there = filters.slice(0, 8).map((name) => `\${${name}}`).join(", ");
    return `This dashboard has no filter “${missing}”. ${there ? `It has ${there}.` : `Add it to the filter bar, or write a value instead of \${${missing}}.`}`;
  }
  const said = error
    .replace(/\s*\[statement:"[\s\S]*$/, "")
    .replace(/^Only a single SELECT\/WITH query is allowed in run-sql \(it starts with (\w+)\)/, "Only a query that reads can run here (SELECT, or WITH … SELECT): this one starts with $1.")
    .replace(/^Only a single SELECT\/WITH query is allowed in run-sql.*/, "Only one query can run here, and one that reads (SELECT, or WITH … SELECT).")
    .replace(/^startup failed:\s*/, "")
    .replace(/^(?:[a-z][\w$]*\.)+[A-Z][\w$]*(?:Exception|Error):\s*/, "")
    // A script has no file and no class for whoever wrote it.
    .replace(/^Script\d+\.groovy: (\d+): /gm, "Line $1: ")
    .replace(/ @ line \d+, column (\d+)\./g, " at character $1.")
    .replace(/ for class: Script\d+/g, "")
    .replace(/\n\d+ errors?\s*$/, "")
    .trim();
  if (!said) return "It did not work, and the database did not say why.";
  if (/^(?:failed to fetch|networkerror\b.*|load failed)$/i.test(said)) return "DataPallas did not answer. Is it running, and are you still connected to it?";
  return NO_ANSWER.test(said) ? `The database did not answer. Is it running? It says: ${said}` : said;
}
