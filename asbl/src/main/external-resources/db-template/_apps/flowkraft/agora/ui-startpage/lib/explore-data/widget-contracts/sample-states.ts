// The filters of the sample dashboards, one row for each dashboard, as they are shipped. They have no contract: the states of the filter itself
// say what its settings have to be (`filter-states.ts`). What is checked is that the other three forms say the same and work.
import type { ParamMeta } from "@/lib/stores/canvas-store";
import { entriesOf } from "@/lib/explore-data/filter-kinds";
import { startTexts } from "@/lib/explore-data/filter-values";
import { controlOf } from "./filter-checks";
import type { FilterCase, SampleDashboard, WidgetState } from "./form";
import samples from "./sample-filters.generated.json";

export const SAMPLE_STATES: WidgetState[] = (samples as unknown as SampleDashboard[]).map((sample) => ({
  id: `sample-${sample.id}`,
  name: sample.name,
  widget: sample.widgets[0].type,
  settings: {},
  sample,
  shows: `The filters of the sample dashboard ${sample.id}, with ${sample.widgets.length === 1 ? "a widget" : "widgets"} of it that ${sample.widgets.length === 1 ? "asks" : "ask"} with them.`,
  filters: caseOfSample(sample.parametersConfig?.parameters ?? [], sample.parametersConfig?.columns),
  visible: [], moreOptions: [], traps: [], leftOut: [],
}));

/** What the filters of a sample do when they work: the bar draws what they say, and what they start with is sent. */
export function caseOfSample(parameters: ParamMeta[], columns?: FilterCase["columns"]): FilterCase {
  const entries = entriesOf(parameters);
  return {
    parameters, columns, open: entries[0]?.param.id, draws: Object.fromEntries(entries.map(({ param }) => [param.id, controlOf(param)])), opensWith: startTexts(parameters), picks: {},
  };
}
