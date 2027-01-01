// What a state's frame tells the page around it: what is really on its screen, for the shared checks to judge.
import type { ParamMeta } from "@/lib/stores/canvas-store";
import type { SeenControl, WidgetSettings } from "@/lib/explore-data/widget-contracts";

/** The rows of a widget, now and when the dashboard opened. */
export interface WidgetRows {
  title: string;
  before?: number;
  now?: number;
  error?: string;
  /** The very same ones. */
  isSame: boolean;
}

/** The filters of a dashboard as the frame has them: as the bar draws them, as they are sent, and as the code says them. */
export interface FilterReport {
  /** The filters now, after what a person changed. */
  parameters: ParamMeta[];
  /** What the bar draws each one as. */
  drawn: Record<string, string>;
  /** What the bar says is picked. */
  picked: Record<string, string>;
  /** What the widgets were asked with, as the dashboard opened and last. Null: not asked yet. */
  opened: Record<string, string> | null;
  sent: Record<string, string> | null;
  isCodeOpen: boolean;
  /** The code as it is read; null when it is wrong. */
  code: ParamMeta[] | null;
  /** The filters as the file says them that a sample ships; null while it is not read. */
  file?: ParamMeta[] | null;
  /** The words in the dialog. */
  dialog: string;
  rows: WidgetRows[];
  /** The day relative dates count from. */
  today?: string;
}

export interface FrameReport {
  stateId: string;
  /** The controls of the widget's settings; null while they are not open. */
  seen: SeenControl[] | null;
  widget: WidgetSettings;
  /** The state a person brought the widget to, told by its data (`state-now.ts`): the id of one of the states, null when none speaks of it,
   *  "waiting" until its rows are there. Undefined while nobody touched it, and when it is back as it was. */
  now?: string | null;
  /** The words on the widget. */
  words: string;
  /** How much of the panel is in sight, and how much it needs, in pixels. */
  panel: { shown: number; needed: number };
  /** Warnings and errors the browser had. */
  messages: string[];
  filters?: FilterReport;
}

const KEY = "feelsJustRight";

export const tellThePage = (report: FrameReport) => window.parent.postMessage({ [KEY]: report }, window.location.origin);

/** Calls back for each report of this state's frame; returns what stops it. */
export function onReport(stateId: string, tell: (report: FrameReport) => void): () => void {
  const hear = (e: MessageEvent) => {
    const report = e.origin === window.location.origin ? (e.data?.[KEY] as FrameReport | undefined) : undefined;
    if (report?.stateId === stateId) tell(report);
  };
  window.addEventListener("message", hear);
  return () => window.removeEventListener("message", hear);
}
