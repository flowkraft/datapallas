/*
 * A message to the call's page travels as one LiveKit data packet, which should stay small (about 15 KB). A longer one (a long typed line, a
 * big part of a reply) is sent in parts, in order on the reliable channel, and joined again on the page, so nothing is ever cut. Used by the call's brain (splits) and the page's call (joins).
 */
export const PART_CHARS = 4000; // at most 3 bytes per character in UTF-8: a part stays under 12 KB with its envelope
export type Part = { t: "part"; id: string; i: number; n: number; s: string };

/** The message as it goes out: itself when short, else its parts. */
export function splitMessage(m: Record<string, unknown>, id: string): Record<string, unknown>[] {
  const json = JSON.stringify(m);
  if (json.length <= PART_CHARS) return [m];
  const pieces: string[] = [];
  for (let at = 0; at < json.length; ) {
    let end = Math.min(json.length, at + PART_CHARS);
    if (end < json.length && /[\uD800-\uDBFF]/.test(json[end - 1])) end--; // never split a surrogate pair
    pieces.push(json.slice(at, end));
    at = end;
  }
  return pieces.map((s, i): Part => ({ t: "part", id, i, n: pieces.length, s }));
}

/** On the page: feed every message; returns the whole message when it is not a part, or when its last part arrived, else null. */
export function partJoiner() {
  const open = new Map<string, string[]>();
  return (m: { t?: string; id?: string; i?: number; n?: number; s?: string } | null): Record<string, unknown> | null => {
    if (m?.t !== "part") return m as Record<string, unknown> | null;
    const got = open.get(m.id!) ?? new Array<string>(m.n!);
    got[m.i!] = m.s!;
    if (got.filter((x) => x !== undefined).length < m.n!) { open.set(m.id!, got); return null; }
    open.delete(m.id!);
    return JSON.parse(got.join(""));
  };
}
