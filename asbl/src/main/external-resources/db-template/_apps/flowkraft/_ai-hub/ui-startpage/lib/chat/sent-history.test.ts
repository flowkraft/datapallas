// The chat boxes' Up / Down history (sent-history.ts). No backend, no browser: run with
// `npx --yes tsx@4.21.0 --test lib/chat/sent-history.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_SENT, NOT_BROWSING, browseSent, readSent, sentKey, withSent, writeSent, type Browse } from "./sent-history";

const SENT = ["first", "second", "third"];
const box = (value: string, caret = value.length, end = caret) => ({ value, selectionStart: caret, selectionEnd: end });

/** Presses the keys one after the other on a box, as the hook does, and gives the texts shown. */
function press(sent: string[], start: string, keys: string[]) {
  let value = start, b: Browse = NOT_BROWSING;
  const shown: (string | null)[] = [];
  for (const k of keys) {
    const r = browseSent(sent, b, k, box(value));
    shown.push(r ? r.text : null);
    if (r) { value = r.text; b = r.browse; }
  }
  return shown;
}

test("Up brings back the newest line, then the ones before; the oldest stays", () => {
  assert.deepEqual(press(SENT, "", ["ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp"]), ["third", "second", "first", "first"]);
});

test("Down goes back to the newest, then to what was being typed", () => {
  assert.deepEqual(press(SENT, "half a thou", ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowDown"]),
    ["third", "second", "third", "half a thou", null]);
});

test("nothing sent yet, or Down while nothing is brought back: the usual key", () => {
  assert.equal(browseSent([], NOT_BROWSING, "ArrowUp", box("")), null);
  assert.equal(browseSent(SENT, NOT_BROWSING, "ArrowDown", box("hi")), null);
  assert.equal(browseSent(SENT, NOT_BROWSING, "Enter", box("")), null);
});

test("in a text of several lines the arrows move the caret, and browse only from the first or last line", () => {
  const two = "line one\nline two";
  assert.equal(browseSent(SENT, NOT_BROWSING, "ArrowUp", box(two)), null); // caret at the end: on line two
  assert.equal(browseSent(SENT, NOT_BROWSING, "ArrowUp", box(two, 3))?.text, "third"); // caret on line one
  assert.equal(browseSent(SENT, NOT_BROWSING, "ArrowUp", box("one", 0, 2)), null); // a selection
});

test("a line of several lines brought back is browsed past with no caret moves", () => {
  const sent = ["SELECT 1", "SELECT *\nFROM t\nWHERE x"];
  assert.deepEqual(press(sent, "", ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown"]), ["SELECT *\nFROM t\nWHERE x", "SELECT 1", "SELECT *\nFROM t\nWHERE x", ""]);
});

test("a line brought back and then changed is a new draft: Up starts again from the newest", () => {
  const first = browseSent(SENT, NOT_BROWSING, "ArrowUp", box(""))!;
  const second = browseSent(SENT, first.browse, "ArrowUp", box(first.text))!;
  assert.equal(second.text, "second");
  const again = browseSent(SENT, second.browse, "ArrowUp", box("second, changed"))!;
  assert.equal(again.text, "third");
  assert.equal(browseSent(SENT, again.browse, "ArrowDown", box(again.text))?.text, "second, changed");
});

test("withSent: trimmed, nothing blank, not twice in a row, the newest MAX_SENT", () => {
  assert.deepEqual(withSent(["a"], "  b \n"), ["a", "b"]);
  assert.deepEqual(withSent(["a"], "   "), ["a"]);
  assert.deepEqual(withSent(["a", "b"], "b"), ["a", "b"]);
  assert.deepEqual(withSent(["b", "a"], "b"), ["b", "a", "b"]);
  const many = Array.from({ length: MAX_SENT }, (_, i) => `q${i}`);
  const next = withSent(many, "new");
  assert.equal(next.length, MAX_SENT);
  assert.deepEqual([next[0], next[MAX_SENT - 1]], ["q1", "new"]);
});

test("kept in the browser per box; nothing kept, junk or a blocked storage reads as none", () => {
  const kept = new Map<string, string>();
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
  assert.deepEqual(readSent(store, "agent:mnemosyne"), []);
  assert.equal(writeSent(store, "agent:mnemosyne", ["hi", "SELECT 1"]), true);
  assert.deepEqual(readSent(store, "agent:mnemosyne"), ["hi", "SELECT 1"]);
  assert.deepEqual(readSent(store, "agent:athena"), []);
  kept.set(sentKey("junk"), "{not json");
  assert.deepEqual(readSent(store, "junk"), []);
  kept.set(sentKey("mixed"), JSON.stringify(["ok", 3, null, "fine"]));
  assert.deepEqual(readSent(store, "mixed"), ["ok", "fine"]);
  const blocked = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("QuotaExceededError"); } };
  assert.deepEqual(readSent(blocked, "x"), []);
  assert.equal(writeSent(blocked, "x", ["a"]), false);
});
