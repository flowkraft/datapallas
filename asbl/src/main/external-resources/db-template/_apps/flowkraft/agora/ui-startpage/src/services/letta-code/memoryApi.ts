/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server messages and SDK records are untyped JSON */
import { createAppServerClient } from "@letta-ai/letta-code/app-server-client";
import { appServerToken, appServerUrls } from "./client";
import { lifelongConversationId } from "./lifelong";

// The Agent SDK has no call for an agent's memory files, but the App Server protocol does (read_memory_file,
// write_memory_file, delete_memory_file, list_memory, memory_history, conversation_recompile, and write_memory_files, which
// the Agora's Letta Code image adds: helpers/letta-code/patches/memory-files.mjs). This talks to it directly.

type FileResponse = { success: boolean; error?: string; content?: string | null; commit_sha?: string };
type Client = ReturnType<typeof createAppServerClient>;
type HistoryResponse = { success: boolean; error?: string; commits: { sha: string; message: string; timestamp: string }[] };
export type MemoryEntry = { relative_path: string; is_system: boolean; description: string | null; content: string; size: number };

export async function withClient<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = createAppServerClient({ url: appServerUrls().ws, authToken: appServerToken(), requestTimeoutMs: 20000 });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    c.close();
  }
}

async function readOn(c: Client, agentId: string, path: string): Promise<string | null> {
  const r = await c.request<any>("read_memory_file", { agent_id: agentId, path }) as FileResponse;
  return r.success && typeof r.content === "string" ? r.content : null;
}

/** The file's text, or null when it does not exist. */
export async function readMemoryFile(agentId: string, path: string): Promise<string | null> {
  return withClient((c) => readOn(c, agentId, path));
}

/** Several files over one connection: each one's text, or null where it does not exist. */
export async function readMemoryFiles(agentId: string, paths: string[]): Promise<Record<string, string | null>> {
  return withClient(async (c) => {
    const out: Record<string, string | null> = {};
    for (const path of paths) out[path] = await readOn(c, agentId, path);
    return out;
  });
}

/**
 * Several files over one connection, written in one commit: every path is read first (null: the file does not exist), then
 * `plan` says what to write from what is there (seedPlan.ts memoryWritesAtSetup), and every write goes into one commit
 * (write_memory_files) whose message `message` makes from the writes. The paths written and the paths kept.
 */
export async function updateMemoryFiles(
  agentId: string,
  paths: string[],
  plan: (current: Map<string, string | null>) => { path: string; content: string; message: string }[],
  message: (writes: { path: string; message: string }[]) => string,
): Promise<{ written: string[]; kept: string[] }> {
  return withClient(async (c) => {
    const current = new Map<string, string | null>();
    for (const path of paths) current.set(path, await readOn(c, agentId, path));
    const writes = plan(current);
    if (writes.length) {
      const r = await c.request<any>("write_memory_files", {
        agent_id: agentId,
        files: writes.map((w) => ({ path: w.path, content: w.content })),
        commit_message: message(writes.map((w) => ({ path: w.path, message: w.message }))),
      }, { timeoutMs: 60000 }) as FileResponse;
      if (!r.success) throw new Error(`write_memory_files failed: ${r.error ?? "unknown error"}`);
    }
    const written = writes.map((w) => w.path);
    return { written, kept: paths.filter((p) => !written.includes(p)) };
  });
}

/** Writes the file into the agent's memory repository and commits it (the prompt compiles only committed files). */
export async function writeMemoryFile(agentId: string, path: string, content: string, commitMessage: string): Promise<string | undefined> {
  return withClient(async (c) => {
    const r = await c.request<any>("write_memory_file", { agent_id: agentId, path, content, commit_message: commitMessage }) as FileResponse;
    if (!r.success) throw new Error(`write_memory_file ${path} failed: ${r.error ?? "unknown error"}`);
    return r.commit_sha;
  });
}

/** Removes the file from the agent's memory repository and commits it. */
export async function deleteMemoryFile(agentId: string, path: string, commitMessage: string): Promise<void> {
  return withClient(async (c) => {
    const r = await c.request<any>("delete_memory_file", { agent_id: agentId, path, commit_message: commitMessage }) as FileResponse;
    if (!r.success) throw new Error(`delete_memory_file ${path} failed: ${r.error ?? "unknown error"}`);
  });
}

export async function memoryHistory(agentId: string, path?: string, limit = 50): Promise<HistoryResponse["commits"]> {
  return withClient(async (c) => {
    const r = await c.request<any>("memory_history", { agent_id: agentId, ...(path ? { file_path: path } : {}), limit }) as HistoryResponse;
    if (!r.success) throw new Error(`memory_history failed: ${r.error ?? "unknown error"}`);
    return r.commits;
  });
}

/** Every memory file of the agent. The App Server answers list_memory in chunks (done: false until the last one); they are collected here. */
export async function listMemory(agentId: string): Promise<MemoryEntry[]> {
  return withClient(async (c) => {
    const requestId = c.nextRequestId("list-memory");
    const entries = new Map<string, MemoryEntry>();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { off(); reject(new Error("list_memory timed out")); }, 20000);
      const off = c.onMessage((m: any) => {
        if (m?.type !== "list_memory_response" || m.request_id !== requestId) return;
        if (!m.success) { clearTimeout(timer); off(); return reject(new Error(`list_memory failed: ${m.error ?? "unknown error"}`)); }
        for (const e of m.entries ?? []) entries.set(e.relative_path, e);
        if (m.done) { clearTimeout(timer); off(); resolve(); }
      });
      c.send({ type: "list_memory", request_id: requestId, agent_id: agentId } as any);
    });
    return [...entries.values()];
  });
}

/** Compiles the agent's lifelong conversation again, so committed memory files reach its system prompt (compiled once per conversation). */
export async function recompileLifelong(agentId: string): Promise<void> {
  const conversationId = await lifelongConversationId(agentId);
  return withClient(async (c) => {
    const r = await c.request<any>("conversation_recompile", { conversation_id: conversationId, body: { agent_id: agentId } }, { timeoutMs: 60000 }) as { success: boolean; error?: string };
    if (!r.success) throw new Error(`conversation_recompile failed: ${r.error ?? "unknown error"}`);
  });
}
