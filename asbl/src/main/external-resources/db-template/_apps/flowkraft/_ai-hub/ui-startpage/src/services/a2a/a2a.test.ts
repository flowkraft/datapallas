// The agents' messages to each other (a2a.ts), on a throwaway SQLite, with stand-ins for the agents' turns and queue (no model is called):
// run with `npx --yes tsx@4.21.0 --test src/services/a2a/a2a.test.ts` from ui-startpage.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let A: typeof import("./a2a");
let DB: typeof import("../../../lib/db");
type Call = { agent: string; text: string; label: string };
let calls: Call[] = [];
let answer: (agent: string, text: string) => Promise<{ text: string; failed: string | null }>;
before(async () => {
  process.chdir(mkdtempSync(join(tmpdir(), "a2a-test-")));
  [A, DB] = await Promise.all([import("./a2a"), import("../../../lib/db")]);
});
beforeEach(() => {
  calls = [];
  answer = async (agent) => ({ text: `${agent} says: done`, failed: null });
  A.setA2aDeps({
    agents: () => ["athena", "hephaestus", "hermes", "apollo", "mnemosyne"],
    busy: async () => false,
    sleep: async () => {},
    turn: async (agent, text, onStart, label) => { calls.push({ agent, text, label }); onStart(); return answer(agent, text); },
  });
});
const later = () => new Promise((r) => setTimeout(r, 30));
const sent = (r: ReturnType<typeof import("./a2a").sendMessage>) => { assert.ok(r.ok, JSON.stringify(r)); return r as { ok: true; id: string; done: Promise<void> }; };

test("a message: the colleague answers in a turn of its own, and the answer goes back to the sender", async () => {
  const r = sent(A.sendMessage("athena", "hermes", "Which port does the sales app listen on?"));
  await r.done; await later();
  assert.deepEqual(calls.map((c) => c.agent), ["hermes", "athena"]);
  assert.match(calls[0].text, /^\[Message from Athena, a colleague agent \(not the user\), id a2a-[a-z0-9]+-[0-9a-f]{6}\. Your answer is sent back to Athena automatically/);
  assert.match(calls[0].text, /\]\n\nWhich port does the sales app listen on\?$/);
  assert.equal(calls[0].label, "a message of Athena");
  assert.match(calls[1].text, new RegExp(`^\\[Reply from Hermes to your message ${r.id}, a colleague agent \\(not the user\\)\\. That ends the exchange`));
  assert.match(calls[1].text, /\n\nhermes says: done$/);
  const m = A.messageOf(r.id)!;
  assert.equal(m.status, "answered");
  assert.equal(m.delivered, true);
  assert.ok(m.startedAt && m.doneAt);
});

test("what is refused, and why", () => {
  assert.deepEqual(A.sendMessage("athena", "athena", "hi there"), { ok: false, status: 400, error: "a message to yourself is not sent" });
  const unknown = A.sendMessage("athena", "zeus", "hi there");
  assert.equal(unknown.ok, false);
  if (!unknown.ok) { assert.equal(unknown.status, 404); assert.match(unknown.error, /they are: hephaestus, hermes, apollo, mnemosyne/); }
  assert.equal((A.sendMessage("agent-none", "hermes", "hi") as { status: number }).status, 403);
  assert.equal((A.sendMessage("athena", "hermes", "   ") as { status: number }).status, 400);
  assert.equal((A.sendMessage("athena", "hermes", "x".repeat(A.TEXT_MAX + 1)) as { status: number }).status, 400);
});

test("limits: 3 waiting for one colleague; 6 to the same colleague in 10 minutes", async () => {
  const open: (() => void)[] = [];
  answer = () => new Promise((res) => open.push(() => res({ text: "ok", failed: null })));
  const first = [1, 2, 3].map((i) => sent(A.sendMessage(["athena", "hermes", "apollo"][i - 1], "mnemosyne", `question ${i}`)));
  const over = A.sendMessage("hephaestus", "mnemosyne", "question 4");
  assert.equal(over.ok, false);
  if (!over.ok) { assert.equal(over.status, 429); assert.match(over.error, /Mnemosyne already has 3 messages waiting/); }
  // let them through, one exchange at a time (each answer, then its way back)
  while (A.a2aCleanInfo().pending) { await later(); open.splice(0).forEach((f) => f()); }
  await Promise.all(first.map((f) => f.done));
  answer = async () => ({ text: "ok", failed: null });
  for (let i = 0; i < 5; i++) await sent(A.sendMessage("athena", "mnemosyne", `more ${i}`)).done; // with "question 1": athena's 6 to mnemosyne
  const pair = A.sendMessage("athena", "mnemosyne", "more 5");
  assert.equal(pair.ok, false);
  if (!pair.ok) assert.match(pair.error, /you sent Mnemosyne 6 messages in the last 10 minutes/);
  await later();
});

test("the colleague's turn waits while other turns wait for it (the user's first)", async () => {
  let busyFor = 3, slept = 0;
  A.setA2aDeps({ busy: async () => busyFor-- > 0, sleep: async () => { slept++; } });
  await sent(A.sendMessage("hermes", "apollo", "Is the build green?")).done;
  assert.equal(slept, 3);
  assert.equal(calls[0].agent, "apollo");
  await later();
});

test("no answer: the sender is told so", async () => {
  answer = async (agent) => (agent === "hephaestus" ? { text: "", failed: "the agent is not ready yet" } : { text: "noted", failed: null });
  const r = sent(A.sendMessage("hermes", "hephaestus", "Please check the cube."));
  await r.done; await later();
  const m = A.messageOf(r.id)!;
  assert.equal(m.status, "failed");
  assert.equal(m.error, "the agent is not ready yet");
  assert.match(calls[1].text, new RegExp(`^\\[Your message ${r.id} to Hephaestus got no answer: the agent is not ready yet\\.`));
  assert.equal(m.delivered, true);
});

test("how a message is going: the sender sees the answer, the colleague the asker, nobody else anything", async () => {
  const r = sent(A.sendMessage("apollo", "athena", "Which connection holds the invoices?"));
  await r.done; await later();
  assert.deepEqual(A.statusFor("apollo", r.id), { id: r.id, to: "athena", status: "answered", reply: "athena says: done", delivered: true });
  assert.deepEqual(A.statusFor("athena", r.id), { id: r.id, from: "apollo", status: "answered" });
  assert.equal(A.statusFor("hermes", r.id), null);
});

test("a restart: a cut-off exchange runs again, an answer not yet back goes to its sender", async () => {
  const now = Date.now();
  DB.dbRun("INSERT INTO a2a_message (id, at, from_agent, to_agent, status, data) VALUES (?, ?, ?, ?, ?, ?)", "a2a-cut-1", now, "athena", "hermes", "working", JSON.stringify({ text: "cut off", startedAt: now }));
  DB.dbRun("INSERT INTO a2a_message (id, at, from_agent, to_agent, status, data) VALUES (?, ?, ?, ?, ?, ?)", "a2a-cut-2", now, "apollo", "mnemosyne", "answered", JSON.stringify({ text: "q", reply: "the answer" }));
  assert.equal(await A.recoverAtStart(() => true), 2);
  await later(); await later();
  assert.equal(A.messageOf("a2a-cut-1")!.status, "answered");
  assert.equal(A.messageOf("a2a-cut-1")!.delivered, true);
  assert.equal(A.messageOf("a2a-cut-2")!.delivered, true);
  assert.deepEqual(calls.map((c) => c.agent).sort(), ["apollo", "athena", "hermes"]);
});

test("the log: newest first, searched; Delete All waits until nothing is on its way", async () => {
  const hits = A.listMessages("invoices", 1, 10);
  assert.equal(hits.total, 1);
  assert.equal(hits.items[0].from, "apollo");
  assert.ok(A.listMessages("", 1, 10).items.length <= 10);
  const open: (() => void)[] = [];
  answer = () => new Promise((res) => open.push(() => res({ text: "ok", failed: null })));
  const r = sent(A.sendMessage("athena", "hephaestus", "Last one."));
  await later();
  assert.deepEqual(A.cleanA2a(), { ok: false, pending: 1 });
  while (A.a2aCleanInfo().pending) { open.splice(0).forEach((f) => f()); await later(); }
  await r.done;
  const n = A.a2aCleanInfo().messages;
  assert.deepEqual(A.cleanA2a(), { ok: true, deleted: n });
  assert.equal(A.listMessages("", 1, 10).total, 0);
});
