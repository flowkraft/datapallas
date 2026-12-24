/*
 * A question as a Groovy script, and back: the Script side of the Finetune tab opens with the question the widget asks, and a script
 * that does nothing but run a query is still a question, so the Visual side can show it.
 *
 * In SQL on the canvas a value of the filter bar is written `${country}`; in a script `query()` takes it as `:country`.
 */

const OPENING = "// The rows this widget shows. query() runs SQL on the connection of this canvas; a value of the filter bar is written :name.";

/** The script that asks what this SQL asks. */
export const scriptOf = (sql: string): string =>
  `${OPENING}\nctx.reportData = query('''\n${asGroovyText(sql.trim().replace(/[$#]\{(\w+)\}/g, ":$1"))}\n''')`;

const asGroovyText = (text: string): string => text.replace(/\\/g, "\\\\").replace(/'''/g, "\\'\\'\\'").replace(/'$/, "\\'");

const ESCAPED: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f" };
const plainTextOf = (written: string): string => written.replace(/\\(u[0-9a-fA-F]{4}|\r?\n|[^])/g, (_, c: string) => (
  /^u..../.test(c) ? String.fromCharCode(parseInt(c.slice(1), 16)) : /\n$/.test(c) ? "" : ESCAPED[c] ?? c));

/** The code without its comments and with each text as `§0`, `§1`, ...; null when a text has a value pasted into it ("...${x}..."). */
function codeAndTexts(script: string): { code: string; texts: string[] } | null {
  const texts: string[] = [];
  let code = "";
  for (let i = 0; i < script.length;) {
    const rest = script.slice(i);
    const comment = /^\/\/[^\n]*|^\/\*[^]*?\*\//.exec(rest);
    if (comment) { code += " "; i += comment[0].length; continue; }
    const text = /^'''((?:\\[^]|(?!''')[^])*)'''|^"""((?:\\[^]|(?!""")[^])*)"""|^'((?:\\[^]|[^'\\\n])*)'|^"((?:\\[^]|[^"\\\n])*)"/.exec(rest);
    if (text) {
      const pasted = text[2] ?? text[4];
      if (pasted !== undefined && /(^|[^\\])\$[{A-Za-z_]/.test(pasted)) return null;
      code += `§${texts.length}`;
      texts.push(plainTextOf(text[1] ?? text[2] ?? text[3] ?? text[4] ?? ""));
      i += text[0].length;
      continue;
    }
    code += script[i++];
  }
  return { code: code.replace(/\s+/g, " ").trim(), texts };
}

const ROWS_OF_A_QUERY = "(query|ctx\\.dbSql\\.rows) ?\\( ?§0 ?\\)";
const AT_ONCE = new RegExp(`^(?:return |ctx\\.reportData ?= ?|return ctx\\.reportData ?= ?)?${ROWS_OF_A_QUERY} ?;?$`);
const BY_NAME = new RegExp(`^(?:def|final|var|List(?: ?<[\\w<>?, ]*>)?) (\\w+) ?= ?${ROWS_OF_A_QUERY} ?;? ?(?:return |ctx\\.reportData ?= ?)?\\1 ?;?$`);

/** The SQL a script runs when that is all it does, as the canvas writes SQL; null for a script that does more. */
export function sqlOfScript(script: string | undefined): string | null {
  const read = codeAndTexts(script ?? "");
  if (!read || read.texts.length !== 1) return null;
  const atOnce = AT_ONCE.exec(read.code);
  const call = atOnce ? atOnce[1] : BY_NAME.exec(read.code)?.[2];
  if (!call) return null;
  const sql = read.texts[0].trim();
  return call === "query" ? withCanvasValues(sql) : sql;
}

/** `:country` as the canvas writes it, `${country}`; not in a text, a comment, a cast (`::date`) or a time of day. */
const withCanvasValues = (sql: string): string => sql.replace(
  /'(?:''|[^'])*'|"(?:""|[^"])*"|`[^`]*`|--[^\n]*|\/\*[^]*?\*\/|::|:([A-Za-z_]\w*)/g, (all, name?: string) => (name ? `\${${name}}` : all));
