// A slicer's greys (slicer-filters.ts). No database, no browser: run with
// `npx --yes tsx@4.21.0 --test lib/explore-data/slicer-filters.test.ts`.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { slicerGreys } from "./slicer-filters";

describe("a slicer greys the values its narrowed list no longer holds", () => {
  it("keeps the values that still answer rows and greys the rest, in the list's order", () => {
    // given: the whole list, and the list narrowed by a pick on another slicer
    const all = ["Austria", "Brazil", "Canada", "Denmark"];
    const stillAnswering = ["Canada", "Austria"];

    // when
    const greys = slicerGreys(all, stillAnswering);

    // then
    assert.deepEqual(greys, { associated: ["Austria", "Canada"], excluded: ["Brazil", "Denmark"] });
  });

  it("greys nothing when the narrowed list holds every value", () => {
    // given
    const all = ["East", "West"];

    // when
    const greys = slicerGreys(all, ["West", "East"]);

    // then
    assert.deepEqual(greys, { associated: ["East", "West"], excluded: [] });
  });

  it("reads numbers as the text the slicer shows, and a row with no value as no value", () => {
    // given: a numeric field, with an empty row in the whole list
    const all = [10, 20, null, 30, undefined];
    const stillAnswering = ["20", 30];

    // when
    const greys = slicerGreys(all, stillAnswering);

    // then
    assert.deepEqual(greys, { associated: ["20", "30"], excluded: ["10"] });
  });
});
