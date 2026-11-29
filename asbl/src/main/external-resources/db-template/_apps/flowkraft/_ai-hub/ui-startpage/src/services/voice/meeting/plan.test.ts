// node node_modules/tsx/dist/cli.mjs --test src/services/voice/meeting/plan.test.ts   (from ui-startpage/, with the hub's packages installed:
// a throwaway SQLite, agents-headquarter and skills folder in temp folders, fake agents that write the plan or not, no Letta Code, no model)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { AgentInfo } from "./types";

// the hub's SQLite is data/ai-crew.db under the working folder; the agents' headquarters has only its shared lobby (no plans folder yet);
// the skills folder has plan-writing: all of them temp ones, before any module reads them
process.chdir(mkdtempSync(join(tmpdir(), "hub-plan-test-")));
const HQ = mkdtempSync(join(tmpdir(), "hub-plan-hq-")), SKILLS = mkdtempSync(join(tmpdir(), "hub-plan-skills-"));
mkdirSync(join(HQ, "shared-lobby"));
mkdirSync(join(SKILLS, "plan-writing"));
writeFileSync(join(SKILLS, "plan-writing", "SKILL.md"), "---\nname: plan-writing\ndescription: plans\n---\n");
process.env.AGENTS_HQ_DIR = HQ;
process.env.AI_HUB_SKILLS_DIR = SKILLS;

let P: typeof import("./plan");
let M: typeof import("./minutes");
let H: typeof import("../history");
let R: typeof import("../rooms");
let MR: typeof import("../meetingRoom");
let SC: typeof import("../../../../components/meetings/slashCommands");
let IDX: typeof import("../../agent-plans/planIndex");
let DB: typeof import("../../../../lib/db");
before(async () => {
  [P, M, H, R, MR, SC, IDX, DB] = await Promise.all([import("./plan"), import("./minutes"), import("../history"), import("../rooms"), import("../meetingRoom"),
    import("../../../../components/meetings/slashCommands"), import("../../agent-plans/planIndex"), import("../../../../lib/db")]);
});

const agent = (key: string): AgentInfo => ({ key, displayName: key[0].toUpperCase() + key.slice(1), description: "", voiceId: key });
const ALL = ["athena", "hermes", "apollo", "mnemosyne"].map(agent);
const names = (k: string) => ALL.find((a) => a.key === k)?.displayName ?? k;
const SECTIONS = "** Summary\n   - the budget\n\n** Decisions\n   - ten thousand\n\n** Action items\n   | Task | Owner | By |\n   |------+-------+----|\n   | the report | Hermes | - |\n\n** Open questions\n   - none";
const PLAN = "# Q3 budget report for the board\n\nWritten by Athena, 2026-11-29.\n\n## Goal\nThe board has the report.\n\n## TODOs\n- [ ] 1. Write the report. Done when the board has it.\n";
let n = 0;
const newRoom = () => `voice-${1764500000000 + ++n}-${(0xbcdef000 + n).toString(16)}`;
const AT = Date.UTC(2026, 10, 29, 15, 30); // 16:30 in Berlin

function logOf(room: string, rows: { type: string; agent: string; [k: string]: unknown }[]) {
  rows.forEach((r, i) => { const { type, agent: a, ...data } = r; DB.appendVoiceLog(room, AT + i * 60_000, type, a, JSON.stringify(data)); });
}
/** A finished meeting with written minutes. */
function finished(o: { participants?: string[]; topic?: string; minutes?: boolean } = {}) {
  const room = newRoom();
  logOf(room, [
    { type: "meeting.start", agent: "athena", participants: o.participants ?? ["athena", "hermes"], mode: "text", tz: "Europe/Berlin", ...(o.topic === undefined ? { topic: "Q3 budget with Hermes" } : o.topic ? { topic: o.topic } : {}) },
    { type: "meeting.line", agent: "athena", speaker: "user", text: "Hermes, the budget?" },
    { type: "meeting.line", agent: "hermes", speaker: "hermes", text: "Ten thousand." },
    { type: "meeting.end", agent: "athena" },
  ]);
  if (o.minutes !== false) M.putMinutes(room, { state: "ok", at: AT, writer: "athena", text: "* Q3 budget\n\n" + SECTIONS });
  return room;
}
const fileIn = (req: string) => /Its file is exactly (\/agents-hq\/\S+?\.md):/.exec(req)?.[1];
const localOf = (path: string) => join(HQ, path.slice("/agents-hq/".length));
/** A fake agent: `write` says what it does with the file it is asked for; every request is kept. */
function writer(write: (req: string, i: number) => string | undefined | "fail") {
  const asked: { agent: string; text: string }[] = [];
  let file: string | undefined;
  const ask = async (a: string, text: string) => {
    asked.push({ agent: a, text });
    if (text.includes("Minutes of Meeting for") && text.includes("Write them now")) return { reply: SECTIONS };
    file = fileIn(text) ?? file;
    const out = write(text, asked.length - 1);
    if (out === "fail") return { reply: "", failed: "the agent is busy" };
    if (out !== undefined && file) { mkdirSync(dirname(localOf(file)), { recursive: true }); writeFileSync(localOf(file), out); return { reply: "The plan is written." }; }
    return { reply: "I should not write this plan: the decisions are not clear." };
  };
  return { asked, ask };
}
async function settled(room: string) {
  for (let i = 0; i < 200 && P.getPlan(room)?.state === "writing"; i++) await new Promise((r) => setTimeout(r, 10));
  return P.getPlan(room);
}

test("who writes plans: the agents with the plan-writing skill; the file's name: the meeting without the agents' names", () => {
  assert.equal(P.canPlan("athena"), true);
  assert.equal(P.canPlan("hermes"), true);
  assert.equal(P.canPlan("mnemosyne"), false);
  assert.equal(P.canPlan("nobody"), false);
  assert.equal(P.topicOf("Meeting with Athena, Hermes"), "meeting");
  assert.equal(P.topicOf("Q3 budget with Hermes"), "q3-budget");
  assert.equal(P.topicOf("Café's résumé & Apollo's plans"), "cafes-resume-apollos-plans");
});

test("Write Plan: the first participant who writes plans writes it into the shared lobby, named after the meeting, its day and the agent in charge", async () => {
  const room = finished({ participants: ["mnemosyne", "hermes", "athena"] });
  const w = writer(() => PLAN);
  const view = await P.planView(room);
  assert.deepEqual(view, { plan: null, writer: "hermes" }); // Mnemosyne does not write plans
  assert.deepEqual(await P.writePlan(room, names, w.ask), { ok: true });
  assert.equal(P.getPlan(room)?.state, "writing");
  const doc = await settled(room);
  const path = "/agents-hq/shared-lobby/plans/plan-q3-budget-2026-11-29-hermes.md";
  assert.deepEqual({ state: doc?.state, writer: doc?.writer, path: doc?.path }, { state: "ok", writer: "hermes", path });
  assert.equal(w.asked.length, 1);
  const req = w.asked[0].text;
  assert.equal(w.asked[0].agent, "hermes");
  for (const part of ["plan-writing skill", `Its file is exactly ${path}:`, "Make the folder /agents-hq/shared-lobby/plans if it is not there", "Do not start any of the work", "2026-11-29 16:30 Europe/Berlin", "** Decisions", "Hermes: Ten thousand."])
    assert.ok(req.includes(part), `the request has "${part}"`);
  assert.equal(IDX.writerOf(path.slice("/agents-hq/".length)), "hermes"); // the Plans tab's agent in charge, from the name
  assert.ok((await IDX.planIndex()).some((p) => p.path === path)); // listed now (the scan was forgotten)
  assert.deepEqual(await P.writePlan(room, names, w.ask), { ok: false, status: 409, error: `This meeting has a plan already: ${path}.` });
  rmSync(localOf(path)); // the file went away (moved, deleted): it can be written again
  assert.deepEqual(await P.planView(room), { plan: { ...doc!, state: "failed", error: `${path} is not there any more.` }, writer: "hermes" });
});

test("Write Plan is refused while the meeting is on or being wrapped up, without minutes, with nobody who writes plans, without the shared lobby", async () => {
  const w = writer(() => PLAN);
  const room = finished();
  assert.equal((await P.writePlan(room, names, w.ask, { live: true }) as { error: string }).error, "This meeting is still on. End it first, or type /plan-write in it.");
  assert.equal((await P.writePlan(room, names, w.ask, { wrapping: R.WRAPPING }) as { error: string }).error, R.WRAPPING);
  assert.equal((await P.writePlan(finished({ minutes: false }), names, w.ask) as { error: string }).error, "Write the minutes first: the plan is made from them.");
  assert.equal((await P.writePlan(finished({ participants: ["mnemosyne", "nobody"] }), names, w.ask) as { error: string }).error, "Nobody in this meeting writes plans (the plan-writing skill).");
  process.env.AGENTS_HQ_DIR = mkdtempSync(join(tmpdir(), "hub-plan-nohq-"));
  try { assert.equal((await P.writePlan(room, names, w.ask) as { status: number }).status, 503); } finally { process.env.AGENTS_HQ_DIR = HQ; }
  assert.equal(w.asked.length, 0);
  assert.equal(P.getPlan(room), null);
});

test("not written: the writer's answers are kept and Write Plan can be pressed again; a file that is no plan is asked to be fixed; a turn that did not run is not asked again", async () => {
  const room = finished({ topic: "Hiring" });
  const no = writer(() => undefined);
  await P.writePlan(room, names, no.ask);
  const failed = await settled(room);
  assert.equal(failed?.state, "failed");
  assert.equal(failed?.error, "the file was not written");
  assert.equal(failed?.answers?.length, 2);
  assert.match(no.asked[1].text, /is not there\. Write the plan into exactly that file now/);
  assert.equal((await P.planView(room)).writer, "athena");

  const fixes = writer((_req, i) => (i === 0 ? "just some notes\n" : PLAN)); // first not a plan, then fixed
  assert.deepEqual(await P.writePlan(room, names, fixes.ask), { ok: true });
  assert.equal((await settled(room))?.state, "ok");
  assert.match(fixes.asked[1].text, /is there, but it is not a plan the Plans tab shows/);
  assert.equal(readFileSync(localOf(P.getPlan(room)!.path), "utf8"), PLAN);

  const busy = finished({ topic: "Hiring" }); // the same meeting day and name: the next free name
  const b = writer(() => "fail");
  await P.writePlan(busy, names, b.ask);
  const d = await settled(busy);
  assert.deepEqual({ state: d?.state, error: d?.error, asked: b.asked.length }, { state: "failed", error: "the agent is busy", asked: 1 });
  assert.equal(d?.path, "/agents-hq/shared-lobby/plans/plan-hiring-2026-11-29-2-athena.md");
});

test("a plan being written for over an hour was lost (the hub restarted): shown as not written", async () => {
  const room = finished();
  H.patchRoom(room, { plan: { state: "writing", at: Date.now() - P.PLAN_WRITING_MAX_MS - 1000, writer: "athena", path: "/agents-hq/shared-lobby/plans/plan-x-athena.md" } });
  const v = await P.planView(room);
  assert.deepEqual({ state: v.plan?.state, error: v.plan?.error }, { state: "failed", error: "The writing was interrupted." });
});

test("/plan-write: only in a meeting whose first agent writes plans; it writes the minutes so far, then the plan, and the meeting goes on", async () => {
  assert.ok(!SC.commandsOf(true).some((c) => c.name === "/plan-write"));
  assert.ok(SC.commandsOf(true, true).some((c) => c.name === "/plan-write"));
  assert.ok(!SC.commandsOf(false, true).some((c) => c.name === "/plan-write"));
  assert.equal(SC.parseCommand("/plan-write", SC.commandsOf(true, true))?.command.name, "/plan-write");

  const room = newRoom(), sent: Record<string, unknown>[] = [];
  const w = writer(() => PLAN);
  const m = new MR.MeetingRoom({ room, participants: [ALL[0], ALL[1]], all: ALL, mode: "text", tz: "Europe/Berlin" }, {
    send: (_r, _topic, msg) => { sent.push(msg); }, close: () => {}, log: (r, e) => H.writeEvent(r, e),
    turn: async (a, text) => { const out = await w.ask(a, text); return { text: out.reply, failed: out.failed ?? null }; },
  });
  assert.equal(m.state().firstWritesPlans, true);
  DB.appendVoiceLog(room, Date.now(), "meeting.line", "athena", JSON.stringify({ speaker: "user", text: "Athena, the hiring plan?" }));
  DB.appendVoiceLog(room, Date.now(), "meeting.line", "athena", JSON.stringify({ speaker: "athena", text: "Two engineers in Q1." }));
  assert.equal(m.typed("/plan-write"), true);
  const doc = await (async () => { for (let i = 0; i < 300 && P.getPlan(room)?.state !== "ok"; i++) await new Promise((r) => setTimeout(r, 10)); return P.getPlan(room); })();
  assert.equal(doc?.state, "ok");
  assert.equal(doc?.writer, "athena");
  assert.equal(M.getMinutes(room)?.state, "ok"); // the minutes of the meeting so far
  assert.ok(w.asked.every((x) => x.agent === "athena") && w.asked.length === 2); // the minutes, the plan; the line itself went to nobody
  const notices = JSON.stringify(sent);
  assert.match(notices, /Athena writes the minutes of the meeting so far, then the plan/);
  assert.match(notices, /Athena wrote the plan: \/agents-hq\/shared-lobby\/plans\/plan-meeting-\d{4}-\d\d-\d\d-athena\.md/);
  assert.equal(m.ended, false);
  m.typed("/plan-write"); // a second time: refused, with why
  await new Promise((r) => setTimeout(r, 20));
  assert.match(JSON.stringify(sent), /This meeting has a plan already/);

  const other = new MR.MeetingRoom({ room: newRoom(), participants: [ALL[3], ALL[0]], all: ALL, mode: "text" }, { send: (_r, _t, msg) => { sent.push(msg); }, close: () => {}, log: (r, e) => H.writeEvent(r, e), turn: async () => ({ text: "", failed: null }) });
  assert.equal(other.state().firstWritesPlans, false);
});

test("/plan-write's minutes give way to an End that began meanwhile: the End's minutes stay, the plan is written from the ones of /plan-write", async () => {
  const room = finished();
  H.patchRoom(room, { minutes: undefined });
  const said: string[] = [];
  let endAt = 0;
  const ask = async (a: string, text: string) => {
    if (text.includes("Write them now")) { endAt = Date.now() + 1; M.putMinutes(room, { state: "writing", at: endAt, writer: "athena" }); return { reply: SECTIONS }; } // the End starts its own
    const file = fileIn(text)!;
    mkdirSync(dirname(localOf(file)), { recursive: true }); writeFileSync(localOf(file), PLAN);
    return { reply: "Written." };
  };
  assert.deepEqual(await P.minutesThenPlan(room, "athena", names, ask, (t) => said.push(t), 0), { ok: true });
  const doc = await (async () => { for (let i = 0; i < 300 && P.getPlan(room)?.state !== "ok"; i++) await new Promise((r) => setTimeout(r, 10)); return P.getPlan(room); })();
  assert.equal(doc?.state, "ok");
  assert.deepEqual({ state: H.roomDoc(room).minutes?.state, at: H.roomDoc(room).minutes?.at }, { state: "writing", at: endAt });
  assert.ok(said.some((s) => s.includes("wrote the plan")));
  assert.equal((await P.minutesThenPlan(finished({ participants: ["mnemosyne", "athena"] }), "mnemosyne", names, ask, () => {}) as { error: string }).error,
    "/plan-write: Mnemosyne, the first agent of this meeting, does not write plans (the plan-writing skill).");
});

after(() => { for (const d of [HQ, SKILLS]) if (existsSync(d)) rmSync(d, { recursive: true, force: true }); });
