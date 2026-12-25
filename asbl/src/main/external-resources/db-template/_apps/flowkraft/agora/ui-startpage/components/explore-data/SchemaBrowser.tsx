"use client";

import { useEffect, useMemo, useState } from "react";
// lucide-react removed — icons replaced with inline heroicons below
import type React from "react";
// Heroicon component wrappers (used in element-type array)
const _TypeIcon = ({ className }: { className?: string }) => <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 9.75v10.125a.75.75 0 0 0 1.5 0V9.75m3.75 0V19.875a.75.75 0 0 0 1.5 0V9.75m3.75 0V19.875a.75.75 0 0 0 1.5 0V9.75M4.5 4.5h15" /></svg>;
const _MinusIcon = ({ className }: { className?: string }) => <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14" /></svg>;
const _FrameIcon = ({ className }: { className?: string }) => <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M6 20.25h12m-7.5-3v3m3-3v3m-10.125-3h17.25c.621 0 1.125-.504 1.125-1.125V4.875c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125Z" /></svg>;
const _ListFilter = ({ className }: { className?: string }) => <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={className}><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" /></svg>;
import { useCanvasStore } from "@/lib/stores/canvas-store";
import type { WidgetType } from "@/lib/stores/canvas-store";
import { fetchConnections, type CubeInfo } from "@/lib/rb-api";
import { readTables, useConnectionSchema } from "@/lib/explore-data/use-connection-schema";
import { readCubes, useCubes } from "@/lib/explore-data/use-cubes";
import type { ConnectionInfo, TableSchema } from "@/lib/explore-data/types";
import { refForTable, tableKey } from "@/lib/explore-data/table-ref";
import { getFieldKind } from "@/lib/explore-data/field-utils";
import { WIDGET_NAMES } from "./widget-names";

const NO_CUBES: CubeInfo[] = [];

// ── Props ──────────────────────────────────────────────────────────────────────

interface SchemaBrowserProps {
  /** "left-panel" = normal canvas sidebar (default). "ai-prompt" = picker mode for AI Prompt Builder. */
  mode?: "left-panel" | "ai-prompt";
  /** Called when the user clicks the collapse arrow (left-panel mode). */
  onCollapse?: () => void;

  // ── ai-prompt mode extras ──
  /** Table names that should be pre-checked (ai-prompt mode). */
  /** By `tableKey`: two schemas can have a table of the same name. */
  preselectedTableNames?: string[];
  /** Cube IDs that should be pre-checked (ai-prompt mode). */
  preselectedCubeIds?: string[];
  /** Callback when user clicks "Pick Tables" (ai-prompt mode). */
  onPick?: (selection: { tableNames: string[]; cubeIds: string[] }) => void;
  /** Label for the confirm button (default: "Pick Tables"). */
  pickButtonLabel?: string;
  /** Callback when user clicks "Close" without picking (ai-prompt mode). */
  onClose?: () => void;
}

/**
 * The id of an element both modes draw. The "Hey AI" table picker is this same browser, open in a
 * dialog while the left panel's stays on the page, so its copies carry a prefix and every id on
 * the page stays one element. Ids only one mode draws (the picker's checkboxes, the panel's
 * "Add?" buttons) keep their names.
 */
function pickerId(isPicker: boolean, id: string): string {
  return isPicker ? `aiPick-${id}` : id;
}

// ── Component ──────────────────────────────────────────────────────────────────

export function SchemaBrowser({
  mode = "left-panel",
  onCollapse,
  preselectedTableNames,
  preselectedCubeIds,
  onPick,
  pickButtonLabel = "Pick Tables",
  onClose,
}: SchemaBrowserProps) {
  const isPicker = mode === "ai-prompt";

  // ── Store (used in left-panel mode for connectionId + widget actions) ──
  const { connectionId, setConnectionId, addWidgetFromTable, addWidgetFromCube, addWidgetFromQuery, addWidget } = useCanvasStore();

  // ── Left-panel tabs ──
  const [activeTab, setActiveTab] = useState<"data" | "elements">("data");

  // ── Shared state ──
  const [connections, setConnections] = useState<ConnectionInfo[]>([]);
  const schema = useConnectionSchema();
  const loadingSchema = schema === undefined;
  const [expandedTables, setExpandedTables] = useState<Set<string>>(new Set());
  const [cubesOpen, setCubesOpen] = useState(true);
  const [tablesOpen, setTablesOpen] = useState(true);
  const [search, setSearch] = useState("");

  // ── Inline add confirmation (left-panel mode) ──
  // Tracks which item is showing "Add? Yes / No"
  // key: "table:tableName" or "cube:cubeId"
  const [pendingAdd, setPendingAdd] = useState<string | null>(null);

  // ── Selection state (ai-prompt mode) ──
  const [selectedTables, setSelectedTables] = useState<Set<string>>(
    () => new Set(preselectedTableNames || []),
  );
  const [selectedCubes, setSelectedCubes] = useState<Set<string>>(
    () => new Set(preselectedCubeIds || []),
  );

  // Active connection: always from the store (same connection as left panel)
  const activeConnectionId = connectionId;

  const cubes = useCubes(activeConnectionId) ?? NO_CUBES;

  // ── Search filtering ──
  const searchTerm = search.trim().toLowerCase();
  const filteredCubes = useMemo(
    () => (searchTerm ? cubes.filter((c) => c.name.toLowerCase().includes(searchTerm)) : cubes),
    [cubes, searchTerm],
  );
  const filteredTables = useMemo(() => {
    const all = schema?.tables ?? [];
    return searchTerm ? all.filter((t) => t.tableName.toLowerCase().includes(searchTerm)) : all;
  }, [schema, searchTerm]);

  // ── Data fetching (same for both modes) ──
  useEffect(() => {
    fetchConnections()
      .then((list) => {
        setConnections(list);
        // Auto-select default connection only in left-panel mode
        if (!isPicker) {
          const current = useCanvasStore.getState().connectionId;
          if (!current) {
            const def = list.find((c) => c.defaultConnection);
            if (def) setConnectionId(def.connectionCode);
          }
        }
      })
      .catch(() => setConnections([]));
    void readCubes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Toggle helpers ──
  const toggleExpand = (name: string) => {
    setExpandedTables((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const toggleTableCheck = (name: string) => {
    setSelectedTables((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const toggleCubeCheck = (id: string) => {
    setSelectedCubes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const totalSelected = selectedTables.size + selectedCubes.size;

  // ── Render ──
  return (
    <div className={isPicker ? "flex flex-col h-full min-h-0" : "w-64 shrink-0 border-r border-base-300 bg-(--left-panel) [--left-panel:color-mix(in_oklab,var(--color-base-200)_30%,var(--color-base-100))] flex flex-col overflow-hidden"}>

      {/* Tab bar + collapse button — left-panel mode only */}
      {!isPicker && (
        <div className="flex items-stretch border-b border-base-300 shrink-0 bg-base-200/50">
          <button
            id="btnLeftTabData"
            onClick={() => setActiveTab("data")}
            className={`flex items-center justify-center gap-1.5 flex-1 py-2.5 text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === "data"
                ? "text-primary border-primary bg-base-100"
                : "text-base-content/60 border-transparent hover:text-base-content hover:bg-base-200/50"
            }`}
          >
            {/* Heroicon: circle-stack */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" /></svg>
            Data Source
          </button>
          <button
            id="btnLeftTabElements"
            onClick={() => setActiveTab("elements")}
            className={`flex-1 py-2.5 text-[11px] font-semibold transition-colors border-b-2 ${
              activeTab === "elements"
                ? "text-primary border-primary bg-base-100"
                : "text-base-content/60 border-transparent hover:text-base-content hover:bg-base-200/50"
            }`}
          >
            UI Elements
          </button>
          <button
            id="btnCollapseLeftPanel"
            onClick={onCollapse}
            className="px-2 text-base-content/60 hover:text-base-content hover:bg-base-200 transition-colors border-b-2 border-transparent"
            title="Hide sidebar"
          >
            {/* Heroicon: chevron-left */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" /></svg>
          </button>
        </div>
      )}

      {/* Elements tab — left-panel mode */}
      {!isPicker && activeTab === "elements" && (
        <div className="p-3 space-y-1 overflow-y-auto flex-1">
          {(
            [
              { type: "text",    icon: _TypeIcon,  description: "Notes, headings, captions" },
              { type: "divider", icon: _MinusIcon, description: "Visual separator" },
              { type: "iframe",  icon: _FrameIcon, description: "Another page inside the dashboard" },
              { type: "slicer", icon: _ListFilter, description: "Picks values; filters every widget on its table" },
            ] as { type: WidgetType; icon: React.ElementType; description: string }[]
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.type}
                id={`btnAddElement-${item.type}`}
                type="button"
                onClick={() => addWidget(item.type)}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-left hover:bg-base-200 transition-colors"
              >
                <Icon className="w-4 h-4 text-base-content/60 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-base-content">{WIDGET_NAMES[item.type]}</div>
                  <div className="text-[11px] text-base-content/60 truncate">{item.description}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Data tab — left-panel mode, plus full content in ai-prompt mode */}
      {(isPicker || activeTab === "data") && (
      <div className={isPicker ? "flex-1 overflow-y-auto p-3 space-y-3" : "flex flex-1 flex-col space-y-3 overflow-y-auto scroll-pb-10 px-3 pt-3 *:shrink-0"}>
        {/* Connection picker — hidden in ai-prompt mode */}
        {!isPicker && (
          <div>
            <select
              id="selectConnection"
              value={connectionId || ""}
              onChange={(e) => setConnectionId(e.target.value || null)}
              className="w-full text-xs bg-base-100 border border-base-300 rounded-md px-2 py-1.5 text-base-content"
            >
              <option id="option-conn-none" value="">Select connection…</option>
              {connections.map((c) => (
                <option
                  id={`option-conn-${c.connectionCode}`}
                  key={c.connectionCode}
                  value={c.connectionCode}
                >
                  {c.connectionCode} ({c.dbserver?.type})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Search */}
        {activeConnectionId && !loadingSchema && (
          <div className="relative">
            {/* Heroicon: magnifying-glass */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-base-content/60 pointer-events-none"><path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" /></svg>
            <input
              id={pickerId(isPicker, "txtSchemaSearch")}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ..."
              className="w-full text-xs bg-base-100 border border-base-300 rounded-md pl-7 pr-7 py-1.5 text-base-content placeholder:text-base-content/60 focus:outline-none focus:ring-1 focus:ring-primary"
            />
            {search && (
              <button
                id={pickerId(isPicker, "btnClearSchemaSearch")}
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-base-200 text-base-content/60 hover:text-base-content"
                title="Clear search"
              >
                {/* Heroicon: x-mark */}
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
              </button>
            )}
          </div>
        )}

        {!activeConnectionId && (
          <div className="p-3 rounded-md border border-dashed border-base-300 bg-base-100/50 text-[11px] text-base-content/60">
            Pick a connection above to browse tables and cubes.
          </div>
        )}

        {activeConnectionId && loadingSchema && (
          <div className="flex items-center gap-2 text-xs text-base-content/60 py-2">
            {/* Heroicon: arrow-path */}
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3 h-3 animate-spin"><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" /></svg> Loading schema…
          </div>
        )}

        {activeConnectionId && !loadingSchema && (
          <>
            {/* Cubes group */}
            {filteredCubes.length > 0 && (
              <div>
                <button
                  id={pickerId(isPicker, "btnToggleCubesGroup")}
                  type="button"
                  onClick={() => setCubesOpen((v) => !v)}
                  className="w-full flex items-center gap-1 text-[10px] font-semibold text-base-content/60 uppercase tracking-wider mb-1 hover:text-base-content transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={`w-3 h-3 transition-transform ${cubesOpen ? "rotate-90" : ""}`}><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
                  Cubes ({filteredCubes.length}
                  {searchTerm && filteredCubes.length !== cubes.length ? ` / ${cubes.length}` : ""})
                </button>
                {cubesOpen && (
                  <div className="space-y-0.5">
                    {filteredCubes.map((cube) => {
                      const cubeKey = `cube:${cube.id}`;
                      if (isPicker) {
                        const checked = selectedCubes.has(cube.id);
                        return (
                          <label
                            key={cube.id}
                            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-xs hover:bg-base-200 transition-colors cursor-pointer ${
                              checked ? "bg-primary/5" : ""
                            }`}
                            title={cube.description}
                          >
                            <input
                              id={`chkPickCube-${cube.id}`}
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCubeCheck(cube.id)}
                              className="shrink-0 accent-primary"
                            />
                            {/* Heroicon: cube */}
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3.5 h-3.5 text-amber-500 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="m21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" /></svg>
                            <span className="truncate text-base-content">{cube.name}</span>
                          </label>
                        );
                      }
                      // left-panel mode: inline Add? Yes / No
                      const isPending = pendingAdd === cubeKey;
                      return (
                        <div key={cube.id}>
                          <button
                            id={`btnCube-${cube.id}`}
                            type="button"
                            onClick={() => {
                              if (isPending) setPendingAdd(null);
                              else setPendingAdd(cubeKey);
                            }}
                            title={cube.description}
                            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-xs hover:bg-base-200 transition-colors group"
                          >
                            {/* Heroicon: cube */}
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3.5 h-3.5 text-amber-500 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="m21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" /></svg>
                            <span className="truncate text-base-content">{cube.name}</span>
                          </button>
                          {isPending && (
                            <div className="ml-7 px-1 py-0.5 text-[11px] flex items-center gap-2">
                              <span className="text-base-content/60">Add to canvas?</span>
                              <button
                                id={`btnConfirmAddCube-${cube.id}`}
                                type="button"
                                onClick={() => {
                                  addWidgetFromCube(cube.id);
                                  setPendingAdd(null);
                                }}
                                className="font-bold text-primary hover:underline"
                              >
                                Yes
                              </button>
                              <button
                                id={`btnCancelAddCube-${cube.id}`}
                                type="button"
                                onClick={() => setPendingAdd(null)}
                                className="text-base-content hover:underline"
                              >
                                No
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tables group */}
            {filteredTables.length > 0 && (
              <div>
                <button
                  id={pickerId(isPicker, "btnToggleTablesGroup")}
                  type="button"
                  onClick={() => setTablesOpen((v) => !v)}
                  className="w-full flex items-center gap-1 text-[10px] font-semibold text-base-content/60 uppercase tracking-wider mb-1 hover:text-base-content transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={`w-3 h-3 transition-transform ${tablesOpen ? "rotate-90" : ""}`}><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
                  Tables ({filteredTables.length}
                  {searchTerm && filteredTables.length !== (schema?.tables.length ?? 0) ? ` / ${schema?.tables.length ?? 0}` : ""})
                </button>
                {tablesOpen && (
                  <div id={pickerId(isPicker, "schemaBrowserTablesList")} className="space-y-0.5">
                    {filteredTables.map((table) => {
                      // The reference this table is keyed and quoted by: its schema
                      // only when that schema is not the connection's default one, so
                      // every `main` / `public` / `dbo` table keeps the element id and
                      // the generated SQL it has today.
                      const ref = schema ? refForTable(table, schema) : { name: table.tableName };
                      const key = tableKey(ref);
                      return (
                      <TableNode
                        key={key}
                        refKey={key}
                        table={table}
                        expanded={expandedTables.has(key)}
                        onToggleExpand={() => toggleExpand(key)}
                        onPickTable={isPicker ? () => toggleTableCheck(key) : () => {
                          const pendingKey = `table:${key}`;
                          if (pendingAdd === pendingKey) setPendingAdd(null);
                          else setPendingAdd(pendingKey);
                        }}
                        mode={mode}
                        checked={isPicker ? selectedTables.has(key) : undefined}
                        isPending={!isPicker && pendingAdd === `table:${key}`}
                        onConfirmAdd={() => { addWidgetFromTable(table.tableName, ref.schema); setPendingAdd(null); }}
                        onCancelAdd={() => setPendingAdd(null)}
                      />
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {schema === null && (
              <div id={pickerId(isPicker, "schemaUnread")} className="p-3 rounded-md border border-dashed border-base-300 bg-base-100/50 text-[11px] text-base-content/60">
                The tables of this connection could not be read.{" "}
                <button id={pickerId(isPicker, "btnReadTables")} type="button" onClick={() => void readTables(activeConnectionId)} className="underline underline-offset-2 hover:text-base-content">
                  Try again
                </button>
              </div>
            )}

            {schema && schema.tables.length === 0 && cubes.length === 0 && (
              <div className="p-3 rounded-md border border-dashed border-base-300 bg-base-100/50 text-[11px] text-base-content/60">
                No tables found for this connection.
              </div>
            )}

            {/* No-match state */}
            {searchTerm &&
              filteredTables.length === 0 &&
              filteredCubes.length === 0 &&
              ((schema?.tables.length ?? 0) > 0 || cubes.length > 0) && (
                <div id={pickerId(isPicker, "schemaNoMatch")} className="p-3 rounded-md border border-dashed border-base-300 bg-base-100/50 text-[11px] text-base-content/60">
                  No tables or cubes match &ldquo;{search}&rdquo;.
                </div>
              )}
          </>
        )}

        {/* The last of the list, and always in sight: under a short one, and at the lower edge of the panel while a long one goes by behind it. */}
        {!isPicker && activeConnectionId && (
          <div className={`sticky bottom-0 z-10 -mx-3 bg-(--left-panel) px-3 pb-3 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-3 before:bg-linear-to-t before:from-(--left-panel) before:to-transparent ${loadingSchema ? "mt-auto" : ""}`}>
            <button id="btnAddFromQuery" type="button" onClick={addWidgetFromQuery} title="A new widget that shows what your query answers"
              className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-primary/60">
              {/* Heroicon: code-bracket */}
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" aria-hidden="true" className="h-3.5 w-3.5 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" /></svg>
              Write SQL or a script
            </button>
          </div>
        )}
      </div>
      )}

      {/* Footer — ai-prompt mode only */}
      {isPicker && (
        <div className="flex items-center justify-between p-3 border-t border-base-300 shrink-0">
          <span className="text-xs text-base-content/60">
            {totalSelected} item{totalSelected !== 1 ? "s" : ""} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              id="btnPickTables"
              type="button"
              onClick={() => onPick?.({
                tableNames: Array.from(selectedTables),
                cubeIds: Array.from(selectedCubes),
              })}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-primary-content hover:bg-primary/90 transition-colors"
            >
              {/* Heroicon: check */}
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3.5 h-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
              {pickButtonLabel}
            </button>
            <button
              id="btnCloseSchemaBrowser"
              type="button"
              onClick={() => onClose?.()}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-base-content/60 hover:text-base-content transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── TableNode ──────────────────────────────────────────────────────────────────

function TableNode({
  table,
  refKey,
  expanded,
  onToggleExpand,
  onPickTable,
  mode = "left-panel",
  checked,
  isPending,
  onConfirmAdd,
  onCancelAdd,
}: {
  table: TableSchema;
  /** `tableKey(ref)` — the bare table name for a table in the connection's
   *  default schema, `schema.name` for one anywhere else. Element ids key on
   *  this, so an existing `btnTable-Customers` id is unchanged and a second
   *  `Customers` in another schema gets its own id instead of a duplicate. */
  refKey: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onPickTable: () => void;
  mode?: "left-panel" | "ai-prompt";
  checked?: boolean;
  /** left-panel: whether this table is showing the inline "Add? Yes/No" */
  isPending?: boolean;
  /** Confirm add — actually add the table to canvas */
  onConfirmAdd?: () => void;
  /** Cancel — remove inline messages */
  onCancelAdd?: () => void;
}) {
  const isPicker = mode === "ai-prompt";

  return (
    <div>
      <div className={`flex items-center gap-1 px-1 py-1 rounded-md hover:bg-base-200 transition-colors group ${isPicker && checked ? "bg-primary/5" : ""}`}>
        {isPicker && (
          <input
            id={`chkPickTable-${refKey}`}
            type="checkbox"
            checked={checked ?? false}
            onChange={onPickTable}
            className="shrink-0 accent-primary"
          />
        )}
        <button
          id={pickerId(isPicker, `btnToggleTableColumns-${refKey}`)}
          type="button"
          onClick={onToggleExpand}
          className="p-0.5 text-base-content/60 hover:text-base-content"
          title={expanded ? "Collapse columns" : "Show columns"}
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className={`w-3 h-3 transition-transform ${expanded ? "rotate-90" : ""}`}><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
        </button>
        <button
          type="button"
          id={pickerId(isPicker, `btnTable-${refKey}`)}
          onClick={onPickTable}
          className="flex-1 flex items-center gap-1.5 text-left text-xs text-base-content"
          title={isPicker ? "Toggle selection" : "Click to add this table to the canvas"}
        >
          {/* Heroicon: table-cells */}
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="w-3.5 h-3.5 text-emerald-500 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="M3.375 19.5h17.25m-17.25 0a1.125 1.125 0 0 1-1.125-1.125M3.375 19.5h7.5c.621 0 1.125-.504 1.125-1.125m-9.75 0V5.625m0 12.75v-1.5c0-.621.504-1.125 1.125-1.125m18.375 2.625V5.625m0 12.75c0 .621-.504 1.125-1.125 1.125m1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125m0 3.75h-7.5A1.125 1.125 0 0 1 12 19.5m9.75-14.25c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125m19.5 0v1.5c0 .621-.504 1.125-1.125 1.125M2.25 5.625v1.5c0 .621.504 1.125 1.125 1.125m0 0h17.25m-17.25 0c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125m17.25-3.75h.008v.008h-.008v-.008Zm0 3.75h.008v.008h-.008v-.008Zm-3 3.75h.008v.008h-.008v-.008Z" /></svg>
          <span className="truncate">{table.tableName}</span>
          <span className="text-[10px] text-base-content/60 ml-auto shrink-0">({table.columns.length})</span>
        </button>
      </div>
      {/* Inline "Add to canvas?" Yes/No — left-panel mode only */}
      {isPending && (
        <div className="ml-7 px-1 py-0.5 text-[11px] flex items-center gap-2">
          <span className="text-base-content/60">Add to canvas?</span>
          <button
            type="button"
            id={`btnConfirmAdd-${refKey}`}
            onClick={onConfirmAdd}
            className="font-bold text-primary hover:underline"
          >
            Yes
          </button>
          <button
            type="button"
            id={`btnCancelAdd-${refKey}`}
            onClick={onCancelAdd}
            className="text-base-content hover:underline"
          >
            No
          </button>
        </div>
      )}
      {expanded && (
        <div className={`${isPicker ? "ml-8" : "ml-5"} pl-2 border-l border-base-300/50 space-y-0.5 py-0.5`}>
          {table.columns.map((col) => {
            const kind = getFieldKind(col);
            const dotColor = kind === "measure" ? "bg-emerald-500" : "bg-blue-500";
            return (
              <div
                id={pickerId(isPicker, `schemaColumn-${refKey}-${col.columnName}`)}
                key={col.columnName}
                className="flex items-center gap-1.5 px-1.5 py-0.5 text-[11px] text-base-content/60"
                title={`${col.columnName} (${col.typeName})`}
              >
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                <span className="truncate">{col.columnName}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
