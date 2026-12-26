"use client";

import { useMemo, type ReactNode } from "react";
import { useCanvasStore, type Widget } from "@/lib/stores/canvas-store";
import { goneOf, takeOut } from "@/lib/explore-data/question-clicks";
import { isUnanswered } from "@/lib/explore-data/question-error";
import { tryAgain } from "@/lib/explore-data/question-run";
import type { Side } from "@/lib/explore-data/question-sides";
import { saysGone } from "@/lib/explore-data/question-steps";
import { useLasting } from "@/lib/explore-data/use-lasting";
import { factsOf, visualQueryOf } from "@/lib/explore-data/widget-data";
import { narrowedBy } from "@/lib/explore-data/widget-request";
import { pickedAgain, problemOf, type Problem } from "@/lib/explore-data/widget-settings";
import { FirstQuestion } from "./FirstQuestion";
import type { useWidgetData } from "./useWidgetData";

interface WidgetBodyProps {
  widgetId: string;
  answer: ReturnType<typeof useWidgetData>;
  /** False while the web component that draws the widget is being loaded. */
  ready: boolean;
  /** Why these rows cannot be drawn, in words for the person who built the widget. */
  problem?: string;
  children: ReactNode;
}

/**
 * What a widget with data shows, whatever its type: that it is waiting, why it cannot be drawn, or its drawing. While newer rows
 * are on their way the drawing stays, with a small sign that they are.
 */
export function WidgetBody({ widgetId, answer, ready, problem, children }: WidgetBodyProps) {
  const { result, error } = answer;
  const trial = useCanvasStore((s) => s.trials[widgetId]);
  const openSide = useCanvasStore((s) => s.openSides[widgetId]);
  const loading = answer.loading || Boolean(trial?.isRunning);
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const facts = useMemo(() => (widget ? factsOf(widget, result) : null), [widget, result]);
  const why = result?.data.length ? (widget && problemOf(widget.type, widget.displayConfig, facts)) ?? (problem ? { says: problem } : null) : null;
  // The rows may still be those of the question before: what this one lacks is known when it is answered.
  const isWaiting = loading && (!result || (why !== null && !why.asks));
  const isSlow = useLasting(isWaiting, SLOW);
  if (error && widget) return <Failed widget={widget} error={error} />;
  if (isWaiting) {
    return (
      <Waiting id={`widgetLoading-${widgetId}`}>
        {isSlow && <p id={`widgetSlow-${widgetId}`}>Still waiting for the database. The rest of the canvas works meanwhile.</p>}
      </Waiting>
    );
  }
  if (!result) return <Note id={`widgetAsksNothing-${widgetId}`}>{widget ? askFor(widget, openSide, Boolean(trial?.error)) : ""}</Note>;
  if (result.data.length === 0) return <NoRows widgetId={widgetId} widget={widget} />;
  if (widget && facts && why?.asks) return <FirstQuestion widget={widget} facts={facts} />;
  if (widget && why) return <Needs widget={widget} why={why} />;
  if (!ready) return <Waiting />;
  return (
    <div className="relative h-full">
      {children}
      {loading && (
        <div id={`widgetLoading-${widgetId}`} className="absolute top-1 right-1 pointer-events-none">
          <Turning className="w-3.5 h-3.5" />
        </div>
      )}
    </div>
  );
}

/** Most answers are there long before. */
const SLOW = 5000;

/** What a widget without a question waits for, on the side of it that is open. `hasFailed`: the last try at what is typed. */
const askFor = ({ dataSource, type }: Widget, openSide: Side | undefined, hasFailed: boolean): string => {
  if (!dataSource || dataSource.mode === "visual") return type === "slicer" ? "Pick a table and a column in the panel on the right." : "Pick what to show in the panel on the right.";
  const typed = dataSource.draft?.text.trim() ? dataSource.draft : undefined;
  if (!typed && openSide === "visual") return "Pick what to show in the panel on the right.";
  const what = (typed?.language ?? openSide ?? dataSource.mode) === "script" ? "script" : "SQL";
  if (!typed) return `Write your ${what} in the panel on the right. The result is shown here.`;
  return hasFailed ? `Your ${what} does not work yet. The panel on the right says why.` : `Your ${what} has not run yet. Run it in the panel on the right.`;
};

const SIDES: Record<Side, { failed: string; open: string }> = {
  visual: { failed: "This question does not work.", open: "Open the question" },
  sql: { failed: "This SQL does not work.", open: "Open the SQL" },
  script: { failed: "This script does not work.", open: "Open the script" },
};

/** The question of the widget, in the panel on the right. */
function OpenQuestion({ widget }: { widget: Widget }) {
  const side = widget.dataSource?.mode ?? "visual";
  const open = () => { const { selectWidget, openSide } = useCanvasStore.getState(); selectWidget(widget.id); openSide(widget.id, side); };
  return <button id={`btnOpenQuestion-${widget.id}`} type="button" onClick={open} className={WAY_OUT}>{SIDES[side].open}</button>;
}

/** There is no answer: why, and what can be done about it from here. */
function Failed({ widget, error }: { widget: Widget; error: string }) {
  const editMode = useCanvasStore((s) => s.editMode);
  const schema = useCanvasStore((s) => s.schema);
  const connectionId = useCanvasStore((s) => s.connectionId);
  const gone = useMemo(() => goneOf({ connectionId, schema }, widget), [connectionId, schema, widget]);
  // "The database did not answer." says it all, the rest is for whoever looks after it.
  const unanswered = isUnanswered(error), end = error.indexOf(".") + 1;
  const [what, why] = gone ? [saysGone(gone)] : unanswered ? [error.slice(0, end), error.slice(end).trim()] : [SIDES[widget.dataSource?.mode ?? "visual"].failed, error];
  // What a database says after its first paragraph points into the text of the query: that stands with the query, in the panel.
  const inShort = why?.split(/\n\s*\n|\nLINE /)[0];
  return (
    <div id={`widgetError-${widget.id}`} role="alert" className="h-full w-full overflow-auto text-center text-xs">
      <div className="flex min-h-full flex-col items-center justify-center gap-1.5 p-1">
        <p className="font-medium text-error">{what}</p>
        {why && <p title={why} className="line-clamp-3 max-w-md whitespace-pre-line break-words text-base-content/70">{inShort}</p>}
        <div className="flex flex-wrap justify-center gap-1">
          {editMode && gone?.canGo && (
            <button id={`btnTakeOut-${widget.id}`} type="button" onClick={() => takeOut(widget.id, gone.columns)} className={WAY_OUT}>Take {gone.columns.length > 1 ? "them" : "it"} out</button>
          )}
          {editMode && !unanswered && <OpenQuestion widget={widget} />}
          {!gone && <button id={`btnTryAgain-${widget.id}`} type="button" onClick={() => void tryAgain(widget.id)} className={WAY_OUT}>Try again</button>}
        </div>
      </div>
    </div>
  );
}

/** The question works and has no answer: what may be the reason, and where to change it. */
function NoRows({ widgetId, widget }: { widgetId: string; widget?: Widget }) {
  const editMode = useCanvasStore((s) => s.editMode);
  const by = widget ? narrowedBy(useCanvasStore.getState(), widget) : null;
  const table = visualQueryOf(widget?.dataSource)?.table;
  const why = by === "picks" ? "Nothing matches what is picked in the filters."
    : !editMode ? "" : by === "conditions" ? "Nothing meets its conditions." : table ? `The table “${table}” is empty.` : "";
  return (
    <Note id={`widgetEmpty-${widgetId}`}>
      <div className="space-y-2">
        <p>No rows to show.{why && ` ${why}`}</p>
        {editMode && widget && by === "conditions" && <OpenQuestion widget={widget} />}
      </div>
    </Note>
  );
}

const WAY_OUT = "rounded-md border border-base-300 bg-base-100 px-2 py-1 text-xs font-medium text-base-content hover:bg-base-200";

/** Why the widget draws nothing, and the way out of it one click away: the setting that is missing, or the type that would show
 *  its data. What a person picked is never changed behind their back. */
function Needs({ widget, why: { says, instead, or, fix } }: { widget: Widget; why: Problem }) {
  const { pickWidgetType, updateWidgetDisplayConfig } = useCanvasStore.getState();
  return (
    <Note id={`widgetNeeds-${widget.id}`}>
      <div className="space-y-2">
        <p>{says}</p>
        {fix && (
          <button id={`btnFix-${widget.id}`} type="button" onClick={() => updateWidgetDisplayConfig(widget.id, fix.settings)} className={WAY_OUT}>
            {fix.called}
          </button>
        )}
        {instead && (
          <button
            id={`btnShowAs-${widget.id}`} type="button"
            onClick={() => (instead.type === widget.type
              // The type is right, its kind is not: the data picks the kind again.
              ? updateWidgetDisplayConfig(widget.id, pickedAgain(widget.displayConfig, "chartType"))
              : pickWidgetType(widget.id, instead.type))}
            className={WAY_OUT}
          >
            Show it as a {instead.called}
          </button>
        )}
        {or && (
          <button id={`btnShowAlsoAs-${widget.id}`} type="button" onClick={() => pickWidgetType(widget.id, or.type)} className={`ml-2 ${WAY_OUT}`}>
            Show it as a {or.called}
          </button>
        )}
      </div>
    </Note>
  );
}

function Note({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <div id={id} className="flex items-center justify-center h-full p-3 text-center text-xs text-base-content/60">{children}</div>
  );
}

function Waiting({ id, children }: { id?: string; children?: ReactNode }) {
  return (
    <div id={id} role="status" className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center text-xs text-base-content/60"><Turning className="w-5 h-5" />{children}</div>
  );
}

/** Heroicon: arrow-path */
function Turning({ className }: { className: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={`${className} animate-spin text-base-content/60`}><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" /></svg>
  );
}
