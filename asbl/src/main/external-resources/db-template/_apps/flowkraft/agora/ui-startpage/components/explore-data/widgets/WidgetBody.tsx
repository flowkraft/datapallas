"use client";

import type { ReactNode } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { whatIsMissing } from "@/lib/explore-data/widget-settings";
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
  const { result, loading, error } = answer;
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  if (error) {
    return (
      <div id={`widgetError-${widgetId}`} className="text-xs text-error p-2 overflow-hidden">
        Query error: {error.split("\n")[0].slice(0, 200)}
      </div>
    );
  }
  if (loading && !result) return <Waiting id={`widgetLoading-${widgetId}`} />;
  if (!result) return <Note>Pick what to show in the panel on the right.</Note>;
  if (result.data.length === 0) return <Note id={`widgetEmpty-${widgetId}`}>No rows to show.</Note>;
  const why = (widget && whatIsMissing(widget.type, widget.displayConfig, widget.columns)) ?? problem;
  if (why) return <Note id={`widgetNeeds-${widgetId}`}>{why}</Note>;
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

function Note({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <div id={id} className="flex items-center justify-center h-full p-3 text-center text-xs text-base-content/60">{children}</div>
  );
}

function Waiting({ id }: { id?: string }) {
  return <div id={id} className="flex items-center justify-center h-full"><Turning className="w-5 h-5" /></div>;
}

/** Heroicon: arrow-path */
function Turning({ className }: { className: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={`${className} animate-spin text-base-content/60`}><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" /></svg>
  );
}
