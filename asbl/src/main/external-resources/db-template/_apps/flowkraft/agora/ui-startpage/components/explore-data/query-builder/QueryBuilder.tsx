"use client";

import { useState } from "react";
import { useCanvasStore } from "@/lib/stores/canvas-store";
import { visualQueryOf } from "@/lib/explore-data/widget-data";
import type { Language, Side } from "@/lib/explore-data/question-sides";
import { useConnectionSchema } from "@/lib/explore-data/use-connection-schema";
import { useConnectionType } from "@/lib/explore-data/use-connection-type";
import { refForQuery, tableKey } from "@/lib/explore-data/table-ref";
import { AiHelpDialog } from "../AiHelpDialog";
import { ButtonsSetting } from "../config-panels/parts";
import { VisualQueryBuilder } from "./VisualQueryBuilder";
import { FinetuneEditor } from "./FinetuneEditor";

const TABS = [{ value: "visual", label: "Visual" }, { value: "finetune", label: "Finetune" }] as const;
const LANGUAGES: { value: Language; label: string }[] = [{ value: "sql", label: "SQL" }, { value: "script", label: "Script" }];

/**
 * The question of a widget, on two sides that say the same: Visual by clicks, Finetune in SQL or as a script. Turning from one to the
 * other is only a look (`question-sides.ts`).
 */
export function QueryBuilder({ widgetId }: { widgetId: string }) {
  const connectionId = useCanvasStore((s) => s.connectionId);
  const dataSource = useCanvasStore((s) => s.widgets.find((w) => w.id === widgetId)?.dataSource ?? null);
  // Unfinished work is where a person goes on.
  const side = useCanvasStore((s) => s.openSides[widgetId]) ?? dataSource?.draft?.language ?? dataSource?.mode ?? "visual";
  const schema = useConnectionSchema();
  const { connectionType, isRead } = useConnectionType(connectionId);
  // The language last looked at: Finetune opens in it again.
  const [language, setLanguage] = useState<Language>(side === "script" ? "script" : "sql");
  const [asksAi, setAsksAi] = useState(false);

  const open = (next: Side) => {
    if (next !== "visual") setLanguage(next);
    useCanvasStore.getState().openSide(widgetId, next);
  };

  if (!connectionId) return <Says>Pick a connection in the left panel to continue.</Says>;
  if (schema === undefined || !isRead) return <Says>Reading the tables…</Says>;
  const tab = side === "visual" ? "visual" : "finetune";
  const query = visualQueryOf(dataSource) ?? dataSource?.visualQuery;

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="How to ask" className="flex gap-0.5 rounded-lg bg-base-200/50 p-0.5">
        {TABS.map((t) => (
          <button key={t.value} id={`btnQueryTab-${t.value}`} type="button" role="tab" aria-selected={tab === t.value}
            onClick={() => { if (tab !== t.value) open(t.value === "visual" ? "visual" : dataSource?.mode === "script" ? "script" : language); }}
            className={`flex-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary/60 ${
              tab === t.value ? "bg-base-100 text-base-content shadow-sm" : "text-base-content/60 hover:text-base-content"}`}>
            {t.label}
          </button>
        ))}
      </div>
      {side !== "visual" ? (
        <>
          <ButtonsSetting id="btnQueryLanguage" label="Language" value={side} options={LANGUAGES} onChange={open} />
          <FinetuneEditor key={`${widgetId}:${side}`} widgetId={widgetId} language={side} onAiHelp={() => setAsksAi(true)} />
        </>
      ) : schema ? <VisualQueryBuilder key={widgetId} widgetId={widgetId} schema={schema} />
        : <Says>The tables of this connection could not be read. Is its database running? SQL can be written in Finetune.</Says>}
      <AiHelpDialog key={`ask-${widgetId}`} open={asksAi} onClose={() => setAsksAi(false)} mode={side === "script" ? "script" : "sql"} kind={query?.kind === "cube" ? "cube" : "table"}
        connectionType={connectionType ?? ""} tableName={query?.table && !query.from ? tableKey(refForQuery(query)) : undefined} cubeId={query?.cubeId} schema={schema ?? undefined} />
    </div>
  );
}

const Says = ({ children }: { children: string }) => <p role="status" className="rounded-md border border-dashed border-base-300 p-2 text-xs text-base-content/60">{children}</p>;
