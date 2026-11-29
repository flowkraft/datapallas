// node node_modules/tsx/dist/cli.mjs --test src/services/voice/meeting/minutes.test.ts   (from ui-startpage/, with the hub's packages installed:
// a throwaway SQLite in a temp folder, fake agents, no Letta Code, no model)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentInfo, TurnResult } from "./types";

// the hub's SQLite is data/ai-crew.db under the working folder: a temp one, before any module opens it
process.chdir(mkdtempSync(join(tmpdir(), "hub-minutes-test-")));

let M: typeof import("./minutes");
let H: typeof import("../history");
let R: typeof import("../rooms");
let L: typeof import("../lost");
let MT: typeof import("./meeting");
let S: typeof import("../start");
let T: typeof import("./types");
let DB: typeof import("../../../../lib/db");
before(async () => {
  [M, H, R, L, MT, S, T, DB] = await Promise.all([import("./minutes"), import("../history"), import("../rooms"), import("../lost"), import("./meeting"), import("../start"), import("./types"), import("../../../../lib/db")]);
});

const agent = (key: string): AgentInfo => ({ key, displayName: key[0].toUpperCase() + key.slice(1), description: "", voiceId: key });
const AGENTS = [agent("athena"), agent("hermes"), agent("apollo")];
const SECTIONS = "** Summary\n   - the plan was discussed\n\n** Decisions\n   - none\n\n** Action items\n   | Task | Owner | By |\n   |------+-------+----|\n   | write it | Hermes | - |\n\n** Open questions\n   - none";
let n = 0;
const newRoom = () => `voice-${1764400000000 + ++n}-${(0xabcdef00 + n).toString(16)}`;
const AT = Date.UTC(2026, 10, 29, 15, 30); // 16:30 in Berlin
/** A meeting's log written by hand, as a hub that stopped in the middle left it. */
function logOf(room: string, rows: { type: string; agent: string; ts?: number; [k: string]: unknown }[]) {
  rows.forEach((r, i) => { const { type, agent: a, ts, ...data } = r; DB.appendVoiceLog(room, ts ?? AT + i * 60_000, type, a, JSON.stringify(data)); });
}
const start = (extra: Record<string, unknown> = {}) => ({ type: "meeting.start", agent: "athena", participants: ["athena", "hermes"], mode: "text", tz: "Europe/Berlin", ...extra });
const line = (speaker: string, text: string) => ({ type: "meeting.line", agent: speaker === "user" ? "athena" : speaker, speaker, text });

test("the minutes' times are in the page's time zone, named; without one (or a wrong one) in UTC", () => {
  assert.deepEqual(M.stamp(AT, "Europe/Berlin"), { day: "2026-11-29", time: "16:30" });
  assert.deepEqual(M.stamp(AT), { day: "2026-11-29", time: "15:30" });
  assert.equal(M.zoneOf("Mars/Olympus"), undefined);
  assert.equal(M.zoneOf(42), undefined);
  assert.equal(M.zoneOf("Europe/Berlin"), "Europe/Berlin");
  const f = { room: "r", title: "Budget", mode: "voice" as const, startedAt: AT, endedAt: AT + 15 * 60_000, participants: [{ key: "athena", name: "Athena" }], observers: [], lines: [] };
  assert.match(M.header({ ...f, tz: "Europe/Berlin" }), /Date: 2026-11-29, 16:30-16:45 \(Europe\/Berlin\) · Voice/);
  assert.match(M.header(f), /Date: 2026-11-29, 15:30-15:45 \(UTC\)/);
  const room = newRoom();
  logOf(room, [start(), line("user", "hello")]);
  assert.equal(M.factsFromRows(room, H.rowsOf(room), (k) => k)?.tz, "Europe/Berlin");
});

test("End: the writer's failed turn is tried again after a pause, and the minutes are kept in the page's time zone", async () => {
  const room = newRoom(), asked: { agent: string; at: number }[] = [];
  let fails = 1;
  const m = new MT.Meeting([AGENTS[0], AGENTS[1]], {
    runTurn: async (a, text): Promise<TurnResult> => {
      asked.push({ agent: a.key, at: Date.now() });
      if (a.key === "athena" && text.includes("Minutes of Meeting for")) {
        if (fails-- > 0) return { reply: "", failed: "the agent is busy", speech: Promise.resolve() };
        return { reply: SECTIONS, speech: Promise.resolve() };
      }
      return { reply: "", speech: Promise.resolve() };
    },
    write: (e) => H.writeEvent(room, e), stopTurn: async () => {}, allAgents: AGENTS, room, limits: T.LIMITS, pauseMs: 300,
  }, { mode: "text", tz: "Europe/Berlin" });
  await m.userSaid("Athena, let us plan the budget.", "athena", true);
  m.end("ended");
  R.markClosing(room, m.closing);
  assert.equal(R.isClosing(room), true);
  await m.closing;
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(R.isClosing(room), false);
  const writes = asked.filter((x) => x.agent === "athena").slice(-2);
  assert.ok(writes[1].at - writes[0].at >= 290, `the retry waited ${writes[1].at - writes[0].at} ms`);
  const doc = M.getMinutes(room);
  assert.equal(doc?.state, "ok");
  assert.match(doc!.text!, /\(Europe\/Berlin\)/);
  assert.equal(H.rowsOf(room).find((e) => e.type === "meeting.start")?.data.tz, "Europe/Berlin");
});

test("Continue and Write minutes wait while a meeting is being wrapped up", async () => {
  const room = newRoom();
  logOf(room, [start(), line("user", "hello"), { type: "meeting.end", agent: "athena" }]);
  let done!: () => void;
  R.markClosing(room, new Promise<void>((r) => { done = r; }));
  const deps = { send: () => {}, turn: async () => ({ text: "", failed: null }), close: () => {} };
  const c = S.continueRoom(room, { device: "laptop", block: "" }, AGENTS, deps);
  assert.deepEqual(c, { ok: false, status: 409, error: R.WRAPPING });
  const w = M.writeStandalone(room, (k) => k, async () => ({ reply: "" }), false, R.isClosing(room) ? R.WRAPPING : undefined);
  assert.deepEqual(w, { ok: false, status: 409, error: R.WRAPPING });
  done();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(R.isClosing(room), false);
});

/** Fake agents for a lost meeting: the writer answers the minutes; every message is kept. */
function fakeTurns() {
  const got: { agent: string; text: string }[] = [];
  const turn = async (a: string, text: string) => { got.push({ agent: a, text }); return { text: text.includes("Minutes of Meeting for") && text.includes("Write them now") ? SECTIONS : "", failed: null }; };
  return { got, deps: { agents: () => AGENTS, turn, pauseMs: 0 } };
}

test("a meeting the hub lost in the middle is closed: its end logged, its minutes written up to when it was cut off, its members sent them", async () => {
  const room = newRoom(), now = AT + 30 * 60_000;
  logOf(room, [start(), line("user", "Hermes, the budget?"), { type: "meeting.cursor", agent: "hermes", n: 1 }, line("hermes", "Ten thousand."), { type: "meeting.cursor", agent: "hermes", n: 2 }]);
  const { got, deps } = fakeTurns();
  assert.equal(await L.closeLost(room, H.rowsOf(room), deps, now), "cut-off");
  const rows = H.rowsOf(room), end = rows.filter((e) => e.type === "meeting.end");
  assert.equal(end.length, 1);
  assert.equal(end[0].data.reason, L.LOST_REASON);
  const doc = M.getMinutes(room);
  assert.equal(doc?.state, "ok");
  assert.match(doc!.text!, /Date: 2026-11-29, 16:30-16:34 \(Europe\/Berlin\)/); // it ended when the last row was written, not now
  assert.equal(got[0].agent, "athena"); // the writer: the first participant
  assert.ok(got.some((g) => g.agent === "hermes" && g.text.includes("Here are the Minutes of Meeting")));
  assert.equal(await L.closeLost(room, H.rowsOf(room), deps, now), null); // closed: not lost any more
});

test("a meeting lost while its minutes were being written: written again, its end not logged twice", async () => {
  const room = newRoom(), now = AT + 30 * 60_000;
  logOf(room, [start(), line("user", "hello all"), { type: "meeting.end", agent: "athena" }]);
  M.putMinutes(room, { state: "writing", at: AT + 3 * 60_000, writer: "athena" });
  const { got, deps } = fakeTurns();
  assert.equal(await L.closeLost(room, H.rowsOf(room), deps, now), "wrapping");
  assert.equal(H.rowsOf(room).filter((e) => e.type === "meeting.end").length, 1);
  assert.equal(M.getMinutes(room)?.state, "ok");
  assert.ok(got.some((g) => g.agent === "hermes"));
});

test("what is not lost stays as it is: closed properly, a call, older than 6 hours; a continued part with nothing said keeps its minutes", async () => {
  const closed = newRoom();
  logOf(closed, [start(), line("user", "hi"), { type: "meeting.end", agent: "athena" }]);
  M.putMinutes(closed, { state: "ok", at: AT, writer: "athena", text: "* old" });
  const call = newRoom();
  logOf(call, [{ type: "call.start", agent: "athena", mode: "voice" }, { type: "user.typed", agent: "athena", text: "hi" }]);
  const old = newRoom();
  logOf(old, [start(), line("user", "hi")]);
  const { got, deps } = fakeTurns();
  for (const room of [closed, call]) assert.equal(await L.closeLost(room, H.rowsOf(room), deps, AT + 60_000), null);
  assert.equal(await L.closeLost(old, H.rowsOf(old), deps, AT + L.LOST_MS + 5 * 60_000), null);
  assert.equal(got.length, 0);

  const cont = newRoom();
  logOf(cont, [start(), line("user", "first part"), { type: "meeting.cursor", agent: "athena", n: 1 }, { type: "meeting.cursor", agent: "hermes", n: 1 }, { type: "meeting.end", agent: "athena" }, { type: "meeting.continue", agent: "athena" }]);
  M.putMinutes(cont, { state: "ok", at: AT, writer: "athena", text: "* the first part's minutes" });
  assert.equal(await L.closeLost(cont, H.rowsOf(cont), deps, AT + 60 * 60_000), "cut-off");
  assert.equal(M.getMinutes(cont)?.text, "* the first part's minutes");
  assert.equal(H.rowsOf(cont).filter((e) => e.type === "meeting.end").length, 2);
  assert.equal(got.length, 0); // nothing new was said: nobody is sent anything
});

test("at the hub's start: the lost meetings wait as being wrapped up until the agents are ready, then they are closed", async () => {
  const room = newRoom(), t0 = Date.now();
  logOf(room, [start(), line("user", "a line before the restart"), { type: "meeting.cursor", agent: "hermes", n: 0 }].map((r, i) => ({ ...r, ts: t0 - 60_000 + i })));
  assert.ok(L.lostMeetings().includes(room));
  let ready = false;
  const { deps } = fakeTurns();
  const run = L.closeLostMeetings({ deps, ready: () => ready, everyMs: 20 });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(R.isClosing(room), true);
  ready = true;
  const out = await run;
  assert.deepEqual(out.find((x) => x.room === room), { room, kind: "cut-off" });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(R.isClosing(room), false);
  assert.equal(M.getMinutes(room)?.state, "ok");
});
