// What the page says of the four forms of a filter, besides the settings in the dialog: one line for each, checked by the shared checks.
import {
  barDifferences, codeDifferences, drawnInWords, pickDifferences, picksInWords, valueDifferences, type WidgetState,
} from "@/lib/explore-data/widget-contracts";
import type { FrameReport } from "./frame-report";

export interface FilterLine {
  title: string;
  says: string;
  /** Empty: right. Null: not to be checked yet. */
  problems: string[] | null;
}

/** `isChanged`: a person changed the filters. What the bar has, what is sent and what a pick does are said of the state's own. */
export function filterLines({ filters }: WidgetState, report: FrameReport | undefined, isChanged: boolean): FilterLine[] {
  if (!filters) return [];
  const { parameters } = filters, is = report?.filters, own = isChanged ? undefined : is;
  const starts = parameters.filter((p) => filters.opensWith?.[p.id]).map((p) => `${p.id} = ${filters.opensWith![p.id]}`);
  const picks = picksInWords(filters, is?.today);
  const without = (is?.dialog ?? "").toLowerCase();
  return [
    ...(filters.dialogSays ?? []).map((words): FilterLine => ({
      title: "Design", says: `It says "${words}"`, problems: own ? (without.includes(words.toLowerCase()) ? [] : [`the dialog does not say "${words}"`]) : null,
    })),
    { title: "Code", says: "It says the same as the settings.", problems: is?.isCodeOpen ? (is.code ? codeDifferences(is.parameters, is.code) : ["the code cannot be read"]) : null },
    {
      title: "Live", says: parameters.length === 0 ? "The bar says that there is no filter." : `The bar has ${drawnInWords(filters).join(", ")}.`, problems: own ? barDifferences(filters, own.drawn) : null,
    },
    ...(parameters.length === 0 ? [] : [{
      title: "Values", says: starts.length > 0 ? `It opens with ${starts.join(", ")}.` : "It opens with nothing picked.",
      // What is picked in the bar now has to be what was sent last, whatever it is.
      problems: own ? (own.opened && own.sent ? [...valueDifferences(parameters, filters.opensWith ?? {}, own.opened), ...valueDifferences(parameters, own.picked, own.sent)] : ["the widget was not asked"]) : null,
    }]),
    ...(picks.length === 0 ? [] : [{
      title: `Pick ${picks.join(", ")}`, says: "That is what is sent, and the widget follows.",
      problems: own?.sent ? pickDifferences(filters, own.sent, report!.words, own.rows.every((r) => r.isSame), own.today) : null,
    }]),
  ];
}
