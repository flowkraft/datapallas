// The filters of the sample dashboards on the page of all states are the ones the samples ship.

import * as fs from "fs";
import * as path from "path";

import { entriesOf } from "@/lib/explore-data/filter-kinds";
import { widgetsReading } from "@/lib/explore-data/filter-uses";
import { SAMPLE_STATES, WIDGET_STATES } from "@/lib/explore-data/widget-contracts";
import type { Widget } from "@/lib/stores/canvas-store";
import { asText, GENERATED_FILE, sampleFilters } from "./sample-filters";

describe("THE FILTERS OF THE SAMPLES — on the page of all states as they are shipped", () => {
  const samples = sampleFilters();

  it("the list in the sources is what the samples ship; if not: write-sample-filters.ts", () => {
    // By dashboard first: the name of the one that differs says more than the whole file.
    const inTheSources = JSON.parse(fs.readFileSync(GENERATED_FILE, "utf8")) as typeof samples;
    expect(inTheSources.map((s) => s.id)).toEqual(samples.map((s) => s.id));
    expect(samples.filter((s, i) => JSON.stringify(s) !== JSON.stringify(inTheSources[i])).map((s) => s.id)).toEqual([]);
    expect(fs.readFileSync(GENERATED_FILE, "utf8").replace(/\r/g, "")).toBe(asText(samples));
  });

  it("every sample with a canvas is there, and every filter has a widget that asks with it", () => {
    const folder = path.resolve(__dirname, "../../../../asbl/src/main/external-resources/db-template/config/samples");
    const withCanvas = fs.readdirSync(folder).filter((id) => fs.existsSync(path.join(folder, id, `${id}.canvas.json`)));
    expect(withCanvas.filter((id) => !samples.some((s) => s.id === id && s.parametersConfig))).toEqual([]);
    expect(samples.flatMap(({ id, parametersConfig, widgets }) =>
      entriesOf(parametersConfig?.parameters ?? []).filter(({ param }) => widgetsReading([param.id], widgets as unknown as Widget[]).length === 0).map(({ param }) => `${id}: ${param.id}`))).toEqual([]);
    expect(samples.filter((s) => s.widgets.length === 0).map((s) => s.id)).toEqual([]);
  });

  it("has a row of its own for each, under the name of the dashboard", () => {
    expect(SAMPLE_STATES.map((s) => s.sample!.id)).toEqual(samples.map((s) => s.id));
    const ids = [...WIDGET_STATES, ...SAMPLE_STATES].map((s) => s.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
});
