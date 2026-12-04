import type { Dispatch, SetStateAction } from "react";
import type { Chat2DBResponse, ChatMessage } from "./types";
import { userContent } from "../hub-window/pictures";

type SetMessages = Dispatch<SetStateAction<ChatMessage[]>>;

/** One frame of Chat2DB's stream (contracts/chat2db/samples/ask-stream.txt). */
type Chat2DBFrame =
  | { type: "delta"; text?: string }
  | ({ type: "done" } & Chat2DBResponse)
  | { type: "error"; message?: string };

/** What a thrown value says. */
const messageOf = (thrown: unknown) => (thrown instanceof Error ? thrown.message : String(thrown));
const isAbort = (thrown: unknown) => thrown instanceof Error && thrown.name === "AbortError";

/** A transport streams one assistant turn: it drives the message identified by
 *  `assistantId` from "streaming" to its terminal state (done | stopped | error).
 *  Which transport is used is decided by the page (chat2db for Athena, the plain
 *  OpenAI adapter otherwise). */
export type StreamOne = (
  setMessages: SetMessages,
  assistantId: string,
  question: string,
  signal: AbortSignal,
  /** The pictures sent with the question (JPEG data: URLs), none mostly. */
  pictures: string[],
) => Promise<void>;

/** chat2db transport (Athena) — POST /api/chat2db, custom SSE frames.
 *
 *  Athena's narrative arrives as {type:"delta"} frames as she types, then one
 *  {type:"done", ...full structured result...} (executed SQL / table / chart) or
 *  {type:"error", message}. Abort (Stop) keeps whatever streamed and tags the turn "stopped". */
export async function chat2dbStreamOne(
  setMessages: SetMessages,
  assistantId: string,
  question: string,
  signal: AbortSignal,
  sendSchema: boolean,
  /** The connected database the question is about; "" asks a product question. */
  connectionId: string,
  /** Pictures with the question: Chat2DB sends them to Athena after its prompt (letta_chat2db.py user_content). */
  pictures: string[] = [],
): Promise<void> {
  let acc = "";
  try {
    const res = await fetch("/api/chat2db", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, sendSchema, connectionId, images: pictures }),
      signal,
    });

    if (!res.ok || !res.body) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, status: "error", response: { error: err.message || err.error || "Request failed" } }
            : m,
        ),
      );
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sep: number;
      while ((sep = buffer.indexOf("\n\n")) !== -1) {
        const frame = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const dataLine = frame.split("\n").find((l) => l.startsWith("data:"));
        if (!dataLine) continue;
        const payload = dataLine.slice(5).trim();
        if (payload === "[DONE]") continue;
        let ev: Chat2DBFrame;
        try {
          ev = JSON.parse(payload);
        } catch {
          continue;
        }
        if (ev.type === "delta") {
          acc += ev.text || "";
          setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, content: acc } : m)));
        } else if (ev.type === "done") {
          const result: Chat2DBResponse = Object.fromEntries(Object.entries(ev).filter(([key]) => key !== "type"));
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, status: "done", response: result } : m)),
          );
        } else if (ev.type === "error") {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, status: "error", response: { error: ev.message || "error" } } : m)),
          );
        }
      }
    }
  } catch (e) {
    if (signal.aborted || isAbort(e)) {
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, status: "stopped" } : m)));
    } else {
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, status: "error", response: { error: messageOf(e) } } : m)),
      );
    }
  }
}

/** OpenAI-adapter transport (every agent except Athena) — POST
 *  /api/openai/<slug>/v1/chat/completions, OpenAI-compatible SSE chunks. The agent is
 *  a stateful Letta agent, so each turn sends ONLY the new user message. The reply is
 *  plain markdown (no structured result); diagrams are rendered client-side from fenced
 *  blocks by the shared MarkdownCode. Errors flow through `response.error`, same as chat2db. */
export async function openaiStreamOne(
  setMessages: SetMessages,
  assistantId: string,
  question: string,
  signal: AbortSignal,
  agentSlug: string,
  /** Pictures with the question: image_url parts after its text. */
  pictures: string[] = [],
): Promise<void> {
  let acc = "";
  const patch = (m: Partial<ChatMessage>) =>
    setMessages((prev) => prev.map((x) => (x.id === assistantId ? { ...x, ...m } : x)));
  try {
    const res = await fetch(`/api/openai/${agentSlug}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Only the new message — Letta is stateful and keeps the rest of the thread.
      body: JSON.stringify({ messages: [{ role: "user", content: userContent(question, pictures) }], stream: true }),
      signal,
    });

    if (!res.ok || !res.body) {
      let msg = `Request failed (${res.status})`;
      try {
        const j = await res.json();
        msg = j?.error?.code || j?.error?.message || msg;
      } catch {
        /* keep default */
      }
      patch({ status: "error", response: { error: msg } });
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        const t = line.trim();
        if (!t.startsWith("data:")) continue;
        const payload = t.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const ev = JSON.parse(payload);
          if (ev.error) {
            patch({ status: "error", response: { error: ev.error.message || ev.error.code || "stream error" }, content: acc });
            return;
          }
          const delta = ev?.choices?.[0]?.delta?.content;
          if (delta) {
            acc += delta;
            patch({ content: acc });
          }
        } catch {
          /* ignore partial JSON across chunk boundaries */
        }
      }
    }
    patch({
      content: acc,
      status: acc.trim() ? "done" : "error",
      response: acc.trim() ? undefined : { error: "The agent returned an empty reply." },
    });
  } catch (e) {
    // Abort (Cancel) → keep whatever streamed so far and tag the turn "stopped".
    if (signal.aborted || isAbort(e)) {
      patch({ status: "stopped", content: acc });
    } else {
      patch({ status: "error", response: { error: messageOf(e) || "Connection error" }, content: acc });
    }
  }
}
