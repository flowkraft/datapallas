/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's App Server records are untyped JSON */
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listAgentDefs } from "../../agents-lc/registry";
import { listAppServerAgents } from "./client";
import { hubDataDir } from "./seeds";

/*
 * Letta Code's data folder as the hub sees it: the datapallas-agora-lc-data volume, mounted at LETTA_DATA_DIR for Agents Events & Debug.
 * The hub's user may read and write only the conversations, the agent records and each agent's memory repository, transcripts and
 * saved tool outputs there (helpers/letta-code/patches/agent-perms.sh). A conversation's folder is the base64url of
 * "conversation:<id>"; its transcript is messages.jsonl, one JSON row per message or compaction, each naming its parent row.
 * The App Server reads a transcript again when it changes on disk. What the hub removes is first copied into its own data folder.
 */
export const lettaDataDir = () => process.env.LETTA_DATA_DIR || "/letta-data";
const backendDir = () => join(lettaDataDir(), "lc-local-backend");
export const conversationsDir = () => join(backendDir(), "conversations");
export const conversationDir = (conversationId: string) => join(conversationsDir(), Buffer.from(`conversation:${conversationId}`).toString("base64url"));
export const transcriptFile = (conversationId: string) => join(conversationDir(conversationId), "messages.jsonl");
export const agentRecordsDir = () => join(backendDir(), "agents");
export const memoryRepoDir = (agentId: string) => join(backendDir(), "memfs", agentId, "memory");
export const agentTranscriptsDir = (agentId: string) => join(lettaDataDir(), "transcripts", agentId);
/** The long tool outputs Letta Code saved for the agent (cut from the conversation; the agent reads the rest by path). */
export const toolOutputsDir = (key: string) => join(lettaDataDir(), "projects", `agents-hq_office-${key}`, "agent-tools");
/** The hub's copies of what it removed (the history is not in git: these are the only way back), in the hub's own data folder. */
export const historyBackupsDir = (agentId: string) => join(hubDataDir(), "history-backups", agentId);
export const lettaDataMounted = () => existsSync(backendDir());

/** Written whole, then renamed: Letta Code never reads half a file, and a file the hub may not overwrite can still be replaced. */
export function writeAtomic(file: string, text: string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

export const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");
export const backupsFolder = (agentId: string, sub = "") => { const d = join(historyBackupsDir(agentId), sub); mkdirSync(d, { recursive: true }); return d; };

const G = globalThis as any;
type Known = { at: number; agents: any[] };

/**
 * The App Server's agents, kept a few seconds: the debug view asks every 2 s for all six. The hub's agents are those named like a
 * registry key; a helper agent (role:subagent) is never one of them.
 */
export async function appServerAgentsCached(maxAgeMs = 10_000): Promise<any[]> {
  const k: Known | undefined = G.__lcAgentsKnown;
  if (k && Date.now() - k.at < maxAgeMs) return k.agents;
  G.__lcAgentsPending ??= listAppServerAgents()
    .then((agents) => { G.__lcAgentsKnown = { at: Date.now(), agents }; return agents; })
    .finally(() => { G.__lcAgentsPending = null; });
  return G.__lcAgentsPending;
}

/** The registry agent's record on the App Server (by name), or undefined. */
export async function agentRecordOf(key: string, maxAgeMs?: number): Promise<any | undefined> {
  return (await appServerAgentsCached(maxAgeMs)).find((a) => a.name === key && !(a.tags ?? []).includes("role:subagent"));
}

/** Every registry agent, dormant Pythia included: the debug view shows all six. */
export const debugAgentKeys = () => listAgentDefs().map((d) => d.key);
