// The search box of Agents Events & Debug's paged tables (tableSearch.ts searchToRun: a search that runs goes back to the first page). No
// browser: run with `npx --yes tsx@4.21.0 --test lib/agents-debug/tableSearch.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { searchToRun } from "./tableSearch";

test("the box as the table starts (nothing typed, nothing searched): no search runs, so Next is not taken back to the first page", () => {
  assert.equal(searchToRun("", ""), null);
});

test("new words run, trimmed", () => {
  assert.equal(searchToRun("  e2e-reports/2026-07 ", ""), "e2e-reports/2026-07");
  assert.equal(searchToRun("Bash", "Bas"), "Bash");
});

test("a space added around the words already searched runs nothing", () => {
  assert.equal(searchToRun("Bash ", "Bash"), null);
});

test("the words cleared after a search run the empty search (every row)", () => {
  assert.equal(searchToRun("", "Bash"), "");
  assert.equal(searchToRun("   ", "Bash"), "");
});
