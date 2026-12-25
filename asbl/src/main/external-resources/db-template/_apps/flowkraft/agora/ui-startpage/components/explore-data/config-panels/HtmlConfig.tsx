"use client";

import type { WidgetDisplayConfig } from "@/lib/stores/canvas-store";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { problemIn } from "@/lib/explore-data/own-html";
import { withNone } from "@/lib/explore-data/widget-settings";
import { CodeEditor } from "./CodeEditor";
import { MoreSettings, TitleSetting } from "./WidgetHeadingConfig";

/** The HTML of a widget somebody draws themselves, with what is wrong in it under the text. */
export function HtmlConfig({ config, onChange }: { config: WidgetDisplayConfig; onChange: (config: WidgetDisplayConfig) => void }) {
  const drawing = useCanvasStore((s) => (s.selectedWidgetId ? s.htmlDrawings[s.selectedWidgetId] : undefined));
  const problem = problemIn(drawing);
  // Of a drawing that went wrong for these rows the one before may still be there, or none.
  const isAnEarlierOneSeen = drawing?.mistake ? drawing.filled !== null : drawing?.filled?.said?.stands === "earlier";
  return (
    <div id="configPanel-html" className="space-y-1.5">
      <CodeEditor id="htmlEditorInput" problemsId="htmlProblems" label="HTML" text={(config.html as string | undefined) ?? ""}
        onChange={(html) => onChange(html ? { ...config, html } : withNone(config, "html"))} problems={problem ? [problem] : []}
        meanwhile={isAnEarlierOneSeen ? "The last drawing that worked stays until then." : ""} />
      <p className="text-[11px] leading-snug text-base-content/60">
        <code>rows</code> is the data of this widget, <code>params</code> the filters of the dashboard. A script in it finds both, too.
      </p>
      <p className="text-[11px] leading-snug text-base-content/60">A script can send its rows to another address: use HTML of people you trust with them.</p>
      <TitleSetting config={config} onChange={onChange} />
      <MoreSettings config={config} onChange={onChange} isNamedByData />
    </div>
  );
}
