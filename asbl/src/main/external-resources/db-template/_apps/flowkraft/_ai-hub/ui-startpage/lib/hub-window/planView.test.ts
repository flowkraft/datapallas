// A plan read again while shown (planView.ts planRead: PlanPane.tsx reads the plan every few seconds and tells the user once when an
// agent changed it). No browser: run with `npx --yes tsx@4.21.0 --test lib/hub-window/planView.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { planRead, type PlanFile } from "./planView";

const plan = (version: string, text = "# Plan"): PlanFile => ({
  path: "/agents-hq/office-athena/plans/p.md", shown: "office-athena/plans/p.md", group: "office-athena", agent: "athena", writer: "athena",
  title: "Plan", done: 0, total: 3, modified: 1, text, version,
});

test("the first read shows the plan and tells nothing", () => {
  const read = plan("v1");
  assert.deepEqual(planRead(undefined, read, true), { file: read, changed: false });
  assert.deepEqual(planRead(null, read, true), { file: read, changed: false });
});

test("a later read of the same version keeps the plan shown (the same object) and tells nothing", () => {
  const shown = plan("v1");
  const r = planRead(shown, plan("v1"), false);
  assert.equal(r.file, shown);
  assert.equal(r.changed, false);
});

test("a later read of another version shows it and tells the plan changed", () => {
  const read = plan("v2", "# Plan\n- [x] 1. done");
  assert.deepEqual(planRead(plan("v1"), read, false), { file: read, changed: true });
});

test("the first read of another plan (the pane shows a new path) shows it and tells nothing", () => {
  const read = plan("v9");
  assert.deepEqual(planRead(plan("v1"), read, true), { file: read, changed: false });
});

test("a plan that was not there, then is: shown, nothing told", () => {
  const read = plan("v1");
  assert.deepEqual(planRead(null, read, false), { file: read, changed: false });
});
