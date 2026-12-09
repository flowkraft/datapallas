/*
 * The colours of one line of JSON for the prompts editor (JsonEditor.tsx), with no library: a key, a string, a number, true / false / null,
 * the rest as it is. Line by line (a JSON string never spans lines), so the editor can mark the line with a syntax error.
 */
export type Piece = { text: string; kind: "key" | "string" | "number" | "literal" | "plain" };

const TOKEN = /("(?:[^"\\]|\\.)*"?)(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g;

export function paintJson(line: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of line.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ text: line.slice(at, i), kind: "plain" });
    if (m[1] !== undefined) {
      out.push({ text: m[1], kind: m[2] ? "key" : "string" });
      if (m[2]) out.push({ text: m[2], kind: "plain" });
    } else out.push({ text: m[0], kind: m[3] !== undefined ? "number" : "literal" });
    at = i + m[0].length;
  }
  if (at < line.length) out.push({ text: line.slice(at), kind: "plain" });
  return out;
}

const LITERAL = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;
/**
 * Where JSON text first breaks (the offset of the character that is wrong; the text's length when it ends too soon), or -1 when it is
 * valid. The browser's own message often gives no place ("Unexpected token '}', ... is not valid JSON"), so this finds it.
 */
export function jsonErrorAt(t: string): number {
  let i = 0;
  const ws = () => { while (i < t.length && " \t\n\r".includes(t[i])) i++; };
  const fail = (): never => { throw i; };
  const str = () => {
    i++;
    while (i < t.length) { const c = t[i]; if (c === '"') { i++; return; } if (c === "\\") { i += 2; continue; } if (c < " ") fail(); i++; }
    fail();
  };
  const value = (): void => {
    ws();
    const c = t[i];
    if (c === "{") {
      i++; ws();
      if (t[i] === "}") { i++; return; }
      for (;;) { ws(); if (t[i] !== '"') fail(); str(); ws(); if (t[i] !== ":") fail(); i++; value(); ws(); if (t[i] === ",") { i++; continue; } if (t[i] === "}") { i++; return; } fail(); }
    }
    if (c === "[") {
      i++; ws();
      if (t[i] === "]") { i++; return; }
      for (;;) { value(); ws(); if (t[i] === ",") { i++; continue; } if (t[i] === "]") { i++; return; } fail(); }
    }
    if (c === '"') return str();
    LITERAL.lastIndex = i;
    const m = LITERAL.exec(t);
    if (!m) fail(); else i += m[0].length;
  };
  try { value(); ws(); if (i < t.length) fail(); return -1; } catch (e) { if (typeof e === "number") return Math.min(e, t.length); throw e; }
}

/** Where the JSON is broken: its line (1 on), or null when it parses. */
export function jsonError(text: string): { line: number; message: string } | null {
  try { JSON.parse(text); return null; } catch (e) {
    const m = String((e as Error).message), at = /position (\d+)/.exec(m);
    const pos = at ? Number(at[1]) : jsonErrorAt(text);
    return { line: pos >= 0 ? text.slice(0, pos).split("\n").length : 0, message: m };
  }
}
