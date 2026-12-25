/*
 * The buttons over the text of a text block: each writes the markdown for the words that are marked, so nobody has to know it.
 *
 * Pure: no React, no store.
 */

export type Mark = "heading" | "bold" | "italic" | "list" | "link";

/** A text and what is marked in it. */
export interface Marked { text: string; from: number; to: number }

const AROUND = { bold: { sign: "**", word: "bold" }, italic: { sign: "*", word: "italic" } };
const BEFORE = { heading: { sign: "# ", is: /^#{1,6} / }, list: { sign: "- ", is: /^[-*] / } };

/** The text after a button was clicked; clicked again, it is as it was before. */
export function withMark({ text, from, to }: Marked, mark: Mark): Marked {
  if (mark === "bold" || mark === "italic") {
    const { sign, word } = AROUND[mark], n = sign.length;
    const isSign = (at: number) => text.slice(at, at + n) === sign && (mark === "bold" || (text[at - 1] !== "*" && text[at + 1] !== "*"));
    if (from >= n && isSign(from - n) && isSign(to)) return { text: text.slice(0, from - n) + text.slice(from, to) + text.slice(to + n), from: from - n, to: to - n };
    const words = text.slice(from, to) || word;
    return { text: text.slice(0, from) + sign + words + sign + text.slice(to), from: from + n, to: from + n + words.length };
  }
  if (mark === "link") {
    const words = text.slice(from, to) || "words", address = "https://";
    const at = from + words.length + 3;
    return { text: `${text.slice(0, from)}[${words}](${address})${text.slice(to)}`, from: at, to: at + address.length };
  }
  // A heading and a list are marked at the start of each line.
  const { sign, is } = BEFORE[mark];
  const start = text.lastIndexOf("\n", from - 1) + 1, next = text.indexOf("\n", to), end = next < 0 ? text.length : next;
  const lines = text.slice(start, end).split("\n");
  // An empty line between two paragraphs stays one.
  const isLeft = (line: string) => lines.length > 1 && !line.trim();
  const isMarked = lines.every((line) => isLeft(line) || is.test(line));
  const now = lines.map((line) => (isLeft(line) ? line : isMarked ? line.replace(is, "") : sign + line.replace(BEFORE.heading.is, "").replace(BEFORE.list.is, ""))).join("\n");
  return { text: text.slice(0, start) + now + text.slice(end), from: lines.length > 1 ? start : start + now.length, to: start + now.length };
}
