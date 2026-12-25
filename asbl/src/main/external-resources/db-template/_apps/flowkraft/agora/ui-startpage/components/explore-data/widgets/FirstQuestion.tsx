"use client";

import { useCanvasStore, type Widget, type WidgetType } from "@/lib/stores/canvas-store";
import { chartTypeOf, firstQuestion } from "@/lib/explore-data/smart-defaults";
import { ask } from "@/lib/explore-data/question-clicks";
import { ANSWER_TABLE } from "@/lib/explore-data/question-sides";
import type { WidgetFacts } from "@/lib/explore-data/widget-data";
import { isTile } from "@/lib/explore-data/widget-settings";
import { WidgetSuggestion } from "./WidgetSuggestion";

/** What each type draws, for a person who has only dropped a table so far. */
const DRAWS: Partial<Record<WidgetType, string>> = {
  chart: "A chart draws a number per group: orders per month, sales per country.",
  trend: "A trend follows one number over time: orders per month.",
  map: "This map colors each place by a number: orders per country.",
  pivot: "A pivot puts a number where two groups meet: orders by channel and status, sales by country and month.",
  sankey: "A sankey shows how much goes from one group to another: visits from each country to each page.",
};
const HEAT = "There are more rows than a heat map reads one by one. It can ask the database how many there are at each place.";
const COUNTS = "It shows one number: how many rows there are, or a sum or an average.";

/** A widget that lists the rows of a table and is to show an answer: it offers a first question about them. */
export function FirstQuestion({ widget, facts }: { widget: Widget; facts: WidgetFacts }) {
  const connectionId = useCanvasStore((s) => s.connectionId);
  const question = widget.dataSource;
  const query = question?.visualQuery;
  if (!question || !query) return null;

  const askFirst = async () => {
    if (!connectionId) throw new Error("The canvas has no connection yet.");
    const visualQuery = await firstQuestion(widget.type, connectionId, query, facts, chartTypeOf(widget.displayConfig), widget.displayConfig.mapType as string | undefined);
    // The answer to a question that is no longer asked is not put over the new one.
    if (useCanvasStore.getState().widgets.find((w) => w.id === widget.id)?.dataSource !== question) return;
    ask(widget.id, visualQuery);
  };
  const draws = widget.type === "map" && widget.displayConfig.mapType === "grid" ? HEAT : DRAWS[widget.type];
  return (
    <WidgetSuggestion
      title={`${query.table === ANSWER_TABLE ? "The SQL query result" : query.table} is not summarized yet`} button={draws ? "Summarize it for me" : "Count the rows"}
      buttonId={`btnAutoSummarize-${widget.id}`} inTile={isTile(widget.type)} onAccept={askFirst}
    >
      {`${draws ?? COUNTS} Take a first one, or make your own in the Data tab.`}
    </WidgetSuggestion>
  );
}
