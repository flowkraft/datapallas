// npx --yes tsx@4.21.0 --test src/services/letta-code/autoCompactRules.test.ts   (from ui-startpage/: no packages, no agent, no model)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_THRESHOLD, checkSize, compactPointOfWindow, fmt, modelCapOf, parseTokens, pick, readCommand, settingsOf, windowForThreshold, windowOf,
} from "./autoCompactRules";

test("the window of a threshold puts Letta Code's compaction point exactly there (its reserve: 16,384, or 20 % of a small window)", () => {
  assert.equal(windowForThreshold(160_000), 176_384);
  assert.equal(compactPointOfWindow(176_384), 160_000);
  assert.equal(windowForThreshold(50_000), 62_499); // a small window: the reserve is 20 % of it
  assert.equal(compactPointOfWindow(62_499), 50_000);
  for (const t of [50_000, 50_001, 64_000, 65_535, 65_536, 65_537, 95_000, 111_615, 300_000, 1_000_000]) {
    assert.equal(compactPointOfWindow(windowForThreshold(t)), t, `threshold ${t}`);
    assert.ok(compactPointOfWindow(windowForThreshold(t) - 1) < t, `threshold ${t}: the smallest such window`);
  }
});

test("the agent's window is at most the model's; no threshold: the model's own; never Letta Code's legacy 128,000", () => {
  assert.equal(windowOf(160_000, 400_000), 176_384);
  assert.equal(windowOf(300_000, 200_000), 200_000);
  assert.equal(windowOf(null, 400_000), 400_000);
  assert.equal(windowOf(111_616, 400_000), 127_999); // 128,000 would be replaced by the model's window
  assert.equal(windowOf(111_616, 128_000), 128_000); // the model's own 128,000 is kept as it is
});

test("the threshold: own value, else the model's default when the global one is above it or off, else the global one", () => {
  const s = { global: 160_000, agents: { athena: 300_000 } };
  assert.deepEqual(pick(s, "athena", "opencode-go/claude-haiku-5-5"), { threshold: 300_000, source: "own" });
  assert.deepEqual(pick(s, "hermes", "opencode-go/claude-haiku-5-5"), { threshold: 95_000, source: "model" });
  assert.deepEqual(pick(s, "hermes", "anthropic/claude-haiku-5-5"), { threshold: 95_000, source: "model" });
  assert.deepEqual(pick(s, "hermes", "opencode-go/deepseek-v4.1-flash"), { threshold: 160_000, source: "global" });
  assert.deepEqual(pick({ global: 80_000, agents: {} }, "hermes", "anthropic/claude-haiku-5-5"), { threshold: 80_000, source: "global" }); // a lower global value wins
  assert.deepEqual(pick({ global: null, agents: {} }, "hermes", "openrouter/x"), { threshold: null, source: "off" });
  assert.deepEqual(pick({ global: null, agents: {} }, "hermes", "anthropic/claude-haiku-5-5"), { threshold: 95_000, source: "model" });
  assert.equal(modelCapOf("openai/gpt-6-luna"), null);
});

test("the stored settings: nothing stored is the default 160K, off stays off, sizes below the smallest are left out", () => {
  assert.deepEqual(settingsOf(null), { global: DEFAULT_THRESHOLD, agents: {}, stored: false });
  assert.deepEqual(settingsOf({ global: null, agents: {} }), { global: null, agents: {}, stored: true });
  assert.deepEqual(settingsOf({ global: 200_000, agents: { athena: 300_000, hermes: 10, x: "1" } }), { global: 200_000, agents: { athena: 300_000 }, stored: true });
  assert.deepEqual(settingsOf({ agents: { athena: 300_000 }, windows: {} }), { global: DEFAULT_THRESHOLD, agents: { athena: 300_000 }, stored: false }); // own values, no global one chosen
});

test("sizes as typed", () => {
  assert.equal(parseTokens("150k"), 150_000);
  assert.equal(parseTokens(" 1.5M "), 1_500_000);
  assert.equal(parseTokens("160 K"), 160_000);
  assert.equal(parseTokens("150000"), 150_000);
  assert.equal(parseTokens("lots"), null);
  assert.equal(checkSize("40k"), "That is too small: the smallest value is 50K.");
  assert.match(String(checkSize("500k", 400_000)), /largest value is 383\.6K/);
  assert.equal(checkSize("383.6k", 400_000), 383_600);
  assert.equal(fmt(176_384), "176.4K");
});

test("the /autocompact command", () => {
  const agentOf = (w: string) => (["athena", "Athena"].includes(w) ? "athena" : null);
  assert.equal(readCommand("hello", agentOf), null);
  assert.equal(readCommand("/autocompactx 150k", agentOf), null);
  assert.deepEqual(readCommand("/autocompact", agentOf), { do: "show", agent: null });
  assert.deepEqual(readCommand("/autocompact 150k", agentOf), { do: "set", agent: null, size: "150k" });
  assert.deepEqual(readCommand("/autocompact 300k --Athena", agentOf), { do: "set", agent: "athena", size: "300k" });
  assert.deepEqual(readCommand("/AUTOCOMPACT --athena off", agentOf), { do: "off", agent: "athena" });
  assert.deepEqual(readCommand("/autocompact reset", agentOf), { do: "reset", agent: null });
  assert.deepEqual(readCommand("/autocompact help", agentOf), { do: "help" });
  assert.deepEqual(readCommand("/autocompact 150k --zeus", agentOf), { do: "unknown-agent", word: "zeus" });
});
