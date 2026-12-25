"use client";

import { useState } from "react";
import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { problemIn } from "@/lib/explore-data/own-html";
import { saidOf } from "@/lib/explore-data/code-view";
import { useConnectionSchema } from "@/lib/explore-data/use-connection-schema";
import { useConnectionType } from "@/lib/explore-data/use-connection-type";
import { withNone } from "@/lib/explore-data/widget-settings";
import { AiHelpDialog } from "../AiHelpDialog";
import { CodeEditor } from "./CodeEditor";
import { HeyAiButton, ShowExample } from "./HeyAi";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

/** The HTML of a widget somebody draws themselves, with what is wrong in it under the text. */
export function HtmlConfig({ config, onChange }: { config: WidgetDisplayConfig; onChange: (config: WidgetDisplayConfig) => void }) {
  const drawing = useCanvasStore((s) => (s.selectedWidgetId ? s.htmlDrawings[s.selectedWidgetId] : undefined));
  const html = (config.html as string | undefined) ?? "";
  const problem = problemIn(drawing);
  // Of a drawing that went wrong for these rows the one before may still be there, or none.
  const isAnEarlierOneSeen = drawing?.mistake ? drawing.filled !== null : drawing?.filled?.said?.stands === "earlier";
  return (
    <div id="configPanel-html" className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs text-base-content/60">HTML</span>
        <ShowExample id="btnShowHtmlExample" componentType="html" />
      </div>
      <CodeEditor id="htmlEditorInput" problemsId="htmlProblems" label="HTML" text={html}
        onChange={(typed) => onChange(typed ? { ...config, html: typed } : withNone(config, "html"))} problems={problem ? [problem] : []}
        meanwhile={isAnEarlierOneSeen ? "The last drawing that worked stays until then." : ""} />
      <AskAi html={html} mistake={problem ? saidOf(problem) : ""} params={drawing?.filled?.params} />
      <p className="text-[11px] leading-snug text-base-content/60">
        <code>rows</code> is the data of this widget, <code>params</code> the filters of the dashboard. A script in it finds both, too.
      </p>
      <p className="text-[11px] leading-snug text-base-content/60">A script can send its rows to another address: use HTML of people you trust with them.</p>
      <TitleSetting config={config} onChange={onChange} />
      <MoreSettings config={config} onChange={onChange} isNamedByData />
    </div>
  );
}

const NO_ROWS: Record<string, unknown>[] = [];

/** The prompt for the HTML, with what the widget has now. A widget without data gets one for its SQL as well. */
function AskAi({ html, mistake, params }: { html: string; mistake: string; params?: Record<string, unknown> }) {
  const [isOpen, setIsOpen] = useState(false);
  const columns = useCanvasStore((s) => s.widgets.find((w) => w.id === s.selectedWidgetId)?.columns) ?? [];
  const rows = useCanvasStore((s) => (s.selectedWidgetId ? s.queryResults[s.selectedWidgetId]?.result?.data : undefined)) ?? NO_ROWS;
  const filters = useCanvasStore((s) => s.parametersConfig.parameters);
  const { connectionType } = useConnectionType(useCanvasStore((s) => s.connectionId));
  const schema = useConnectionSchema();
  return (
    <>
      <HeyAiButton id="btnAiHelpHtml" onClick={() => setIsOpen(true)} />
      <AiHelpDialog open={isOpen} onClose={() => setIsOpen(false)} mode="html" kind="table" connectionType={connectionType ?? ""} schema={schema ?? undefined}
        ownHtml={{ columns, rows, filters, params, html, mistake }} />
    </>
  );
}
