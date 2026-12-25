// What a link to another table is called, for people and in the SQL: `customer` for `customer_id`, `shipper` for `ShipVia`, "Customer › City" for
// the way through two. Which links there are is in `linked-tables.ts`, and how one is written in `linked-columns.ts`.
import { nameForReader } from "./column-titles";
import type { Link } from "./linked-columns";
import { wordsOf } from "./number-format";

export const ID_WORDS = new Set(["id", "key", "code", "no", "nr", "num", "number", "uuid", "guid", "sk"]);
/** Words that say nothing alone: the `code` of a product is not the `code` of a currency. */
export const BARE = new Set([...ID_WORDS, "name", "title", "label", "type", "status", "value", "date", "day", "month", "quarter", "year", "time", "line", "position", "seq"]);
/** What a warehouse writes in front of a table's name. */
export const TABLE_KINDS = new Set(["dim", "fact", "fct", "tbl", "vw", "stg", "t", "v"]);

/** "cities" is "city": what one row of a table is called. */
export function singular(word: string): string {
  if (/[^aeiou]ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(ss|x|ch|sh|[^aeo]us)es$/.test(word)) return word.slice(0, -2);
  return /[^sui]s$/.test(word) ? word.slice(0, -1) : word;
}

export const isSame = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((word, i) => word === b[i]);
export const endsWith = (words: readonly string[], tail: readonly string[]) => words.length >= tail.length && isSame(words.slice(words.length - tail.length), tail);

export const tableWords = (table: string): string[] => {
  const words = wordsOf(table);
  const own = words.length > 1 && TABLE_KINDS.has(words[0]) ? words.slice(1) : words;
  return [...own.slice(0, -1), singular(own[own.length - 1] ?? "")];
};

/** What a key stands for: `customer` for `customer_id`, also where the database wrote it in one word. Nothing for a column that is no key. */
export function stemOf(words: readonly string[]): string[] | null {
  const last = words[words.length - 1];
  if (words.length > 1) return ID_WORDS.has(last) ? [...words.slice(0, -2), singular(words[words.length - 2])] : null;
  const [, stem] = /^(.{3,})(?:id|key|code)$/.exec(last ?? "") ?? [];
  return stem ? [singular(stem)] : null;
}

/** What a link is called: `customer` for `customer_id`, `owner_employee` for the owner of a deal, `shipper` for `ShipVia`. */
export function nameOfLink({ from, table }: Link): string {
  const whole = tableWords(table), one = whole[whole.length - 1];
  if (from.length > 1) return whole.join("_");
  const all = wordsOf(from[0]), said = all[0] === "fk" ? all.slice(1) : all;
  const isKey = said.length > 1 && (ID_WORDS.has(said[said.length - 1]) || said[said.length - 1] === "fk");
  const role = isKey ? said.slice(0, -1) : (said.length === 1 && stemOf(said)) || said;
  const isShort = role[0] !== undefined && role[0].length > 2 && one.startsWith(role[0]) && (role.length === 1 || (!isKey && role[0] !== one));
  return isShort || role.length === 0 || (role.length === 1 && BARE.has(role[0])) ? one : role.join("_");
}

/** The whole way in words: "Customer › City". */
export const titleOfWay = (links: readonly Link[]): string => links.map((link) => nameForReader(nameOfLink(link))).join(" › ");

/** The tables a table is linked with, for a line of text: "Customer, Employee and Shipper". Of many, the first three. */
export function saidOfTables(titles: readonly string[]): string {
  const said = titles.length > 3 ? [...titles.slice(0, 3), "others"] : titles;
  return said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}` : said[0] ?? "";
}

/** A column of a linked table as people read it: never "country" alone, always whose it is. */
export const saidOfLinked = ({ title, column }: { title: string; column: string }): string => `${title}: ${column}`;

/** The shortest name for each of these ways that no way before it has, and that is not taken: `customer`, `city`, `customer_city`. */
export function shortNames(ways: readonly (readonly Link[])[], taken: readonly string[] = []): string[] {
  const used = new Set(taken.map((name) => name.toLowerCase()));
  return ways.map((links) => {
    const names = links.map(nameOfLink);
    let name = names[names.length - 1];
    for (let i = names.length - 2; used.has(name) && i >= 0; i--) name = `${names[i]}_${name}`;
    for (let n = 2, plain = name; used.has(name); n++) name = `${plain}_${n}`;
    used.add(name);
    return name;
  });
}
