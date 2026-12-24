// What a state's frame tells the page around it: what is really on its screen, for the shared checks to judge.
import type { SeenControl, WidgetSettings } from "@/lib/explore-data/widget-contracts";

export interface FrameReport {
  stateId: string;
  /** The controls of the widget's settings; null while they are not open. */
  seen: SeenControl[] | null;
  widget: WidgetSettings;
  /** The words on the widget. */
  words: string;
  /** How much of the panel is in sight, and how much it needs, in pixels. */
  panel: { shown: number; needed: number };
  /** Warnings and errors the browser had. */
  messages: string[];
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
