// Feedback on messages (feedback.ts), on a throwaway SQLite: run with `npx --yes tsx@4.21.0 --test src/services/feedback/feedback.test.ts`.
// The hub's database is cwd/data/ai-crew.db, so the test moves to a temp folder before anything opens it.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let F: typeof import("./feedback");
let P: typeof import("../voice/protocol");
let DB: typeof import("../../../lib/db");
before(async () => {
  process.chdir(mkdtempSync(join(tmpdir(), "feedback-test-")));
  [F, P, DB] = await Promise.all([import("./feedback"), import("../voice/protocol"), import("../../../lib/db")]);
});
const names = (k: string) => k.charAt(0).toUpperCase() + k.slice(1);
const block = (agent: string) => F.feedbackBlock(F.takeFeedback(agent), agent, names);

test("a reaction on an agent's reply goes to that agent only, once", () => {
  const reply = "Here are the three reports that failed last night, with their errors.";
  assert.deepEqual(F.setReact("chat:athena", "user", reply, "athena", "👍", ["athena"]), { ok: true });
  const { marks } = F.feedbackOf("chat:athena");
  assert.equal(marks.length, 1);
  assert.equal(marks[0].reacts.user, "👍");
  const b = block("athena");
  assert.match(b, /^\[Feedback since your last turn/);
  assert.match(b, /- 👍 from the user on your reply «Here are the three reports that failed last night, with their errors\.»/);
  assert.equal(block("athena"), "", "told once");
});

test("a reaction given and taken back before the turn tells nothing, and the mark goes", () => {
  const reply = "The dashboard is ready on the Explore Data page.";
  F.setReact("chat:hermes", "user", reply, "hermes", "😀", ["hermes"]);
  F.setReact("chat:hermes", "user", reply, "hermes", null, ["hermes"]);
  assert.equal(F.feedbackOf("chat:hermes").marks.length, 0);
  assert.equal(block("hermes"), "");
});

test("only the six reactions; nobody reacts to their own message", () => {
  assert.equal(F.setReact("chat:athena", "user", "some words here", "athena", "🙂", []).ok, false);
  assert.equal(F.setReact("chat:athena", "user", "some words here", "user", "👍", []).ok, false);
});

test("WhisperJunk on the user's line in a meeting: every member but the one who marked it is told", () => {
  const room = "room:voice-1-aaaaaaaa", noise = "Thank you for watching, see you next time.";
  F.setJunk(room, "athena", noise, true, ["athena", "hermes"]);
  assert.equal(block("athena"), "", "the marker is not told");
  assert.match(block("hermes"), /- WhisperJunk: Athena marked the user's message «Thank you for watching, see you next time\.» as speech-to-text noise\. Ignore that message/);
  F.setJunk(room, "user", noise, false, ["athena", "hermes"]);
  assert.match(block("athena"), /- Not junk: the user took the WhisperJunk mark off the user's message/);
  assert.equal(F.feedbackOf(room).marks.length, 0);
});

test("a chat's correction is kept, and the agent hears only the newest words", () => {
  const sent = "Send the Orion report to the sails team";
  F.setEdit("chat:athena", sent, "Send the Orion report to the sales tea", true, ["athena"]);
  F.setEdit("chat:athena", sent, "Send the Orion report to the sales team", true, ["athena"]);
  const { edits } = F.feedbackOf("chat:athena");
  assert.equal(edits.length, 1);
  assert.equal(edits[0].to, "Send the Orion report to the sales team");
  const b = block("athena");
  assert.equal(b.split("\n").filter((l) => l.startsWith("- Edited")).length, 1);
  assert.match(b, /it now reads «Send the Orion report to the sales team»\. It was spoken/);
});

test("what a failed turn took is given back for the next one", () => {
  F.setReact("chat:apollo", "user", "The page now loads in one second.", "apollo", "😍", ["apollo"]);
  const took = F.takeFeedback("apollo");
  assert.equal(took.length, 1);
  assert.equal(F.takeFeedback("apollo").length, 0);
  F.giveBackFeedback("apollo", took);
  assert.match(block("apollo"), /😍 from the user on your reply/);
});

test("an agent's WhisperJunk marks the user's newest line, or the one its quote opens", () => {
  const lines = [
    { who: "user", text: "Show me the sales by region for March" },
    { who: "athena", text: "Here they are." },
    { who: "user", text: "thank you for watching" },
  ];
  assert.deepEqual(F.agentMark("room:voice-2-bbbbbbbb", "athena", { kind: "junk" }, undefined, lines, ["athena", "hermes"]), { ok: true });
  assert.ok(F.feedbackOf("room:voice-2-bbbbbbbb").marks[0].junk);
  assert.equal(F.feedbackOf("room:voice-2-bbbbbbbb").marks[0].excerpt, "thank you for watching");
  F.agentMark("room:voice-2-bbbbbbbb", "hermes", { kind: "react", emoji: "👍" }, "Show me the sales", lines, ["athena", "hermes"]);
  const r = F.feedbackOf("room:voice-2-bbbbbbbb").marks.find((m) => m.reacts.hermes);
  assert.equal(r?.excerpt, "Show me the sales by region for March");
  assert.equal(F.agentMark("room:voice-2-bbbbbbbb", "athena", { kind: "junk" }, "Here they are", lines, []).ok, false, "only the user's lines are junk");
});

test("the protocol lines an agent writes for it", () => {
  assert.deepEqual(P.parseProtocolLine("WhisperJunk"), { kind: "junk" });
  assert.deepEqual(P.parseProtocolLine("WhisperJunk: «thank you for watching»"), { kind: "junk", words: "thank you for watching" });
  assert.deepEqual(P.parseProtocolLine("React: 👍"), { kind: "react", emoji: "👍" });
  assert.deepEqual(P.parseProtocolLine("React: 😀 «the plan for tomorrow»"), { kind: "react", emoji: "😀", words: "the plan for tomorrow" });
  assert.equal(P.parseProtocolLine("React: 🙂"), null);
  assert.equal(P.parseProtocolLine("WhisperJunk: short"), null);
  const s = P.splitProtocol("Fine.\nReact: 👍\nWhisperJunk");
  assert.equal(s.text, "Fine.");
  assert.deepEqual(s.found.map((p) => p.kind), ["react", "junk"]);
});

test("an agent's history cleaned takes its chat's marks, corrections and untold feedback; nobody else's", () => {
  const answer = "Here are the five customers with the most revenue, from their orders' lines.";
  F.setReact("chat:athena", "user", answer, "athena", "👍", ["athena"]);
  F.setEdit("chat:athena", "Who are our five best customers by revenue?", "Who are our five best customers by revenue, all time?", false, ["athena"]);
  F.setReact("chat:hermes", "user", "The dashboard is ready.", "hermes", "😀", ["hermes"]);
  assert.ok(F.feedbackOf("chat:athena").marks.length && F.feedbackOf("chat:athena").edits.length);
  F.forgetChatFeedback("athena");
  assert.deepEqual(F.feedbackOf("chat:athena"), { marks: [], edits: [] });
  assert.equal(block("athena"), "", "nothing left to tell");
  assert.equal(F.feedbackOf("chat:hermes").marks.length, 1, "another agent's chat keeps its marks");
  assert.match(block("hermes"), /- 😀 from the user/);
  // the same reaction after the clean is a new one, not a take-back
  F.setReact("chat:athena", "user", answer, "athena", "👍", ["athena"]);
  assert.equal(F.feedbackOf("chat:athena").marks[0]?.reacts.user, "👍");
});

test("a meeting's marks go with the meeting", () => {
  F.setReact("room:voice-3-cccccccc", "user", "Good idea, let us do that.", "hermes", "👍", ["hermes"]);
  assert.equal(F.feedbackOf("room:voice-3-cccccccc").marks.length, 1);
  DB.deleteVoiceRooms(["voice-3-cccccccc"]);
  assert.equal(F.feedbackOf("room:voice-3-cccccccc").marks.length, 0);
});
