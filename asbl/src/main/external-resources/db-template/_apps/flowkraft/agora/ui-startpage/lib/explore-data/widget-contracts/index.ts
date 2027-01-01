// The contracts of the Canvas' panel: the states, and the two checks the page and the spec share. See form.ts.
import type { WidgetState } from "./form";
import { CHART_KIND_STATES } from "./chart-kind-states";
import { CHART_STATES } from "./chart-states";
import { DETAIL_STATES } from "./detail-states";
import { FILTER_STATES } from "./filter-states";
import { GAUGE_STATES } from "./gauge-states";
import { HTML_STATES } from "./html-states";
import { MAP_STATES } from "./map-states";
import { PIVOT_STATES } from "./pivot-states";
import { PROGRESS_STATES } from "./progress-states";
import { SAMPLE_STATES } from "./sample-states";
import { SANKEY_STATES } from "./sankey-states";
import { SHARED_STATES } from "./shared-states";
import { SLICER_STATES } from "./slicer-states";
import { TABLE_COLUMN_STATES, TABLE_STATES } from "./table-states";
import { TREND_STATES } from "./trend-states";
import { VALUE_STATES } from "./value-states";

export * from "./form";
export * from "./checks";
export * from "./data-tab";
export * from "./filter-checks";
export * from "./sample-states";
export * from "./settings-chain";

/** The order of a chart and of a pivot and the part of the world a map shows: nobody set them, the Canvas picked them. So they are not
 *  counted as changed, and a state is right only while the Canvas picks the same again. */
function withPicks(state: WidgetState): WidgetState {
  const { settings } = state;
  const { sort, rowOrder, colOrder } = (settings.dslConfig ?? {}) as Record<string, unknown>;
  const picked = { chartSort: sort, pivotRowOrder: rowOrder, pivotColOrder: colOrder, region: settings.region };
  return { ...state, settings: { ...settings, ...Object.fromEntries(Object.entries(picked).filter(([, value]) => value !== undefined).map(([part]) => [`_auto_${part}`, true])) } };
}

/** Every state, in the order of the page; after those of the filter the page has the filters of the samples too. */
export const WIDGET_STATES: WidgetState[] = [
  ...FILTER_STATES, ...VALUE_STATES, ...GAUGE_STATES, ...PROGRESS_STATES, ...TREND_STATES, ...CHART_STATES, ...CHART_KIND_STATES, ...TABLE_STATES, ...TABLE_COLUMN_STATES, ...PIVOT_STATES, ...DETAIL_STATES,
  ...MAP_STATES, ...SANKEY_STATES, ...HTML_STATES, ...SLICER_STATES, ...SHARED_STATES,
].map(withPicks);

/** A state by its id, for the page's address and for the spec. */
export function stateById(id: string): WidgetState {
  const state = [...WIDGET_STATES, ...SAMPLE_STATES].find((s) => s.id === id);
  if (!state) throw new Error(`No state is called "${id}". There are: ${WIDGET_STATES.map((s) => s.id).join(", ")}`);
  return state;
}
