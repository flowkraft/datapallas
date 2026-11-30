// The Actions window's sends (actions.ts), on a throwaway SQLite and actions file, with a stand-in for the agents' turns (no model is called):
// run with `npx --yes tsx@4.21.0 --test src/services/agent-actions/actions.test.ts` from ui-startpage.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let A: typeof import("./actions");
let hq = "";
before(async () => {
  process.env.AGENTS_LC_DIR = join(process.cwd(), "src", "agents-lc"); // the starter, before leaving the app's folder
  const tmp = mkdtempSync(join(tmpdir(), "actions-test-"));
  process.env.AGENTS_HQ_DIR = hq = join(tmp, "hq");
  process.chdir(tmp);
  A = await import("./actions");
});
const later = (ms: number) => new Promise((r) => setTimeout(r, ms));
const settle = () => later(50);
const file = (actions: Record<string, unknown>) => JSON.stringify({ actions }, null, 2);
async function writeActions(actions: Record<string, unknown>) {
  const cur = await A.loadFile();
  const r = await A.saveFile(file(actions), cur.version);
  assert.ok(r.ok, "saved");
}

test("a missing file starts from the starter, and its actions are read", async () => {
  const { path, actions, errors } = await A.loadActions();
  assert.equal(path, "/agents-hq/shared-lobby/actions/agent-actions.json");
  assert.deepEqual(errors, []);
  assert.ok(actions["status-line"], "the one-line status");
  assert.equal(actions["status-line"].ticked, undefined, "ticked when the window opens");
  assert.equal(actions["remember-what-matters"].ticked, false);
  assert.ok(readFileSync(join(hq, "shared-lobby", "actions", "agent-actions.json"), "utf8").includes('"actions"'));
});

test("what is wrong in the file is named, and the good actions stay", () => {
  const c = A.check(file({
    good: { title: "Good", text: ["Do it."] },
    "Bad Id": { title: "x", text: ["y"] },
    nobody: { title: "For nobody", text: ["z"], agents: ["zeus"] },
    wording: { title: "Own words", text: ["a"], own: { athena: "not a list" } },
  }), ["athena", "hermes"]);
  assert.deepEqual(Object.keys(c.actions), ["good"]);
  assert.equal(c.errors.length, 3);
  assert.match(c.errors.join(" "), /"Bad Id" must be 1 to 40/);
  assert.match(c.errors.join(" "), /"nobody\.agents" must be a list of agents: athena, hermes/);
  assert.match(A.check("{ nope").errors[0], /^Not valid JSON/);
});

test("each agent gets the actions for it in one turn, numbered, in its own wording; the rows move on to the answers", async () => {
  await writeActions({
    status: { title: "Status", text: ["Tell me in one line what you are on."] },
    board: { title: "Board", text: ["Tidy your board."], agents: ["athena"], own: { athena: ["Athena, tidy your board."] } },
  });
  const calls: { agent: string; text: string }[] = [];
  const r = await A.sendActions(["status", "board"], ["athena", "hermes"], async (agent, text, onStart) => {
    calls.push({ agent, text }); await later(5); onStart();
    return { text: `${agent}: done`, failed: null };
  }, async (agent) => agent === "hermes");
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.batch.rows.map((x) => [x.agent, x.status, x.actions.join("+")]), [["athena", "sending", "status+board"], ["hermes", "queued", "status"]]);
  await settle();
  const athena = calls.find((c) => c.agent === "athena")!.text, hermes = calls.find((c) => c.agent === "hermes")!.text;
  assert.match(athena, /^\[Message from the user, sent with the Actions button of the AI Hub \(batch [a-z0-9-]+\)\. It holds 2 actions\./);
  assert.match(athena, /one short line per action/);
  assert.match(athena, /1\. Status\nTell me in one line what you are on\.\n\n2\. Board\nAthena, tidy your board\.$/);
  assert.match(hermes, /It holds one action\.[\s\S]*\n\nStatus\nTell me in one line/);
  const b = A.batchOf(r.batch.id)!;
  assert.deepEqual(b.rows.map((x) => [x.status, x.reply]), [["replied", "athena: done"], ["replied", "hermes: done"]]);
  assert.equal(A.recentBatches(1)[0].id, r.batch.id);
});

test("an agent none of the actions is for is skipped; a failed turn says why", async () => {
  await writeActions({ only: { title: "Only Athena", text: ["Do it."], agents: ["athena"] } });
  const r = await A.sendActions(["only"], ["athena", "apollo"], async () => ({ text: "", failed: "the model is not reachable" }), async () => false);
  assert.ok(r.ok);
  if (!r.ok) return;
  await settle();
  const rows = A.batchOf(r.batch.id)!.rows;
  assert.deepEqual(rows.map((x) => [x.agent, x.status]), [["athena", "failed"], ["apollo", "skipped"]]);
  assert.equal(rows[0].error, "the model is not reachable");
});

test("what a send cannot be is refused before anything goes", async () => {
  const never: A_Run = async () => { throw new Error("no turn may start"); };
  assert.deepEqual(await A.sendActions([], ["athena"], never), { ok: false, status: 400, error: "Pick at least one action and one agent." });
  assert.equal((await A.sendActions(["only"], ["zeus"], never) as { status: number }).status, 404);
  assert.match((await A.sendActions(["gone"], ["athena"], never) as { error: string }).error, /There is no action gone/);
  assert.equal((await A.sendActions(Array.from({ length: 31 }, (_, i) => `a${i}`), ["athena"], never) as { status: number }).status, 400);
});
type A_Run = import("./actions").RunAction;

test("a restart fails the turns it ended; a late answer does not undo that", async () => {
  await writeActions({ status: { title: "Status", text: ["One line."] } });
  let answer: (v: { text: string; failed: null }) => void = () => {};
  const r = await A.sendActions(["status"], ["mnemosyne"], (_a, _t, onStart) => { onStart(); return new Promise((res) => { answer = res; }); }, async () => false);
  assert.ok(r.ok);
  if (!r.ok) return;
  await settle();
  assert.equal(A.batchOf(r.batch.id)!.rows[0].status, "received");
  assert.equal(A.failUnfinishedAtStart(), 1);
  answer({ text: "late", failed: null });
  await settle();
  const row = A.batchOf(r.batch.id)!.rows[0];
  assert.equal(row.status, "failed");
  assert.match(row.error ?? "", /restarted/);
});

test("the editor saves over the version it loaded only", async () => {
  const a = await A.loadFile();
  assert.ok((await A.saveFile(file({ one: { title: "One", text: ["x"] } }), a.version)).ok);
  const late = await A.saveFile(file({ two: { title: "Two", text: ["y"] } }), a.version);
  assert.equal(late.ok, false);
  if (!late.ok) assert.match(late.text, /"one"/);
});

test("only the newest 30 sends are kept", async () => {
  await writeActions({ status: { title: "Status", text: ["One line."] } });
  for (let i = 0; i < 32; i++) await A.sendActions(["status"], ["athena"], async () => ({ text: "ok", failed: null }), async () => false);
  await settle();
  assert.equal(A.recentBatches(100).length, A.KEEP_BATCHES);
});
