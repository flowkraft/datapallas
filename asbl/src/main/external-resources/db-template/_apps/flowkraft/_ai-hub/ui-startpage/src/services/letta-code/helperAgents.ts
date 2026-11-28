/* eslint-disable @typescript-eslint/no-explicit-any -- Letta Code's agent files are untyped JSON */
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { getLettaCodeClient, withTimeout } from "./client";
import { conversationsOf } from "./historyEdit";
import { agentRecordsDir, backupsFolder } from "./lettaData";

/*
 * The helper agents an agent starts by itself (Letta Code subagents: its reflection, memory and general-purpose helpers) are
 * agents of their own, tagged role:subagent and parent:<agent id>, and hidden from the App Server's list, so they are found in
 * its agent files. Each has its own conversation, which holds what it read of its agent's history, so a clean slate deletes
 * them too: Letta Code's own agents.delete (the agent and its conversations). A copy of each transcript is kept first
 * (history-backups/<agent id>/helpers/), except after the memory reset's wipe (it deleted the backups just before). A helper
 * whose files changed in the last 10 minutes may still be working for its agent: it is left alone and counted as working.
 * The App Server reads the agent folder only when it starts; a helper made later by another Letta Code process is unknown to
 * it ("not found"): it is removed the way Letta Code removes one, its conversation folders, then its agent file.
 */
const QUIET_MS = 10 * 60e3;

const lastActive = (helperId: string) =>
  Math.max(0, ...conversationsOf(helperId).flatMap(({ dir }) => ["messages.jsonl", "conversation.json"].map((f) => join(dir, f)).filter(existsSync).map((f) => statSync(f).mtimeMs)));

export function helpersOf(parentId: string): { id: string; file: string }[] {
  const dir = agentRecordsDir();
  if (!existsSync(dir)) return [];
  const out: { id: string; file: string }[] = [];
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".json") || f.startsWith("._")) continue;
    try {
      const a = JSON.parse(readFileSync(join(dir, f), "utf8"));
      if (Array.isArray(a.tags) && a.tags.includes("role:subagent") && a.tags.includes(`parent:${parentId}`)) out.push({ id: String(a.id), file: join(dir, f) });
    } catch { /* not an agent file */ }
  }
  return out;
}

/** The helpers of one agent; with apply, the quiet ones are deleted. */
export async function deleteHelpers(parentId: string, apply: boolean, wipe = false, now = Date.now()): Promise<{ helpers: number; working: number; deleted: number }> {
  const helpers = helpersOf(parentId);
  const out = { helpers: helpers.length, working: 0, deleted: 0 };
  for (const h of helpers) {
    if (now - lastActive(h.id) < QUIET_MS) { out.working++; continue; }
    if (!apply) continue;
    for (const { dir, id } of conversationsOf(h.id)) {
      const file = join(dir, "messages.jsonl");
      if (wipe || !existsSync(file)) continue;
      copyFileSync(file, join(backupsFolder(parentId, "helpers"), `${h.id}.${id.replace(/[^\w.-]/g, "_")}.jsonl`));
    }
    try { await withTimeout(getLettaCodeClient().agents.delete(h.id), 15000, "agents.delete"); }
    catch (e: any) {
      if (!/not found/i.test(String(e?.message ?? e))) throw e;
      for (const { dir } of conversationsOf(h.id)) rmSync(dir, { recursive: true, force: true });
      rmSync(h.file, { force: true });
    }
    out.deleted++;
  }
  return out;
}
