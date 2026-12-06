"use client";

/**
 * ChatAgentPage — ONE chat surface for every DataPallas agent.
 *
 * The agent pages (/chat2db, /chat2mnemo, /chat2pythia) render this component with a
 * different ChatAgentConfig; nothing else differs. The shared `useChatQueue` engine serializes
 * turns (each agent is a single stateful Letta agent) while the input never blocks, and the
 * shared renderer shows Athena's executed SQL / tables / charts AND any agent's inline
 * ```plantuml / ```html / ```svg diagrams.
 *
 * Two switches carry weight (lib/chat/agents.tsx):
 *   `config.showDbConnection` → render the DB connection bar (Athena, Mnemosyne)
 *   `config.chat2db`          → route turns through the chat2db execution engine (Athena: the only
 *                               agent whose SQL runs by itself and whose charts render server-side);
 *                               otherwise the plain OpenAI-adapter transport (`/api/openai/<slug>/…`),
 *                               and with a database connected a DB agent is told about it with each
 *                               question (lib/chat/db-context.ts): Mnemosyne tutors, never runs SQL
 *
 * The SQL panel (components/chat/SqlPanel.tsx) is closed until it is asked for: a strip at the left
 * edge opens it beside the chat, on every agent's page. It runs the person's own SQL with no agent
 * involved, on the database chosen in the connection bar above it: a DB agent's own bar (Athena,
 * Mnemosyne); on another agent's page the bar shows while the panel is open, for that choice alone.
 * The line between the panel and the chat is dragged to make the panel wider or narrower (ResizeHandle).
 *
 * A DataZeus dataset chosen in Mnemosyne's bar has "Reset to shipped data" beside Connect: after a confirm, the
 * dataset is put back as it shipped, for everyone (/api/connections/{id}/working-copy/reset), and a line says when an
 * update brought other shipped data than the learner's copy was made from.
 *
 * Up / Down in the input bring back the messages sent before, to send again as they are or changed
 * (lib/chat/useSentHistory.ts: kept in the browser per agent, shared with the Agora window's chat box).
 *
 * Pictures, as in the Agora window's chat box: pasted, dropped on the input bar or picked with its picture
 * button; shrunk, at most 4, sent with the typed message after its text (Athena's through Chat2DB).
 *
 * Every significant element carries a stable semantic #id (see the locked chat2db.screens.ts
 * contract) so the pages are e2e-automatable.
 */

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import "@/lib/chat/prism-setup";

import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputSubmit,
} from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";
import { fetchConnections, fetchSchema, fetchWorkingCopy, resetWorkingCopy, type WorkingCopyState } from "@/lib/rb-api";
import type { SchemaInfo } from "@/lib/explore-data/types";

import { markdownComponents } from "@/components/chat/MarkdownCode";
import { isTodolist, NO_TODOLIST_HERE } from "@/components/meetings/slashCommands";
import { PlantUmlDiagram } from "@/components/chat/PlantUmlDiagram";
import { HtmlIframe } from "@/components/chat/HtmlIframe";
import { AgentPromptsPanel, defaultAgentPromptsFilter } from "@/components/chat/AgentPromptsPanel";
import { usePromptsContext, withPrompt } from "@/lib/prompts/promptsOpener";
import { krokiUrl, openHtmlInBrowser, openImageInBrowser } from "@/lib/chat/kroki";
import { friendlyError, isNoAgentsError } from "@/lib/chat/errors";
import { useChatQueue } from "@/lib/chat/useChatQueue";
import { chat2dbStreamOne, openaiStreamOne, type StreamOne } from "@/lib/chat/transports";
import { CHAT_AGENTS, type ChatAgentConfig } from "@/lib/chat/agents";
import { FeedbackBar, lookOf, useFeedback } from "@/components/feedback/Feedback";
import { SqlPanel } from "@/components/chat/SqlPanel";
import { ResizeHandle } from "@/components/chat/ResizeHandle";
import { PANE, paneWidth } from "@/lib/chat/sql-panel";
import { useSentHistory } from "@/lib/chat/useSentHistory";
import { tutorTurn } from "@/lib/chat/db-context";
import type { DbConnection } from "@/lib/chat/types";
import { isDatazeusDataset, listedConnections } from "@/lib/chat/datazeus-databases";
import { MAX_PICTURES, addPictures, picturesFrom } from "@/lib/hub-window/pictures";
import { GalleryIcon } from "@/components/hub-window/ChatPanel";

/** Highlight SQL with inline styles — no CSS dependency. Used for Athena's executed-SQL
 *  segment (the `#chat-last-sql-code` block the docs spec reads). */
function highlightSQL(sql: string): string {
  const keywords = /\b(SELECT|FROM|WHERE|JOIN|LEFT|RIGHT|INNER|OUTER|CROSS|ON|AND|OR|NOT|IN|AS|ORDER|BY|GROUP|HAVING|LIMIT|OFFSET|DISTINCT|COUNT|SUM|AVG|MIN|MAX|INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|TABLE|INTO|VALUES|SET|UNION|ALL|BETWEEN|LIKE|IS|NULL|CASE|WHEN|THEN|ELSE|END|EXISTS|DESC|ASC|WITH|RECURSIVE)\b/gi;
  const strings = /('[^']*')/g;
  const numbers = /\b(\d+(?:\.\d+)?)\b/g;
  return sql
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(strings, '<span style="color:#7ec699">$1</span>')
    .replace(keywords, (m) => `<span style="color:#cc99cd">${m}</span>`)
    .replace(numbers, '<span style="color:#f08d49">$1</span>');
}

export function ChatAgentPage({ config: cfg }: { config: ChatAgentConfig }) {
  // ── Connection state (only meaningful / rendered when cfg.showDbConnection) ──
  const [connections, setConnections] = useState<DbConnection[]>(cfg.alwaysConnections ?? []);
  const [selectedCode, setSelectedCode] = useState("");
  const [connectedCode, setConnectedCode] = useState(""); // actually connected DB
  const [connStatus, setConnStatus] = useState<"idle" | "connecting" | "connected" | "error">("idle");
  const [connError, setConnError] = useState("");
  const [sendSchema, setSendSchema] = useState(true);
  // The connected database's tables, for a DB agent that is told about them with each question (not chat2db)
  const [connectedSchema, setConnectedSchema] = useState<SchemaInfo | null>(null);

  // ── Input + the messages sent before (Up/Down arrow) ──
  const [input, setInput] = useState("");
  const { keys: sentKeys, remember: rememberSent } = useSentHistory(`agent:${cfg.slug}`, setInput);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // ── Pictures waiting to go with the next message, and why some were left out ──
  const [pictures, setPictures] = useState<string[]>([]);
  const [pictureNote, setPictureNote] = useState("");
  const gallery = useRef<HTMLInputElement>(null);

  const [showClearConfirm, setShowClearConfirm] = useState(false);
  // ── A DataZeus dataset's working copy: its state for the line in the bar, and the reset's confirm ──
  const [copyState, setCopyState] = useState<WorkingCopyState | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // ── SQL panel: closed until asked for; once opened it stays mounted, so its editor keeps its text ──
  const [sqlOpen, setSqlOpen] = useState(false);
  const [sqlOpened, setSqlOpened] = useState(false);
  // its width once its handle is dragged (half the page until then)
  const [sqlWidth, setSqlWidth] = useState<number | null>(null);
  const panesRef = useRef<HTMLDivElement>(null);

  // Pick the transport: chat2db for Athena, else the OpenAI adapter, where a DB agent with a database
  // connected is sent the question with the database facts after it. Rebuilt when sendSchema or the
  // connection changes; useChatQueue reads it through a ref so the in-flight pump always uses the latest value.
  const connectedDbType = connections.find((c) => c.code === connectedCode)?.db_type ?? "";
  const streamOne = useCallback<StreamOne>(
    (setMessages, assistantId, question, signal, pictures) =>
      cfg.chat2db
        ? chat2dbStreamOne(setMessages, assistantId, question, signal, sendSchema, connectedCode, pictures)
        : openaiStreamOne(
            setMessages,
            assistantId,
            cfg.showDbConnection && connectedCode
              ? tutorTurn(question, { code: connectedCode, dbType: connectedDbType, schema: sendSchema ? connectedSchema : null })
              : question,
            signal,
            cfg.slug,
            pictures,
          ),
    [cfg.chat2db, cfg.showDbConnection, cfg.slug, sendSchema, connectedCode, connectedDbType, connectedSchema],
  );

  const { messages, setMessages, busy, enqueue, handleStop, nextId } = useChatQueue(streamOne);
  // feedback on the messages (reactions, WhisperJunk, corrections): the agent is told at its next turn (components/feedback/Feedback.tsx)
  const fbScope = `chat:${cfg.slug}`, fb = useFeedback(fbScope);
  const fbName = useCallback((k: string) => CHAT_AGENTS[k]?.name ?? k, []);

  // ── Load connections on mount (DB agents), or when the SQL panel first opens (every agent).
  //    Same source as /explore-data: the DataPallas Java REST API (includes virtual in-memory
  //    "sample" connections), after the ones the page always lists (Mnemosyne: the DataZeus datasets). ──
  const wantsConnections = cfg.showDbConnection || sqlOpened;
  const alwaysConnections = cfg.alwaysConnections;
  useEffect(() => {
    if (!wantsConnections) return;
    fetchConnections()
      .then((list) => {
        const mapped: DbConnection[] = (list || []).map((c) => ({
          code: c.connectionCode,
          name: c.connectionName,
          db_type: c.dbserver?.type || "",
          is_default: !!c.defaultConnection,
          dbserver: c.dbserver,
        }));
        setConnections(listedConnections(alwaysConnections ?? [], mapped));
        const def = mapped.find((c) => c.is_default);
        if (def) setSelectedCode((now) => now || def.code);
      })
      .catch(() => {});
  }, [wantsConnections, alwaysConnections]);

  // ── Choose a database: the connection bar and the SQL panel share this one choice ──
  const chooseDatabase = useCallback(
    (code: string) => {
      setSelectedCode(code);
      if (code !== connectedCode) {
        setConnStatus("idle");
        setConnError("");
      } else if (connectedCode) {
        setConnStatus("connected");
      }
    },
    [connectedCode],
  );

  // ── A DataZeus dataset chosen: whether an update brought other shipped data than the learner's copy ──
  const datasetChosen = !!cfg.showDbConnection && isDatazeusDataset(selectedCode);
  useEffect(() => {
    setShowResetConfirm(false);
    setCopyState(null);
    if (!datasetChosen) return;
    let current = true;
    fetchWorkingCopy(selectedCode)
      .then((state) => current && setCopyState(state))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [datasetChosen, selectedCode]);

  // ── Reset the chosen DataZeus dataset to its shipped data ──
  const handleResetDataset = useCallback(async () => {
    const code = selectedCode;
    setResetting(true);
    try {
      setCopyState(await resetWorkingCopy(code));
      // her view of the tables: the learner's own views and tables are gone
      if (code === connectedCode && !cfg.chat2db) setConnectedSchema(await fetchSchema(code));
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          role: "system",
          content: `${code} is back as it shipped: the views, tables, changed rows and temporary tables made on it are gone.`,
        },
      ]);
    } catch (e) {
      setMessages((prev) => [...prev, { id: nextId(), role: "system", content: (e as Error)?.message || "The reset failed" }]);
    } finally {
      setResetting(false);
      setShowResetConfirm(false);
    }
  }, [cfg.chat2db, selectedCode, connectedCode, setMessages, nextId]);

  // ── Connect ──
  const handleConnect = useCallback(async () => {
    if (!selectedCode) return;
    setConnStatus("connecting");
    setConnError("");
    try {
      const conn = connections.find((c) => c.code === selectedCode);
      if (cfg.chat2db) {
        const res = await fetch("/api/chat2db/connect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            connectionId: selectedCode,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setConnStatus("error");
          setConnError(data.message || "Connection failed");
          return;
        }
      } else {
        // A DB agent told about the database with each question: its tables come from DataPallas, as
        // the SQL panel's do; nothing connects to Athena's chat2db engine.
        setConnectedSchema(await fetchSchema(selectedCode));
      }
      setConnStatus("connected");
      setConnectedCode(selectedCode);
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          role: "system",
          content: `Connected to ${conn?.name || selectedCode} (${conn?.db_type || ""}). Ask me anything!`,
        },
      ]);
    } catch (e) {
      setConnStatus("error");
      setConnError((e as Error)?.message || "Connection failed");
    }
  }, [cfg.chat2db, selectedCode, connections, setMessages, nextId]);

  // ── Submit — queue the turn; the input clears but never disables ──
  const handleSubmit = useCallback(
    (msg: { text: string }) => {
      const question = msg.text.trim();
      // No DB required: with no connection, questions route to the agent as product/help
      // questions (the backend detects the missing connection for Athena).
      if (!question && !pictures.length) return;
      if (isTodolist(question)) { // a call or meeting's command: the notice, nothing sent
        setInput("");
        setMessages((prev) => [...prev, { id: nextId(), role: "system", content: NO_TODOLIST_HERE }]);
        return;
      }
      if (question) rememberSent(question);
      setInput("");
      if (inputRef.current) inputRef.current.style.height = "auto";
      enqueue(question || "(a picture)", pictures);
      setPictures([]);
      setPictureNote("");
      inputRef.current?.focus();
    },
    [enqueue, setMessages, nextId, pictures, rememberSent],
  );

  // ── Pictures: pasted in the input, dropped on the input bar, or picked with its picture button ──
  const addPicturesWaiting = (got: string[]) => {
    if (!got.length) return;
    setPictures((was) => {
      const r = addPictures(was, got);
      setPictureNote(r.dropped ? `At most ${MAX_PICTURES} pictures with a message: ${r.dropped} left out.` : "");
      return r.pictures;
    });
  };
  const picturesFromFiles = async (files: Iterable<File>) => addPicturesWaiting(await picturesFrom(files));
  const imageFiles = (files: FileList | undefined) => Array.from(files ?? []).filter((f) => f.type.startsWith("image/"));
  const onPastePictures = (e: React.ClipboardEvent) => { const f = imageFiles(e.clipboardData?.files); if (!f.length) return; e.preventDefault(); void picturesFromFiles(f); };
  const onDropPictures = (e: React.DragEvent) => { const f = imageFiles(e.dataTransfer?.files); if (!f.length) return; e.preventDefault(); void picturesFromFiles(f); };

  const handleClear = () => {
    setShowClearConfirm(false);
    if (cfg.showDbConnection && connStatus === "connected") {
      const conn = connections.find((c) => c.code === selectedCode);
      setMessages([
        { id: nextId(), role: "system", content: `Connected to ${conn?.name || selectedCode}. Ask me anything!` },
      ]);
    } else {
      setMessages([]);
    }
  };

  // ── The SQL panel's "Ask <agent>": its text goes in the chat box; nothing is sent ──
  const askAboutSql = useCallback((text: string) => {
    setInput((x) => withPrompt(x, text));
    inputRef.current?.focus();
  }, []);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    });
  };

  const isConnected = connStatus === "connected" || !!connectedCode;
  const Avatar = cfg.Avatar;
  const AvatarFull = cfg.AvatarFull;
  // Stable per-agent prompt filter — memoized so the header button doesn't refetch on re-render.
  const promptsFilter = useMemo(() => defaultAgentPromptsFilter(cfg.slug), [cfg.slug]);
  // the Prompts window (Alt+P) opens on this page's agent, and its Insert puts the prompt in the input
  usePromptsContext({ agent: cfg.slug, insert: (t) => setInput((x) => withPrompt(x, t)) });
  const placeholder = busy
    ? "Queue another question…"
    : cfg.showDbConnection
      ? isConnected
        ? cfg.placeholderConnected || cfg.placeholderIdle
        : cfg.placeholderIdle
      : cfg.placeholderIdle;

  return (
    <div className="flex h-[calc(100vh-64px)] flex-col overflow-hidden">
      {/* ====== Header ====== */}
      <div id="chat-header" className="flex-shrink-0 border-b bg-base-100 px-4 py-2 space-y-1.5">
        {/* Line 1: Brand */}
        <div className="flex items-center gap-2">
          <Avatar size={32} />
          <span className={`text-sm font-semibold ${cfg.accentClass}`}>{cfg.brandTitle}</span>
          <span className="text-xs text-base-content/60">{cfg.headerTagline}</span>
          <div className="ml-auto flex items-center gap-3">
            <AgentPromptsPanel agentName={cfg.name} agent={cfg.slug} filter={promptsFilter} />
          </div>
        </div>

        {/* Line 2: DB controls + status (DB agents — Athena, Mnemosyne); on another agent's page, only the
            database, while the SQL panel is open (it runs on this choice) */}
        {(cfg.showDbConnection || sqlOpen) && (
          <div id="chat-connection-bar" className="flex items-center gap-2 text-sm">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-4 w-4 text-base-content/60 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" /></svg>

            <select
              id="database-selector"
              value={selectedCode}
              onChange={(e) => chooseDatabase(e.target.value)}
              className="h-8 rounded-md border bg-base-100 px-2 text-sm outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="">-- Select a database --</option>
              {connections.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name} ({c.db_type})
                </option>
              ))}
            </select>

            {cfg.showDbConnection ? (
              <>
              <Button id="btn-connect-database" size="sm" onClick={handleConnect} disabled={!selectedCode || connStatus === "connecting"}>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="mr-1 h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" /></svg>
                {connStatus === "connecting" ? "Connecting..." : "Connect"}
              </Button>

              <label className="flex items-center gap-1.5 text-sm text-base-content/60">
                <input
                  id="chat-send-tables"
                  type="checkbox"
                  checked={sendSchema}
                  onChange={(e) => setSendSchema(e.target.checked)}
                  className="h-4 w-4 rounded border"
                />
                Send Tables
                <span
                  title={`Sends table names to ${cfg.name} as a quick index. Recommended for database queries. Uncheck only for chit-chat or non-database topics.`}
                  className="cursor-help text-base-content/60"
                >
                  &#9432;
                </span>
              </label>

              {datasetChosen &&
                (showResetConfirm ? (
                  <span className="flex items-center gap-1.5">
                    <span className="text-red-500">Reset {selectedCode} to the shipped data, for everyone?</span>
                    <Button id="btn-reset-dataset-confirm" size="sm" variant="destructive" onClick={handleResetDataset} disabled={resetting}>
                      {resetting ? "Resetting..." : "Yes, reset"}
                    </Button>
                    <Button id="btn-reset-dataset-cancel" size="sm" variant="outline" onClick={() => setShowResetConfirm(false)} disabled={resetting}>
                      Cancel
                    </Button>
                  </span>
                ) : (
                  <Button
                    id="btn-reset-dataset"
                    size="sm"
                    variant="ghost"
                    title="Puts this dataset back as it shipped: the views, tables, changed rows and temporary tables made on it go"
                    onClick={() => setShowResetConfirm(true)}
                  >
                    Reset to shipped data
                  </Button>
                ))}
              {datasetChosen && copyState?.shippedChanged && (
                <span id="dataset-shipped-changed" className="text-xs text-amber-600">
                  An update brought newer shipped data: Reset takes it
                </span>
              )}

              <div id="connection-status" data-state={connStatus} className="ml-auto flex items-center gap-1.5 text-sm truncate">
                {connStatus === "connected" && (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-4 w-4 text-green-500 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                    <span className="text-green-600 truncate">Connected to {connectedCode}</span>
                  </>
                )}
                {connStatus === "connecting" && <span className="text-base-content/60">Connecting...</span>}
                {connStatus === "error" && (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-4 w-4 text-red-500 shrink-0"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" /></svg>
                    <span className="text-red-600 truncate">{connError}</span>
                  </>
                )}
                {connStatus === "idle" && !connectedCode && <span className="text-base-content/60">No database connected</span>}
                {connStatus === "idle" && connectedCode && (
                  <span className="text-base-content/60 truncate">Press Connect to switch from {connectedCode}</span>
                )}
              </div>
              </>
            ) : (
              <span id="chat-sql-panel-db-note" className="ml-auto text-sm text-base-content/60">The SQL panel runs on this database</span>
            )}
          </div>
        )}
      </div>

      {/* ====== SQL panel (left, closed until asked for) beside the chat ====== */}
      <div ref={panesRef} className="flex min-h-0 flex-1">
        {sqlOpened && (
          <div
            className={sqlOpen ? `flex shrink-0 ${sqlWidth === null ? "w-1/2 min-w-[420px]" : ""}` : "hidden"}
            style={sqlWidth === null ? undefined : { width: sqlWidth }}
          >
            <SqlPanel
              agentName={cfg.name}
              connectionCode={selectedCode}
              dbType={connections.find((c) => c.code === selectedCode)?.db_type}
              onAskAgent={askAboutSql}
              onCollapse={() => setSqlOpen(false)}
            />
          </div>
        )}
        {sqlOpen && (
          <ResizeHandle
            id="sql-panel-resize"
            title="Drag to make the SQL panel wider or narrower"
            onDrag={(x) => {
              const box = panesRef.current?.getBoundingClientRect();
              if (box) setSqlWidth(paneWidth(x - box.left, PANE.sqlMin, box.width - PANE.chatMin));
            }}
          />
        )}
        {!sqlOpen && (
          <button
            id="btn-expand-sql-panel"
            type="button"
            onClick={() => { setSqlOpened(true); setSqlOpen(true); }}
            title="Show the SQL panel: run your own SQL on a database, no AI"
            className="flex w-7 shrink-0 flex-col items-center justify-center gap-2 border-r border-base-300 bg-base-200/30 text-base-content transition-colors hover:bg-base-200"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" /></svg>
            <span className="text-sm font-bold tracking-wider [writing-mode:vertical-rl]">SQL</span>
          </button>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          {/* ====== Chat area ====== */}
          <Conversation id="chat-conversation" className="flex-1">
            {/* Clear button row */}
            {messages.length > 0 && (
              <div className="flex items-center justify-end border-b px-4 py-1.5">
                {showClearConfirm ? (
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-red-500">Clear all messages?</span>
                    <Button id="btn-chat-clear-confirm" size="sm" variant="destructive" onClick={handleClear}>
                      Yes, clear
                    </Button>
                    <Button id="btn-chat-clear-cancel" size="sm" variant="outline" onClick={() => setShowClearConfirm(false)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button id="btn-chat-clear" size="sm" variant="ghost" onClick={() => setShowClearConfirm(true)}>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="mr-1 h-3.5 w-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>
                    Clear
                  </Button>
                )}
              </div>
            )}

            <ConversationContent>
              {messages.length === 0 ? (
                <ConversationEmptyState
                  id="chat-empty"
                  icon={<AvatarFull height={160} />}
                  title={cfg.emptyTitle}
                  description={cfg.emptyDescription}
                />
              ) : (
                messages.map((msg) => {
                  if (msg.role === "system") {
                    return (
                      <div key={msg.id} data-testid="chat-message" data-role="system" className="text-center text-xs text-base-content/60 py-1">
                        — {msg.content} —
                      </div>
                    );
                  }

                  if (msg.role === "user") {
                    // The latest user question carries #chat-user-last so e2e can frame the last Q+A pair.
                    const isLastUser = msg.id === messages.filter((m) => m.role === "user").at(-1)?.id;
                    const look = lookOf(fb, msg.content);
                    const sent = messages[messages.indexOf(msg) + 1]?.status !== "queued"; // still waiting to go: no feedback yet
                    return (
                      <Message key={msg.id} from="user" id={isLastUser ? "chat-user-last" : undefined} data-testid="chat-message" data-status={msg.status}>
                        <MessageContent className="ml-auto">
                          <div data-testid="chat-message-text" className={`rounded-2xl px-4 py-2.5 text-sm bg-chat-user-bg text-chat-user-fg ${look.junk ? "opacity-55 line-through" : ""}`}>
                            {look.shown}
                            {!!msg.pictures?.length && (
                              <div className="flex gap-1 mt-1.5 flex-wrap" data-testid="chat-user-pictures">
                                {msg.pictures.map((u, i) => (
                                  // eslint-disable-next-line @next/next/no-img-element -- a data: URL in the browser, nothing to optimize
                                  <img key={i} src={u} alt="sent" className="h-20 rounded border border-base-300" />
                                ))}
                              </div>
                            )}
                          </div>
                          {sent && <div className="flex justify-end"><FeedbackBar scope={fbScope} members={[cfg.slug]} nameOf={fbName} text={msg.content} who="user" testId="chat-feedback" /></div>}
                        </MessageContent>
                      </Message>
                    );
                  }

                  // Assistant message
                  const r = msg.response;
                  const isLastAssistant = messages[messages.length - 1]?.id === msg.id;
                  // Copy the raw markdown once the turn completed — or was stopped with partial content.
                  const copyText = r?.rawContent ?? (msg.status === "done" || msg.status === "stopped" ? msg.content : "");
                  return (
                    <Message key={msg.id} from="assistant" id={isLastAssistant ? "chat-assistant-last" : undefined} data-testid="chat-message" data-status={msg.status}>
                      <MessageAvatar className="h-9 w-9"><Avatar size={36} /></MessageAvatar>
                      <MessageContent>
                        <span className={`text-xs font-semibold ${cfg.accentClass}`}>{cfg.name}</span>

                        {/* Queued (waiting its turn behind an earlier question) */}
                        {msg.status === "queued" && (
                          <div
                            id={isLastAssistant ? "chat-queued-indicator" : undefined}
                            data-testid="chat-message-queued"
                            className="rounded-2xl px-4 py-2 text-xs italic bg-chat-assistant-bg text-base-content/50"
                          >
                            Queued — I&apos;ll get to this next…
                          </div>
                        )}

                        {/* Live streaming turn — #chat-thinking-indicator stays present the whole turn */}
                        {msg.status === "streaming" && (
                          <div id="chat-thinking-indicator">
                            {msg.content && (
                              <MessageResponse data-testid="chat-message-text" className="bg-chat-assistant-bg text-chat-assistant-fg">
                                <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{msg.content}</ReactMarkdown>
                              </MessageResponse>
                            )}
                            <div className={`${msg.content ? "mt-1.5 " : ""}flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm bg-chat-assistant-bg text-base-content/70`}>
                              <span className="animate-pulse font-medium">
                                {(msg.content?.includes("```") || /diagram|chart|visuali[sz]|\bplot\b|\bgraph\b/i.test(msg.content ?? ""))
                                  ? "Crunching the visualization"
                                  : "Thinking"}
                              </span>
                              <span className="flex gap-0.5">
                                <span className="animate-bounce [animation-delay:0ms]">.</span>
                                <span className="animate-bounce [animation-delay:150ms]">.</span>
                                <span className="animate-bounce [animation-delay:300ms]">.</span>
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Stopped mid-turn — show whatever streamed, tagged */}
                        {msg.status === "stopped" && (
                          <>
                            {msg.content && (
                              <MessageResponse data-testid="chat-message-text" className="bg-chat-assistant-bg text-chat-assistant-fg">
                                <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{msg.content}</ReactMarkdown>
                              </MessageResponse>
                            )}
                            <div data-testid="chat-message-stopped" className="text-xs italic text-base-content/50">Stopped</div>
                          </>
                        )}

                        {/* Error — actionable CTA when the agents aren't set up yet, else the friendly box. One id per
                            box: the newest answer's is chat-last-error, an older one's chat-error-<message id>. */}
                        {r?.error &&
                          (isNoAgentsError(r.error) ? (
                            <div id={isLastAssistant ? "chat-last-error" : `chat-error-${msg.id}`} data-testid="chat-message-error" data-kind="not-set-up" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-900">
                              <div className="text-base font-semibold">{cfg.name} isn&apos;t set up yet</div>
                              <div className="mt-1 text-amber-800">
                                The Agora sets its agents up by itself as soon as Letta Code is ready, a minute or two after the
                                Agora starts. The Agents page shows how far it got; the settings gear →{" "}
                                <span className="font-medium">Team &amp; AI Settings</span> → <span className="font-medium">AI Providers</span> is where you connect the account the agents use.
                              </div>
                              <Link
                                id="btn-open-agents-page"
                                href="/agents"
                                className="mt-3 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-700"
                              >
                                Open the Agents page
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" /></svg>
                              </Link>
                            </div>
                          ) : (
                            <div id={isLastAssistant ? "chat-last-error" : `chat-error-${msg.id}`} data-testid="chat-message-error" data-kind="error" className="rounded-2xl px-4 py-3 text-sm bg-red-50 text-red-700">
                              <div className="font-medium">{friendlyError(r.error)}</div>
                              <details className="mt-1" data-testid="chat-error-details">
                                <summary data-testid="chat-error-details-toggle" className="cursor-pointer text-xs opacity-70">Show technical details</summary>
                                <div data-testid="chat-error-details-text" className="mt-1 text-xs whitespace-pre-wrap break-words">{r.error}</div>
                              </details>
                              <div className="flex justify-end mt-2">
                                <button
                                  id={isLastAssistant ? "btn-chat-copy-error" : undefined}
                                  data-testid="chat-error-copy"
                                  onClick={() => copyToClipboard(r.error!, msg.id)}
                                  className="inline-flex items-center gap-1 rounded-md border border-red-500/30 px-2 py-1 text-xs text-red-600 transition-colors hover:bg-red-100"
                                >
                                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d="M15.666 3.888A2.25 2.25 0 0 0 13.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 0 1-.75.75H9a.75.75 0 0 1-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 0 1-2.25 2.25H6.75A2.25 2.25 0 0 1 4.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 0 1 1.927-.184" /></svg>
                                  {copiedId === msg.id ? "Copied!" : "Copy"}
                                </button>
                              </div>
                            </div>
                          ))}

                        {/* Answer body — Athena's ordered contentSegments, or a plain-markdown reply */}
                        {!r?.error && r?.contentSegments ? (
                          r.contentSegments.map((seg: { type: string; content: string }, segIdx: number) => (
                            <React.Fragment key={segIdx}>
                              {seg.type === "narrative" && (
                                <MessageResponse data-testid="chat-message-text" className="bg-chat-assistant-bg text-chat-assistant-fg">
                                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{seg.content}</ReactMarkdown>
                                </MessageResponse>
                              )}
                              {seg.type === "sql_results" && (
                                <>
                                  {r.sql && (
                                    <details id={isLastAssistant ? "chat-last-sql" : undefined} data-testid="chat-sql" className="rounded-xl bg-base-200 text-sm overflow-hidden">
                                      <summary data-testid="chat-sql-toggle" className="cursor-pointer px-4 py-2 text-xs text-base-content/60 hover:bg-base-200">
                                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="mr-1 inline h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" /></svg>
                                        Show SQL
                                      </summary>
                                      <pre className="overflow-x-auto px-4 py-3 text-xs bg-code-bg text-code-fg" style={{ margin: 0 }}>
                                        <code id={isLastAssistant ? "chat-last-sql-code" : undefined} data-testid="chat-sql-code" dangerouslySetInnerHTML={{ __html: highlightSQL(r.sql) }} />
                                      </pre>
                                    </details>
                                  )}
                                  {r.data && r.data.length > 0 && (
                                    <div id={isLastAssistant ? "chat-last-table" : undefined} data-testid="chat-table" className="overflow-x-auto rounded-xl border text-sm">
                                      <div id={isLastAssistant ? "chat-last-table-count" : undefined} data-testid="chat-table-count" data-rows={r.totalRows} className="px-3 py-1.5 text-xs text-base-content/60 border-b bg-base-200/50">
                                        {r.totalRows} row{r.totalRows !== 1 ? "s" : ""}
                                        {r.executionTimeMs ? ` · ${r.executionTimeMs.toFixed(0)} ms` : ""}
                                      </div>
                                      <table className="w-full text-left text-xs">
                                        <thead>
                                          <tr className="border-b bg-base-200/30">
                                            {Object.keys(r.data[0]).map((col) => (
                                              <th key={col} className="px-3 py-2 font-medium whitespace-nowrap">{col}</th>
                                            ))}
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {r.data.slice(0, 20).map((row, i) => (
                                            <tr key={i} className="border-b last:border-0 hover:bg-base-200/20">
                                              {Object.values(row).map((val, j) => (
                                                <td key={j} className="px-3 py-1.5 whitespace-nowrap">
                                                  {val === null ? <span className="text-base-content/60 italic">null</span> : String(val)}
                                                </td>
                                              ))}
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                      {r.data.length > 20 && (
                                        <div data-testid="chat-table-more" className="px-3 py-1.5 text-xs text-base-content/60 border-t bg-base-200/50">
                                          Showing 20 of {r.totalRows} rows
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </>
                              )}
                              {seg.type === "viz" && r.vizImage && (
                                <div id={isLastAssistant ? "chat-last-viz" : undefined} data-testid="chat-viz" className="overflow-hidden rounded-xl border">
                                  <div className="flex justify-between items-center px-3 py-1.5 text-xs text-base-content/60 border-b bg-base-200/50">
                                    <span>Visualization</span>
                                    <button
                                      id={isLastAssistant ? "btn-chat-viz-fullscreen" : undefined}
                                      data-testid="chat-viz-fullscreen"
                                      onClick={() => openImageInBrowser(r.vizImage!)}
                                      className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition-colors hover:bg-base-200"
                                    >
                                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" /></svg> View Full Screen
                                    </button>
                                  </div>
                                  <div className="p-4 bg-base-100 flex justify-center">
                                    <img src={`data:image/png;base64,${r.vizImage}`} alt="Visualization" className="max-w-full" />
                                  </div>
                                </div>
                              )}
                              {seg.type === "plantuml" && (
                                <div id={isLastAssistant ? "chat-last-plantuml" : undefined} data-testid="chat-plantuml" className="overflow-hidden rounded-xl border">
                                  <div className="flex justify-between items-center px-3 py-1.5 text-xs text-base-content/60 border-b bg-base-200/50">
                                    <span>PlantUML Diagram</span>
                                    <button
                                      id={isLastAssistant ? "btn-chat-plantuml-fullscreen" : undefined}
                                      data-testid="chat-plantuml-fullscreen"
                                      onClick={() => window.open(krokiUrl("plantuml", seg.content), "_blank")}
                                      className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition-colors hover:bg-base-200"
                                    >
                                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" /></svg> View Full Screen
                                    </button>
                                  </div>
                                  <div className="p-4 bg-base-100 flex justify-center">
                                    <PlantUmlDiagram source={seg.content} />
                                  </div>
                                </div>
                              )}
                              {seg.type === "html" && (
                                <div id={isLastAssistant ? "chat-last-html" : undefined} data-testid="chat-html">
                                  <HtmlIframe
                                    content={seg.content}
                                    label="HTML Preview"
                                    onFullScreen={() => openHtmlInBrowser(seg.content)}
                                    fullScreenButtonId={isLastAssistant ? "btn-chat-html-fullscreen" : undefined}
                                  />
                                </div>
                              )}
                            </React.Fragment>
                          ))
                        ) : !r?.error && (r?.textResponse || r?.explanation) ? (
                          <>
                            {r?.textResponse && (
                              <MessageResponse data-testid="chat-message-text" className="bg-chat-assistant-bg text-chat-assistant-fg">
                                <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{r.textResponse}</ReactMarkdown>
                              </MessageResponse>
                            )}
                            {r?.explanation && !r?.textResponse && (
                              <div data-testid="chat-message-text" className="prose prose-sm max-w-none rounded-2xl px-4 py-3 bg-chat-assistant-bg text-chat-assistant-fg">
                                <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{r.explanation}</ReactMarkdown>
                              </div>
                            )}
                          </>
                        ) : !r?.error && msg.status === "done" && msg.content ? (
                          // Plain-markdown reply (every agent except Athena). Diagrams render inline
                          // via the shared MarkdownCode (```plantuml / ```html / ```svg).
                          <MessageResponse data-testid="chat-message-text" className="bg-chat-assistant-bg text-chat-assistant-fg">
                            <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{msg.content}</ReactMarkdown>
                          </MessageResponse>
                        ) : null}

                        {/* Copy answer */}
                        {!r?.error && copyText && (
                          <div className="flex justify-end">
                            <button
                              id={isLastAssistant ? "btn-chat-copy-answer" : undefined}
                              data-testid="chat-copy-answer"
                              onClick={() => copyToClipboard(copyText, msg.id)}
                              className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs text-base-content/60 transition-colors hover:bg-base-200"
                              title={`Copy ${cfg.name}'s response`}
                            >
                              {copiedId === msg.id ? (
                                <><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg> Copied</>
                              ) : (
                                <><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor" className="h-3 w-3"><path strokeLinecap="round" strokeLinejoin="round" d="M15.666 3.888A2.25 2.25 0 0 0 13.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 0 1-.75.75H9a.75.75 0 0 1-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 0 1-2.25 2.25H6.75A2.25 2.25 0 0 1 4.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 0 1 1.927-.184" /></svg> Copy</>
                              )}
                            </button>
                          </div>
                        )}
                        {msg.status === "done" && !!msg.content && <FeedbackBar scope={fbScope} members={[cfg.slug]} nameOf={fbName} text={msg.content} who={cfg.slug} testId="chat-feedback" />}
                      </MessageContent>
                    </Message>
                  );
                })
              )}
            </ConversationContent>
          </Conversation>

          {/* ====== Input bar ====== */}
          <div className="border-t bg-base-100 px-4 py-3" onDrop={onDropPictures} onDragOver={(e) => e.preventDefault()}>
            {(pictures.length > 0 || pictureNote) && (
              <div className="mx-auto max-w-4xl pb-2">
                {pictures.length > 0 && (
                  <div id="chat-pictures" className="flex gap-2 flex-wrap pt-1">
                    {pictures.map((u, i) => (
                      <div key={i} className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL in the browser, nothing to optimize */}
                        <img src={u} alt="to send" className="h-14 rounded border border-base-300 block" />
                        <button type="button" className="btn btn-circle btn-xs absolute -top-2 -right-2" aria-label="Remove the picture" data-testid="chat-picture-remove" data-index={i} onClick={() => setPictures((p) => p.filter((_, j) => j !== i))}>✕</button>
                      </div>
                    ))}
                  </div>
                )}
                {pictureNote && <div id="chat-pictures-note" className="pt-1 text-xs text-warning">{pictureNote}</div>}
              </div>
            )}
            <PromptInput id="chat-input-form" onSubmit={handleSubmit} className="mx-auto max-w-4xl">
              <input ref={gallery} id="chat-picture-input" type="file" accept="image/*" multiple hidden
                onChange={(e) => { const f = e.target.files; e.target.value = ""; if (f) void picturesFromFiles(Array.from(f)); }} />
              <button id="btn-chat-attach-picture" type="button" onClick={() => gallery.current?.click()}
                title={`Attach a picture (or paste or drop one; at most ${MAX_PICTURES})`} aria-label="Attach a picture"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base-content/70 transition-colors hover:bg-base-200">
                <GalleryIcon />
              </button>
              <PromptInputTextarea
                id="chat-input-textarea"
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={sentKeys}
                onPaste={onPastePictures}
                placeholder={placeholder}
              />
              {busy && !input.trim() && !pictures.length ? (
                <button
                  id="btn-stop-chat"
                  type="button"
                  onClick={handleStop}
                  aria-label="Stop generating"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-error text-error-content transition-colors hover:bg-error/90"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
                    <rect x="6" y="6" width="12" height="12" rx="1.5" />
                  </svg>
                </button>
              ) : (
                <PromptInputSubmit id="btn-submit-chat" status="ready" disabled={!input.trim() && !pictures.length} />
              )}
            </PromptInput>
          </div>
        </div>
      </div>
    </div>
  );
}
