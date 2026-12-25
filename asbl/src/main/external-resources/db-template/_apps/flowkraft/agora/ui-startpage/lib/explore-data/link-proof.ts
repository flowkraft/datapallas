// Whether a way to a linked table may be used: its columns stand beside a row only when each value of the key is there once. A key of the
// database promises that. Where nobody promises it (a view, a database whose keys mean something else) the database is asked, when somebody
// opens the list and not before.
import type { Link } from "./linked-columns";
import type { Way } from "./linked-tables";
import { hasValueTwice, saidValueTwice } from "./smart-defaults/probes";
import { asTableRef } from "./table-ref";

const refOf = (link: Link) => asTableRef(link.table, link.tableSchema);

/** What is known without asking: null when the database has not said it yet. */
export function isProven(connectionId: string | null, { toAsk }: Pick<Way, "toAsk">): boolean | null {
  const said = toAsk.map((link) => (connectionId ? saidValueTwice(connectionId, refOf(link), link.key) : null));
  return said.includes(true) ? false : said.includes(null) ? null : true;
}

/** Asks what is not known yet. The answer is an empty text, or why the way cannot be used. */
export async function whyNot(connectionId: string, { toAsk }: Pick<Way, "toAsk">, from: string): Promise<string> {
  const said = await Promise.all(toAsk.map((link) => hasValueTwice(connectionId, refOf(link), link.key)));
  const twice = toAsk[said.indexOf(true)], silent = toAsk[said.indexOf(null)];
  const key = (link: Link) => link.key.join(" and ");
  if (twice) return `Several rows of ${twice.table} have the same ${key(twice)}, so its columns cannot stand beside one row of ${from}.`;
  return silent ? `The database did not say yet whether each ${key(silent)} is only once in ${silent.table}. Try it again in a moment.` : "";
}
