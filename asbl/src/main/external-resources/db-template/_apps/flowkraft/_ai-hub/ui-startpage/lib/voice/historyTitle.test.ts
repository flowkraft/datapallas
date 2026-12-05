// The keys of the rename field in the History list (historyTitle.ts titleKey: HistoryTitle.tsx renames a call or meeting in its row). No
// browser: run with `npx --yes tsx@4.21.0 --test lib/voice/historyTitle.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { titleKey } from "./historyTitle";

test("Enter on the name being edited asks, and is the field's own (the row's Enter would open the transcript over the question)", () => {
  assert.deepEqual(titleKey("Enter", "edit"), { own: true, to: "ask" });
});

test("Enter while the question is shown or the name saves: the field's own, nothing changes", () => {
  assert.deepEqual(titleKey("Enter", "sure"), { own: true, to: "sure" });
  assert.deepEqual(titleKey("Enter", "saving"), { own: true, to: "saving" });
});

test("Esc goes from the question back to the name, and from the name out of editing", () => {
  assert.deepEqual(titleKey("Escape", "sure"), { own: true, to: "edit" });
  assert.deepEqual(titleKey("Escape", "edit"), { own: true, to: "show" });
  assert.deepEqual(titleKey("Escape", "saving"), { own: true, to: "saving" });
});

test("other keys, and a key that composes a character, are not the field's", () => {
  assert.deepEqual(titleKey("a", "edit"), { own: false, to: "edit" });
  assert.deepEqual(titleKey("y", "sure"), { own: false, to: "sure" });
  assert.deepEqual(titleKey("Enter", "edit", true), { own: false, to: "edit" });
});
