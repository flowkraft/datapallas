// What the page says of the four forms of a filter, besides the settings in the dialog: one line for each, checked by the shared checks.
import {
  barDifferences, caseOfSample, codeDifferences, drawnInWords, pickDifferences, picksInWords, valueDifferences, type WidgetState,
} from "@/lib/explore-data/widget-contracts";
import { entriesOf, type FilterEntry } from "@/lib/explore-data/filter-kinds";
import type { FilterReport, FrameReport } from "./frame-report";

export interface FilterLine {
  title: string;
  says: string;
  /** Empty: right. Null: not to be checked yet. */
  problems: string[] | null;
}

/** `isChanged`: a person changed the filters. What the bar has, what is sent and what a pick does are said of the state's own. */
export function filterLines(state: WidgetState, report: FrameReport | undefined, isChanged: boolean): FilterLine[] {
  if (!state.filters) return [];
  const is = report?.filters, own = isChanged ? undefined : is;
  const filters = state.sample && own ? caseOfSample(own.parameters) : state.filters, { parameters } = filters;
  const starts = parameters.filter((p) => filters.opensWith?.[p.id]).map((p) => `${p.id} = ${filters.opensWith![p.id]}`);
  const picks = picksInWords(filters, is?.today);
  const without = (is?.dialog ?? "").toLowerCase();
  return [
    ...(filters.dialogSays ?? []).map((words): FilterLine => ({
      title: "Design", says: `It says "${words}"`, problems: own ? (without.includes(words.toLowerCase()) ? [] : [`the dialog does not say "${words}"`]) : null,
    })),
    { title: "Code", says: "It says the same as the settings.", problems: is?.isCodeOpen ? (is.code ? codeDifferences(is.parameters, is.code) : ["the code cannot be read"]) : null },
    ...(state.sample ? [{
      title: "Code", says: `It says the same as the file the sample ships, ${state.sample.id}-report-parameters-spec.groovy.`,
      problems: own?.isCodeOpen && own.code && own.file ? codeDifferences(own.file, own.code) : null,
    }] : []),
    {
      title: "Live", says: parameters.length === 0 ? "The bar says that there is no filter." : `The bar has ${drawnInWords(filters).join(", ")}.`, problems: own ? barDifferences(filters, own.drawn) : null,
    },
    ...(parameters.length === 0 ? [] : [{
      title: "Values", says: starts.length > 0 ? `It opens with ${starts.join(", ")}.` : "It opens with nothing picked.",
      // What is picked in the bar now has to be what was sent last, whatever it is.
      problems: own ? (own.opened && own.sent ? [...valueDifferences(parameters, filters.opensWith ?? {}, own.opened), ...valueDifferences(parameters, own.picked, own.sent)] : ["the widget was not asked"]) : null,
    }]),
    ...(state.sample ? entriesOf(parameters).map((entry) => lineOfPick(entry, own)) : []),
    ...(picks.length === 0 ? [] : [{
      title: `Pick ${picks.join(", ")}`, says: "That is what is sent, and the widget follows.",
      problems: own?.sent ? pickDifferences(filters, own.sent, report!.words, own.rows.every((r) => r.isSame), own.today) : null,
    }]),
  ];
}

/** What a reader picks in a filter of a sample is theirs: it has to be sent, and a widget has to answer. */
function lineOfPick({ param, to }: FilterEntry, own: FilterReport | undefined): FilterLine {
  const ids = [param.id, ...(to ? [to.id] : [])], title = `Pick another ${param.label || param.id}`;
  const isPicked = own?.opened && own.sent && ids.some((id) => own.sent![id] !== own.opened![id]);
  if (!isPicked) return { title, says: "It is sent, and the widgets follow.", problems: null };
  const errors = own.rows.filter((r) => r.error).map((r) => `${r.title || "the widget"} has no rows: ${r.error}`);
  const sent = ids.map((id) => `${id} = ${own.sent![id] || "nothing"}`).join(", ");
  return { title, says: `Sent: ${sent}. The widgets have ${own.rows.every((r) => r.isSame) ? "the same rows as" : "other rows than"} when it opened.`, problems: errors };
}
