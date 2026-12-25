"use client";

import { useEffect } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { saidOf } from "@/lib/explore-data/code-view";
import { fillHtml, frameSaid, problemIn } from "@/lib/explore-data/own-html";
import { drawsRows } from "@/lib/explore-data/smart-defaults";
import { rowLimitOf } from "@/lib/explore-data/sql-builder";
import { questionOf } from "@/lib/explore-data/widget-data";
import type { FrameNews } from "@/lib/locked-frame";
import { useRbElement } from "./useCrossFilter";
import { useRbElementReady } from "./useRbElementReady";
import { useWidgetData } from "./useWidgetData";
import { WidgetBody } from "./WidgetBody";

type RbHtml = HTMLElement & { data?: unknown; params?: unknown; renderedHtml?: string | null; rowLimit?: number };

/** The HTML somebody wrote for these rows: `<rb-html>` with what the server made of it. */
export function HtmlWidget({ widgetId }: { widgetId: string }) {
  const answer = useWidgetData(widgetId);
  const widget = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId));
  const connectionId = useCanvasStore((s) => s.connectionId);
  const filterValues = useCanvasStore((s) => s.filterValues);
  const parametersConfig = useCanvasStore((s) => s.parametersConfig);
  const drawing = useCanvasStore((s) => s.htmlDrawings[widgetId]);
  // A frame keeps the mouse for itself: the widget could not be selected by a click on it, or dragged past it.
  const isInUse = useCanvasStore((s) => !s.editMode || s.selectedWidgetId === widgetId);
  const { ref, el, attach } = useRbElement();
  const ready = useRbElementReady("rb-html");
  const { result } = answer;
  const html = widget?.displayConfig.html;
  const query = questionOf(widget);
  const rowLimit = query && query.kind !== "cube" ? rowLimitOf(query, drawsRows("html", {})) : 0;
  const { rows, params, text } = drawing?.filled ?? {};
  const isFilled = text !== undefined;

  useEffect(() => fillHtml(widgetId), [widgetId, html, result, filterValues, parametersConfig, connectionId]);

  useEffect(() => {
    if (ref.current && isFilled) Object.assign(ref.current as RbHtml, { data: rows, params, renderedHtml: text, rowLimit });
  }, [ready, el, ref, isFilled, rows, params, text, rowLimit]);

  useEffect(() => {
    if (!el) return;
    const hear = (e: Event) => frameSaid(widgetId, (el as RbHtml).renderedHtml ?? null, (e as CustomEvent<FrameNews>).detail);
    el.addEventListener("drawn", hear);
    return () => el.removeEventListener("drawn", hear);
  }, [el, widgetId]);

  const problem = isFilled ? null : problemIn(drawing);
  return (
    <WidgetBody widgetId={widgetId} answer={answer} ready={ready && isFilled} problem={problem ? `The HTML does not work. ${saidOf(problem)}` : undefined}>
      {/* @ts-expect-error — custom element */}
      <rb-html ref={attach} id={`widgetViz-${widgetId}`} component-id={widgetId} style={{ display: "block", width: "100%", height: "100%", pointerEvents: isInUse ? "auto" : "none" }} />
    </WidgetBody>
  );
}
