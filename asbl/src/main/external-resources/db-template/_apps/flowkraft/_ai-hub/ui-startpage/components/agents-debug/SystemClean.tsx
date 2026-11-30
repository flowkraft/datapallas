"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Modal, YesNoFooter, nameOf, postJson } from "./common";
import SkillsMap from "./SkillsMap";

/*
 * The "Manage Skills & Clean The System (Across All Agents)" menu. Every action first asks the server what it would do (nothing
 * is changed), says it plainly, and only Yes does it, one agent after the other (all six, Pythia too). Delete All Meetings and
 * Calls empties the History of calls and meetings (their transcripts, minutes and pads) in one go, never while one is on; Delete
 * All Agent2Agent Messages empties the log of the agents' messages to each other, never while one is on its way.
 */
export type Action = "history" | "memory" | "helpers";
export const MENU = "Manage Skills & Clean The System (Across All Agents)";
export const TITLE: Record<Action, string> = {
  history: "Clean The Message History",
  memory: "Reset Memory to Its Initial State",
  helpers: "Delete The Helper Agents",
};
const ALL_NAME = "Clean The System (Across all Agents)";
const MEETINGS_NAME = "Delete All Meetings and Calls";
const A2A_NAME = "Delete All Agent2Agent Messages";
export const MENU_ITEMS = ["Manage Skills", TITLE.history, TITLE.memory, TITLE.helpers, ALL_NAME, MEETINGS_NAME, A2A_NAME];

type Row = { key: string; error?: string; total?: number; summaries?: number; conversations?: number; removed?: number; toolOutputs?: number; rewrite?: number; remove?: number; same?: number; wiped?: boolean; helpers?: number; working?: number; deleted?: number };
const sum = (rows: Row[], f: (r: Row) => number | undefined) => rows.reduce((n, r) => n + (f(r) ?? 0), 0);
const post = (action: Action, agent: string, apply: boolean, wipe: boolean) => postJson<{ agents: Row[] }>("/api/agents-debug/system-clean", { action, agent, apply, wipe }).then((j) => j.agents);

/** One agent after the other; `onAgent` says which agent is being worked on (null at the end). */
async function sweep(keys: string[], action: Action, apply: boolean, wipe: boolean, onAgent: (key: string | null, rows: Row[]) => void): Promise<Row[]> {
  const out: Row[] = [];
  try {
    for (const key of keys) {
      onAgent(key, [...out]);
      try { out.push(...(await post(action, key, apply, wipe))); } catch (e) { out.push({ key, error: (e as Error).message }); }
      onAgent(key, [...out]);
    }
  } finally { onAgent(null, [...out]); }
  return out;
}

const counted = (action: Action, r: Row, done: boolean) =>
  action === "history" ? (done ? `${r.removed} message(s), ${r.summaries} summary(ies) removed, ${r.toolOutputs ?? 0} tool output(s) deleted` : `${r.total} message(s), ${r.summaries} summary(ies) in ${r.conversations} conversation(s), ${r.toolOutputs ?? 0} tool output(s)`)
  : action === "helpers" ? (done ? `${r.deleted} helper(s) deleted${r.working ? `, ${r.working} working (left alone)` : ""}` : `${r.helpers} helper(s)${r.working ? `, ${r.working} working (left alone)` : ""}`)
  : done ? `memory reset${r.wiped ? ", history wiped" : ""}` : `${r.rewrite} rewritten, ${r.remove} removed, ${r.same} already initial`;

function Steps({ keys, rows, now, action, done, verb }: { keys: string[]; rows: Row[]; now: string | null; action: Action; done: boolean; verb: string }) {
  return (
    <ul className="text-xs mt-1" data-testid={`clean-progress-${action}`}>
      {keys.map((k) => {
        const r = rows.find((x) => x.key === k);
        return <li key={k}>{r ? (r.error ? <span className="text-error">✗ </span> : <span className="text-success">✓ </span>) : k === now ? <span className="loading loading-spinner loading-xs mr-1" /> : <span className="text-base-content/40 mr-1">·</span>}{nameOf(k)}: {r ? (r.error ? <span className="text-error">{r.error}</span> : counted(action, r, done)) : k === now ? `${verb}…` : <span className="text-base-content/50">waiting</span>}</li>;
      })}
    </ul>
  );
}

const WIPE_WARNING = "This deletes ALL memory history, ALL saved conversation transcripts and ALL backup copies of the message histories of the agents for good. There is no way back.";

/** The Yes / No question of one action, for every agent. */
function Confirm({ action, keys, onClose }: { action: Action; keys: string[]; onClose: () => void }) {
  const [plan, setPlan] = useState<Row[] | null>(null);
  const [done, setDone] = useState<Row[] | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [now, setNow] = useState<string | null>(null);
  const [wipe, setWipe] = useState(false);
  const [busy, setBusy] = useState(false);
  const progress = (k: string | null, r: Row[]) => { setNow(k); setRows(r); };
  useEffect(() => { void sweep(keys, action, false, false, progress).then(setPlan); }, [action]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => { setBusy(true); setDone(await sweep(keys, action, true, wipe, progress)); setBusy(false); };
  const p = plan ?? [];
  const nothing = !!plan && (action === "history" ? sum(p, (r) => r.conversations) + sum(p, (r) => r.toolOutputs) === 0 : action === "memory" ? sum(p, (r) => (r.rewrite ?? 0) + (r.remove ?? 0)) === 0 && !wipe : sum(p, (r) => (r.helpers ?? 0) - (r.working ?? 0)) === 0);
  const failed = (done ?? []).filter((r) => r.error);
  const text: Record<Action, ReactNode> = {
    history: <>Are you sure? This <b>permanently deletes every stored message of all {keys.length} agents</b>, whatever its age, in all their conversations: what was said, what they answered, their tool calls and results, and the summaries left when a long conversation was compacted. The long tool outputs saved for them go too (their offices are not touched). A backup copy of each history file is kept in the hub&apos;s data folder. Their memory files, skills and helper agents are not touched.</>,
    memory: <>Are you sure? <b>Every one of the {keys.length} agents</b> forgets what it wrote into its own memory files and what its reflection added: its memory goes back to what its definition gives it (persona, role, MEMORY.md, the shared memory and its skills, with the Manage Skills choices). The message histories are not touched. The memory is a git repository, so an administrator can go back to the commit before, unless you tick the box below.</>,
    helpers: <>Are you sure? This <b>permanently deletes the helper agents</b> the agents started by themselves (their reflection and other subagents), each with its own conversation. An agent starts a new helper when it needs one. A helper that worked in the last 10 minutes is left alone. A backup copy of each helper&apos;s conversation is kept.</>,
  };
  return (
    <Modal testId="system-clean-modal" title={`${TITLE[action]} (Across all Agents)`} busy={busy} onClose={onClose}
      footer={done ? <button type="button" className="btn btn-sm btn-ghost" data-testid="system-clean-close" onClick={onClose}>Close</button> : <YesNoFooter testId="system-clean" busy={busy} yesDisabled={!plan || nothing} onYes={go} onNo={onClose} />}>
      <div data-action={action}>
        {done ? (
          <div data-testid="system-clean-done">{failed.length ? <b className="text-error">Done, but {failed.length} agent(s) failed: {failed.map((r) => `${nameOf(r.key)} (${r.error})`).join("; ")}.</b> : <>Done for all {done.length} agents.</>}</div>
        ) : (
          <>
            <div>{text[action]}</div>
            {action === "memory" && (
              <label className="flex items-start gap-2 mt-3 font-bold cursor-pointer">
                <input type="checkbox" className="checkbox checkbox-sm mt-0.5" checked={wipe} disabled={busy} data-testid="system-clean-wipe" onChange={(e) => setWipe(e.target.checked)} />
                <span>Wipe the git history, the saved transcripts and the history backups too<span className="block text-xs font-normal text-base-content/60">Old commits can no longer be learned again.</span></span>
              </label>
            )}
            {action === "memory" && wipe && <div className="font-bold text-error mt-2" data-testid="system-clean-wipe-warning">{WIPE_WARNING}</div>}
            {!plan && <div className="text-xs mt-3 border-t border-base-300 pt-2 text-base-content/60" data-testid="system-clean-counting">Counting what would change (nothing is changed yet)…</div>}
            {busy && <div className="text-xs mt-3 border-t border-base-300 pt-2 font-bold">Working, one agent after the other. Please keep this window open.</div>}
            {plan && !busy && <div className="text-xs mt-3 border-t border-base-300 pt-2" data-testid="system-clean-info">{nothing ? <b>Nothing to do.</b> : null}</div>}
          </>
        )}
        {(plan || busy || done) && <Steps keys={keys} rows={rows} now={now} action={action} done={!!done || busy} verb={busy ? "working" : "counting"} />}
      </div>
    </Modal>
  );
}

/** Clean The System (Across all Agents): the message histories, the memories and the helper agents in one go, each part on or off. */
function CleanAll({ keys, onClose }: { keys: string[]; onClose: () => void }) {
  const STEPS: Action[] = ["history", "memory", "helpers"];
  const [use, setUse] = useState<Record<Action, boolean>>({ history: true, memory: true, helpers: true });
  const [wipe, setWipe] = useState(false);
  const [phase, setPhase] = useState<"count" | "ready" | "run" | "done">("count");
  const [data, setData] = useState<Record<Action, Row[]>>({ history: [], memory: [], helpers: [] });
  const [now, setNow] = useState<{ step: Action; key: string | null } | null>(null);
  const started = useRef(false);
  const gather = async (apply: boolean, only: Record<Action, boolean>) => {
    setData({ history: [], memory: [], helpers: [] });
    for (const step of STEPS) {
      if (!only[step]) continue;
      // the helpers' copies are not kept when the memory part wipes the backups
      await sweep(keys, step, apply, apply && wipe && (step === "memory" || (step === "helpers" && only.memory)), (key, rows) => { setNow({ step, key }); setData((d) => ({ ...d, [step]: rows })); });
    }
    setNow(null);
  };
  useEffect(() => { if (started.current) return; started.current = true; void gather(false, { history: true, memory: true, helpers: true }).then(() => setPhase("ready")); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => { setPhase("run"); await gather(true, use); setPhase("done"); };
  const selected = STEPS.filter((s) => use[s]);
  const todo = (use.history && sum(data.history, (r) => r.conversations) + sum(data.history, (r) => r.toolOutputs) > 0) || (use.memory && (sum(data.memory, (r) => (r.rewrite ?? 0) + (r.remove ?? 0)) > 0 || wipe)) || (use.helpers && sum(data.helpers, (r) => (r.helpers ?? 0) - (r.working ?? 0)) > 0);
  const what: Record<Action, string> = {
    history: "Deletes every stored message of every agent, in all its conversations, and the summaries of compacted talks; the long tool outputs saved for them go too. A backup copy of each history stays, unless the wipe of part 2 is ticked.",
    memory: "Every agent's memory files go back to what its definition gives it; its own notes and its reflection's additions are forgotten. Message histories are not touched by this part.",
    helpers: "Deletes the helper agents every agent started by itself, with their conversations. A helper that worked in the last 10 minutes is left alone.",
  };
  const bad = [...new Set(STEPS.flatMap((s) => data[s]).filter((r) => r.error).map((r) => nameOf(r.key)))];
  return (
    <Modal testId="system-clean-modal" title={ALL_NAME} busy={phase === "run"} onClose={onClose}
      footer={phase === "done" ? <button type="button" className="btn btn-sm btn-ghost" data-testid="system-clean-close" onClick={onClose}>Close</button> : <YesNoFooter testId="system-clean" busy={phase === "run"} yesDisabled={phase !== "ready" || !selected.length || !todo} onYes={go} onNo={onClose} />}>
      <div data-action="all">
        {phase !== "done" && <div>Are you sure? This takes <b>all {keys.length} agents</b> back to a clean slate in one go. Tick what to include; everything ticked is <b>permanently deleted</b>. It runs in this order, one agent after the other.</div>}
        <div className="mt-3">
          {STEPS.map((step, i) => (
            <div key={step} className="mb-3" data-testid={`all-part-${step}`}>
              <label className="flex items-start gap-2 font-semibold cursor-pointer">
                <input type="checkbox" className="checkbox checkbox-sm mt-0.5" checked={use[step]} disabled={phase !== "ready"} data-testid={`all-use-${step}`} onChange={(e) => setUse({ ...use, [step]: e.target.checked })} />
                <span>{i + 1}. {TITLE[step]}<span className="block text-xs font-normal text-base-content/60">{what[step]}</span></span>
              </label>
              {(now?.step === step || data[step].length > 0) && <div className="ml-6"><Steps keys={keys} rows={data[step]} now={now?.step === step ? now.key : null} action={step} done={phase === "done" || phase === "run"} verb={phase === "run" ? "working" : "counting"} /></div>}
            </div>
          ))}
        </div>
        {use.memory && phase === "ready" && (
          <label className="flex items-start gap-2 mt-2 font-bold cursor-pointer">
            <input type="checkbox" className="checkbox checkbox-sm mt-0.5" checked={wipe} data-testid="all-wipe" onChange={(e) => setWipe(e.target.checked)} />
            <span>Also wipe the git history, the saved transcripts and the history backups (part 2)</span>
          </label>
        )}
        {use.memory && wipe && phase === "ready" && <div className="font-bold text-error mt-2" data-testid="all-wipe-warning">{WIPE_WARNING}</div>}
        {phase === "count" && <div className="text-xs text-base-content/60 mt-2">Counting what would change (nothing is changed yet)…</div>}
        {phase === "run" && <div className="text-xs font-bold mt-2">Cleaning the system. Please keep this window open.</div>}
        {phase === "done" && (bad.length
          ? <div className="mt-3 font-bold text-error" data-testid="system-clean-done">Finished, but NOT everything worked: {bad.join(", ")} failed (see the red lines above). The others are done. Running it again retries.</div>
          : <div className="mt-3 font-semibold" data-testid="system-clean-done">Done: {selected.length} part(s) completed for all agents.</div>)}
      </div>
    </Modal>
  );
}

/** Delete All Meetings and Calls: how many there are first, then Yes deletes them all (refused while one is on). */
function DeleteMeetings({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<{ rooms: number; live: unknown[] } | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/agents-debug/meetings-clean", { cache: "no-store" }).then((r) => r.json()).then(setInfo, () => setErr("Could not reach the AI Hub.")); }, []);
  const go = async () => {
    setBusy(true); setErr("");
    try { const j = await postJson<{ deleted: number }>("/api/agents-debug/meetings-clean", {}); setDone(j.deleted); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const live = info?.live.length ?? 0;
  return (
    <Modal testId="meetings-clean-modal" title={MEETINGS_NAME} busy={busy} onClose={onClose}
      footer={done !== null ? <button type="button" className="btn btn-sm btn-ghost" data-testid="meetings-clean-close" onClick={onClose}>Close</button> : <YesNoFooter testId="meetings-clean" busy={busy} yesDisabled={!info || !info.rooms || live > 0} onYes={go} onNo={onClose} />}>
      {done !== null ? <div data-testid="meetings-clean-done">Done: {done} call(s) and meeting(s) deleted.</div> : (
        <>
          <div>Are you sure? This <b>permanently deletes the History of every call and meeting</b>: their transcripts, Minutes of Meeting, names and sensitive-data pads. The agents&apos; own conversations keep what they heard and said.</div>
          <div className="text-xs mt-3 border-t border-base-300 pt-2" data-testid="meetings-clean-info">
            {!info ? "Counting…" : live ? <b className="text-error">{live} call(s) or meeting(s) are on now: end them first.</b> : info.rooms ? <>{info.rooms} call(s) and meeting(s) in the History.</> : <b>Nothing to do.</b>}
          </div>
        </>
      )}
      {err && <div className="text-error text-xs mt-2" data-testid="meetings-clean-error">{err}</div>}
    </Modal>
  );
}

/** Delete All Agent2Agent Messages: how many there are first, then Yes deletes them all (refused while one is on its way). */
function DeleteA2a({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<{ messages: number; pending: number } | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/agents-debug/a2a-clean", { cache: "no-store" }).then((r) => r.json()).then(setInfo, () => setErr("Could not reach the AI Hub.")); }, []);
  const go = async () => {
    setBusy(true); setErr("");
    try { const j = await postJson<{ deleted: number }>("/api/agents-debug/a2a-clean", {}); setDone(j.deleted); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const pending = info?.pending ?? 0;
  return (
    <Modal testId="a2a-clean-modal" title={A2A_NAME} busy={busy} onClose={onClose}
      footer={done !== null ? <button type="button" className="btn btn-sm btn-ghost" data-testid="a2a-clean-close" onClick={onClose}>Close</button> : <YesNoFooter testId="a2a-clean" busy={busy} yesDisabled={!info || !info.messages || pending > 0} onYes={go} onNo={onClose} />}>
      {done !== null ? <div data-testid="a2a-clean-done">Done: {done} message(s) deleted.</div> : (
        <>
          <div>Are you sure? This <b>permanently deletes the log of the agents&apos; messages to each other</b> (Agent2Agent Communication). The agents&apos; own conversations keep what they said.</div>
          <div className="text-xs mt-3 border-t border-base-300 pt-2" data-testid="a2a-clean-info">
            {!info ? "Counting…" : pending ? <b className="text-error">{pending} message(s) are still on their way: try again when they are answered.</b> : info.messages ? <>{info.messages} message(s) in the log.</> : <b>Nothing to do.</b>}
          </div>
        </>
      )}
      {err && <div className="text-error text-xs mt-2" data-testid="a2a-clean-error">{err}</div>}
    </Modal>
  );
}

/** The large orange dropdown: Manage Skills, the cleaning actions, all of them in one go, Delete All Meetings and Calls, and Delete All Agent2Agent Messages. */
export default function SystemClean({ agents }: { agents: string[] }) {
  const [menu, setMenu] = useState(false);
  const [action, setAction] = useState<Action | "all" | "skills" | "meetings" | "a2a" | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [menu]);
  const pick = (a: Action | "all" | "skills" | "meetings" | "a2a") => { setMenu(false); setAction(a); };
  return (
    <div className="relative my-6" ref={ref} data-testid="system-clean">
      <button type="button" className="btn btn-lg w-full bg-[#f08a24] border-[#f08a24] hover:bg-[#d97a1e] text-white" aria-expanded={menu} data-testid="system-clean-button" onClick={() => setMenu(!menu)}>{MENU} ▾</button>
      {/* opens above the button: the button is near the bottom of the page */}
      {menu && (
        <ul className="menu absolute z-40 w-full bg-base-200 border-2 border-[#f08a24] rounded-box shadow-2xl bottom-full mb-2" data-testid="system-clean-menu">
          <li><button type="button" className="font-semibold" data-testid="system-clean-skills" onClick={() => pick("skills")}>Manage Skills</button></li>
          <li role="separator" className="my-1 border-t border-base-content/60" />
          {(["history", "memory", "helpers"] as Action[]).map((a) => <li key={a}><button type="button" data-testid={`system-clean-${a}`} onClick={() => pick(a)}>{TITLE[a]}</button></li>)}
          <li role="separator" className="my-1 border-t border-base-content/60" />
          <li><button type="button" className="font-semibold" data-testid="system-clean-all" onClick={() => pick("all")}>{ALL_NAME}</button></li>
          <li role="separator" className="my-1 border-t border-base-content/60" />
          <li><button type="button" data-testid="system-clean-meetings" onClick={() => pick("meetings")}>{MEETINGS_NAME}</button></li>
          <li><button type="button" data-testid="system-clean-a2a" onClick={() => pick("a2a")}>{A2A_NAME}</button></li>
        </ul>
      )}
      {action === "skills" && <SkillsMap onClose={() => setAction(null)} />}
      {action === "all" && <CleanAll keys={agents} onClose={() => setAction(null)} />}
      {action === "meetings" && <DeleteMeetings onClose={() => setAction(null)} />}
      {action === "a2a" && <DeleteA2a onClose={() => setAction(null)} />}
      {action && action !== "all" && action !== "skills" && action !== "meetings" && action !== "a2a" && <Confirm action={action} keys={agents} onClose={() => setAction(null)} />}
    </div>
  );
}
