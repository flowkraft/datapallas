"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useEscape } from "@/lib/hooks/use-escape";
import { persistedStateOf, useCanvasStore } from "@/lib/stores/canvas-store";
import { usePublishStatusStore, publishSignature, rememberPublished } from "@/lib/stores/publish-status-store";
import { whatKeepsFromPublishing, type PublishStop } from "@/lib/explore-data/publish-check";
import { asPublished } from "@/lib/explore-data/widget-request";
import { drawsData } from "@/lib/explore-data/widget-settings";
import { cubeSqlAnswered, ensureConnectionTypeLoaded, ensureDataTodayLoaded, updateCanvas } from "@/lib/rb-api";
import { saveDashboardToDataPallas } from "@/lib/rb-api";

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
}

export function ExportDialog({ open, onClose }: ExportDialogProps) {
  const state = useCanvasStore();

  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ success: boolean; dashboardUrl?: string; error?: string; at?: PublishStop } | null>(null);

  useEffect(() => {
    if (open) { setResult(null); setSaving(false); }
  }, [open]);

  const isOverride = !!state.exportedReportCode;

  const hasWidgets = state.widgets.some((w) => drawsData(w.type));

  const handleSave = async () => {
    if (!state.connectionId || !hasWidgets) return;
    setSaving(true);
    setResult(null);

    const stop = await whatKeepsFromPublishing();
    if (stop) {
      setResult({ success: false, error: stop.says, at: stop });
      setSaving(false);
      return;
    }
    // A cube widget takes a new selection only with its SQL, from the server: the canvas is read once every
    // selection asked for has it, or the filter the author has just applied is not published.
    await cubeSqlAnswered();
    // SQL is written for the database, and a relative date counts from the data's today: both are known before any is written.
    await Promise.all([ensureConnectionTypeLoaded(state.connectionId), ensureDataTodayLoaded(state.connectionId)]);
    const canvas = useCanvasStore.getState();
    // The canvas is saved with it here, not through the store: the autosave comes a moment later, and the server reads it now.
    const patchedWidgets = canvas.widgets.map((w) => asPublished(canvas, w));
    const persistedState = persistedStateOf(patchedWidgets, canvas.parametersConfig, canvas.dashboardSettings);
    try {
      await updateCanvas(canvas.id, { state: persistedState });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setResult({ success: false, error: `The canvas could not be saved, so it was not published: ${msg}` });
      setSaving(false);
      return;
    }

    const res = await saveDashboardToDataPallas(canvas.id);
    const { widgetId, at, error = "" } = res;
    const refused = canvas.widgets.find((w) => w.id === widgetId);
    setResult(refused ? { ...res, at: { widgetId: refused.id, at: at === "code" ? (refused.type === "html" ? "display" : at) : refused.dataSource?.mode ?? "data", says: error } } : { ...res, at: undefined });
    setSaving(false);
    if (res.success) {
      canvas.setExportedReportCode(res.reportId);
      // Mark the canvas clean wrt publishing — subsequent edits will flip it
      // back to dirty via usePublishDirty. Autosave is unaffected.
      usePublishStatusStore.getState().markClean();
      rememberPublished(canvas.id, publishSignature(canvas.name, canvas.connectionId || null, persistedState));
    }
  };

  const show = ({ widgetId, at }: PublishStop) => {
    const { selectWidget, openSide, openPanel, openCode } = useCanvasStore.getState();
    selectWidget(widgetId);
    if (at === "data" || at === "display") openPanel(at); else if (at === "code") openCode(widgetId, true); else openSide(widgetId, at);
    onClose();
  };

  useEscape(open, onClose);
  if (!open) return null;

  return createPortal(
    <>
      {/* Backdrop */}
      <div id="overlayExportDialog" className="fixed inset-0 z-50 bg-black/50" onClick={onClose} />

      {/* Dialog */}
      {/* The wrapper lets clicks through to the backdrop; only the dialog itself takes them. */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div id="dlgExportDialog" role="dialog" aria-modal="true" aria-label="Publish dashboard" className="pointer-events-auto bg-base-100 border border-base-300 rounded-xl shadow-xl w-full max-w-sm flex flex-col" onClick={(e) => e.stopPropagation()}>
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-base-300">
            <h2 className="font-sans! tracking-normal! text-base font-semibold text-base-content">
              Publish dashboard
            </h2>
            <button id="btnCloseExportDialog" onClick={onClose} className="p-1 rounded-md text-base-content/60 hover:bg-base-200">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
            </button>
          </div>

          {/* Body */}
          <div className="px-5 py-4 space-y-3">

            {!result?.success && (
              <p className="text-sm text-base-content">
                {isOverride
                  ? <><span className="font-semibold">&ldquo;{state.name}&rdquo;</span> is published already. This puts what is on the canvas now in its place, also where its files were changed by hand. Its address stays the same.</>
                  : <><span className="font-semibold">&ldquo;{state.name}&rdquo;</span> gets a page of its own, for the people you share it with.</>
                }
              </p>
            )}

            {!state.connectionId && (
              <p id="publishWarnNoConnection" className="text-xs text-warning bg-warning/10 border border-warning/20 rounded-md px-3 py-2">
                Pick a connection in the left panel (Data Source) first
              </p>
            )}
            {!hasWidgets && (
              <p id="publishWarnNoDataWidget" className="text-xs text-warning bg-warning/10 border border-warning/20 rounded-md px-3 py-2">
                Add at least one data widget first
              </p>
            )}

            {result?.success && (
              <div id="publishSuccess" className="flex items-center gap-2 text-xs text-success bg-success/10 border border-success/20 rounded-md px-3 py-2">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                <div>
                  Published.{" "}
                  <a id="lnkViewPublishedDashboard" href={result.dashboardUrl} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-success underline">
                    Open the dashboard <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" /></svg>
                  </a>
                </div>
              </div>
            )}
            {result && !result.success && (
              <p id="publishError" className="wrap-break-word text-xs text-error bg-error/10 border border-error/20 rounded-md px-3 py-2">
                {result.error}
                {result.at && <>{" "}<button id="btnPublishShowWidget" type="button" onClick={() => show(result.at!)} className="underline underline-offset-2">Show it</button></>}
              </p>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-base-300">
            {result?.success ? (
              <button
                id="btnPublishClose"
                onClick={onClose}
                className="px-4 py-1.5 rounded-md text-xs font-medium bg-primary text-primary-content hover:bg-primary/90 transition-colors"
              >
                Close
              </button>
            ) : (
              <>
                <button
                  id="btnPublishCancel"
                  onClick={onClose}
                  className="px-4 py-1.5 rounded-md text-xs font-medium border border-base-300 text-base-content hover:bg-base-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  id="btnPublishConfirm"
                  onClick={handleSave}
                  disabled={saving || !state.connectionId || !hasWidgets}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-medium bg-primary text-primary-content hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {saving ? (
                    <><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3.5 h-3.5 animate-spin"><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" /></svg>Publishing…</>
                  ) : (
                    "Publish"
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </>,
    document.body
  );
}
