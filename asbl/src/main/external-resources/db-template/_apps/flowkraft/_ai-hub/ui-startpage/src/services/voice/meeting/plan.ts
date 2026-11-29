import { promises as fs } from "node:fs";
import { join } from "node:path";
import { getAgentDef, listAgentDefs } from "../../../agents-lc/registry";
import { AGENTS_HQ, agentsHqDir } from "../../agent-board/boardReader";
import { LOBBY, readPlan } from "../../agent-plans/planFiles";
import { forgetPlanScan } from "../../agent-plans/planIndex";
import { skillNames } from "../../letta-code/seeds";
import { patchRoom, roomDoc, rowsOf, type PlanDoc } from "../history";
import { factsFromRows, getMinutes, putMinutes, stamp, transcriptOf, writeMinutesNow, zoneOf, type Ask } from "./minutes";

/*
 * The plan of a meeting: "Write Plan" on the History's Minutes of Meeting tab, "/plan-write" in a meeting. Once the minutes are written the user may
 * ask for one: the first participant who has the plan-writing skill writes it with that skill, from the minutes and the transcript. What a meeting
 * decides is the team's work, so the plan goes where the skill puts a plan for several agents, the shared lobby, named after the meeting, its day
 * and the agent in charge (the writer; planIndex.ts writerOf reads it from the name):
 *   /agents-hq/shared-lobby/plans/plan-<meeting>-<YYYY-MM-DD>[-<n>]-<writer>.md
 * The writer makes the plans folder when it is not there: the hub only reads and edits the agents' files. The room's doc remembers which file it is
 * (removed with the meeting; the file stays, it is the agents'). The writer does not start the work: the user reads the plan on the Plans tab and
 * has it implemented from there.
 */
type Result = { ok: true } | { ok: false; status: number; error: string };
type Names = (key: string) => string;

/** A "writing" older than this was lost (the hub restarted in the middle): the plan counts as not written. Agents take a while over a plan. */
export const PLAN_WRITING_MAX_MS = 60 * 60 * 1000;
const ANSWER_MAX_CHARS = 600;

/** Whether the agent writes plans: it has the plan-writing skill (its definition, or given in Manage Skills). */
export function canPlan(agent: string): boolean {
  try { const d = getAgentDef(agent); return !!d && skillNames(d).includes("plan-writing"); } catch { return false; }
}

const there = (file: string | null) => (file ? fs.access(file).then(() => true, () => false) : Promise.resolve(false));
/** The hub's own path of a file the agents name /agents-hq/…. */
const localOf = (path: string) => { const hq = agentsHqDir(); return hq && path.startsWith(`${AGENTS_HQ}/`) ? join(hq, path.slice(AGENTS_HQ.length + 1)) : null; };

export const getPlan = (room: string): PlanDoc | null => roomDoc(room).plan ?? null;
const putPlan = (room: string, doc: PlanDoc) => { try { patchRoom(room, { plan: doc }); } catch { /* best effort, like the rest of the History */ } };

/** What the Minutes of Meeting tab shows: the plan, or why there is none; `writer`: who would write one (null: nobody in the meeting writes plans). */
export async function planView(room: string): Promise<{ plan: PlanDoc | null; writer: string | null }> {
  const f = factsFromRows(room, rowsOf(room), (k) => k);
  const writer = f?.participants.find((p) => canPlan(p.key))?.key ?? null;
  let plan = getPlan(room);
  if (plan?.state === "writing" && Date.now() - plan.at > PLAN_WRITING_MAX_MS) plan = { ...plan, state: "failed", error: "The writing was interrupted." };
  if (plan?.state === "ok" && !(await there(localOf(plan.path)))) plan = { ...plan, state: "failed", error: `${plan.path} is not there any more.` };
  return { plan, writer };
}

/** The file name's part for the meeting: its title without the agents' names (only the one at the end names the agent in charge). */
export function topicOf(title: string, agents: string[] = listAgentDefs().map((a) => a.key)): string {
  const words = title.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, "").split(/[^a-z0-9]+/).filter((w) => w && !agents.includes(w));
  return words.join("-").replace(/(^|-)(with|and)$/, "").slice(0, 50).replace(/-+$/, "") || "meeting"; // "Meeting with Athena, Hermes": "meeting"
}

/** The request to the writer: the file to write, the minutes and the transcript. */
function request(o: { title: string; when: string; room: string; file: string; minutes: string; transcript: string }): string {
  return `The user asks you to write a plan for the meeting "${o.title}" (${o.when}; its transcript is ${o.room} in the AI Hub's History) with your plan-writing skill: what was decided there, made into a plan that can be carried out from the file alone.\n` +
    `Its file is exactly ${o.file}: a plan for the team, in the shared lobby, and you are the agent in charge of it (the name ends with yours). Make the folder ${o.file.slice(0, o.file.lastIndexOf("/"))} if it is not there. ` +
    `Work from the meeting's Minutes and transcript below, and look up what else you need, as your skill says. Do not start any of the work: the user reads the plan first, on the AI Hub's Plans tab, and has it implemented from there. ` +
    `When the file is written and is a plan the Plans tab shows (a "# " title, "## TODOs" and at least one "- [ ]" line), answer with one short line that says so.\n\n` +
    `The Minutes of Meeting:\n\n${o.minutes}\n\nThe transcript of the meeting:\n\n${o.transcript}`;
}

export type PlanOpts = {
  /** Write Plan in the History: the meeting is still on (refused), or being wrapped up (rooms.ts isClosing: the refusal to give). */
  live?: boolean; wrapping?: string;
  /** /plan-write: who writes it (the meeting's first agent) and the minutes of the meeting so far, just written. */
  writer?: string; minutes?: string;
  /** Told how it ended. */
  onDone?: (doc: PlanDoc) => void;
};

/** "Write Plan": the first participant who writes plans writes one from the meeting's written minutes (state "writing" now, "ok" or "failed" after). */
export async function writePlan(room: string, names: Names, ask: Ask, o: PlanOpts = {}): Promise<Result> {
  if (o.live) return { ok: false, status: 409, error: "This meeting is still on. End it first, or type /plan-write in it." };
  if (o.wrapping) return { ok: false, status: 409, error: o.wrapping };
  const f = factsFromRows(room, rowsOf(room), names);
  if (!f) return { ok: false, status: 404, error: "Nothing was recorded in this meeting, so there is nothing to plan." };
  const written = getMinutes(room);
  const minutes = o.minutes ?? (written?.state === "ok" ? written.text : undefined);
  if (!minutes) return { ok: false, status: 409, error: "Write the minutes first: the plan is made from them." };
  const cur = await planView(room);
  if (cur.plan?.state === "writing") return { ok: false, status: 409, error: `${names(cur.plan.writer)} is writing the plan.` };
  if (cur.plan?.state === "ok") return { ok: false, status: 409, error: `This meeting has a plan already: ${cur.plan.path}.` };
  const writer = o.writer ?? cur.writer;
  if (!writer) return { ok: false, status: 409, error: "Nobody in this meeting writes plans (the plan-writing skill)." };
  const hq = agentsHqDir();
  if (!hq || !(await there(join(hq, LOBBY)))) return { ok: false, status: 503, error: "The AI Hub cannot see the agents' shared lobby (agents-headquarter/shared-lobby)." };
  const day = stamp(f.startedAt, f.tz).day, topic = topicOf(f.title), dir = join(hq, LOBBY, "plans");
  let name = `plan-${topic}-${day}-${writer}.md`;
  for (let n = 2; await there(join(dir, name)); n++) name = `plan-${topic}-${day}-${n}-${writer}.md`; // another plan of that meeting's day has the name
  const file = `${AGENTS_HQ}/${LOBBY}/plans/${name}`, local = join(dir, name);
  const at = stamp(f.startedAt, f.tz);
  const settle = (doc: PlanDoc) => { putPlan(room, doc); if (doc.state === "ok") forgetPlanScan(); o.onDone?.(doc); };
  putPlan(room, { state: "writing", at: Date.now(), writer, path: file });
  void (async () => {
    let error = "the file was not written";
    const answers: string[] = [];
    let req = request({ title: f.title, when: `${at.day} ${at.time} ${zoneOf(f.tz) ?? "UTC"}`, room, file, minutes, transcript: transcriptOf(f) });
    for (let attempt = 0; attempt < 2; attempt++) {
      const out = await ask(writer, req);
      const plan = (await there(local)) ? await readPlan(file) : undefined;
      if (plan?.ok) return settle({ state: "ok", at: Date.now(), writer, path: file });
      if (out.reply) answers.push(out.reply.slice(0, ANSWER_MAX_CHARS));
      if (plan) { // there, but not a plan the Plans tab shows
        error = plan.error;
        req = `The file ${file} is there, but it is not a plan the Plans tab shows: ${plan.error} Fix it now, then answer with one short line.`;
        continue;
      }
      if (out.failed && !out.reply) { error = out.failed; break; } // the turn did not run: asking again would not run either
      req = `The file ${file} is not there. Write the plan into exactly that file now, then answer with one short line. If you cannot or should not write it, do not write it: answer with one short line that says why.`;
    }
    settle({ state: "failed", at: Date.now(), writer, path: file, error, ...(answers.length ? { answers } : {}) });
  })().catch((e) => settle({ state: "failed", at: Date.now(), writer, path: file, error: String((e as Error)?.message ?? e) }));
  return { ok: true };
}

/**
 * "/plan-write" in a meeting: its first agent (`first`), who must write plans, writes the minutes of the meeting so far (as Write minutes does;
 * nobody else is sent anything), then the plan from them. The meeting goes on; its End writes the minutes again, of the whole meeting.
 * `say`: a line for the meeting's page.
 */
export async function minutesThenPlan(room: string, first: string, names: Names, ask: Ask, say: (text: string) => void, pauseMs = 3000): Promise<Result> {
  const f = factsFromRows(room, rowsOf(room), names);
  if (!f) return { ok: false, status: 404, error: "Nothing was said in this meeting yet, so there is nothing to plan." };
  if (!canPlan(first)) return { ok: false, status: 409, error: `/plan-write: ${names(first)}, the first agent of this meeting, does not write plans (the plan-writing skill).` };
  const cur = await planView(room);
  if (cur.plan?.state === "writing") return { ok: false, status: 409, error: `${names(cur.plan.writer)} is writing the plan.` };
  if (cur.plan?.state === "ok") return { ok: false, status: 409, error: `This meeting has a plan already: ${cur.plan.path} (the History, Minutes of Meeting).` };
  if (getMinutes(room)?.state === "writing") return { ok: false, status: 409, error: "The minutes are being written: try /plan-write again when they are." };
  const mine = Date.now();
  putMinutes(room, { state: "writing", at: mine, writer: first });
  say(`${names(first)} writes the minutes of the meeting so far, then the plan…`);
  void (async () => {
    const m = await writeMinutesNow(room, f, first, ask, pauseMs, mine);
    if (m.state !== "ok" || !m.text) return say(`The minutes were not written (${m.error ?? "no answer"}), so there is no plan.`);
    const r = await writePlan(room, names, ask, {
      writer: first, minutes: m.text,
      onDone: (d) => say(d.state === "ok"
        ? `${names(d.writer)} wrote the plan: ${d.path} (the Plans tab; the History, Minutes of Meeting).`
        : `The plan was not written (${d.error})${d.answers?.length ? `. ${names(d.writer)} answered: ${d.answers[d.answers.length - 1]}` : ""}.`),
    });
    if (!r.ok) say(`The minutes are written; the plan is not: ${r.error}`);
  })().catch((e) => say(`/plan-write failed: ${String((e as Error)?.message ?? e)}`));
  return { ok: true };
}
