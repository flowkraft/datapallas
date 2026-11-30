// What the chat pages send with pictures (transports.ts): a turn on the hub's OpenAI adapter (Mnemosyne's) puts them after the text
// as image_url parts; Athena's (Chat2DB) sends them as `images`. fetch is stubbed: no hub, no browser. Run with
// `npx --yes tsx@4.21.0 --test lib/chat/transports.test.ts`.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import type { Dispatch, SetStateAction } from "react";
import { chat2dbStreamOne, openaiStreamOne } from "./transports";
import type { ChatMessage } from "./types";

const PIC = "data:image/jpeg;base64,AA";
const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; });

type Sent = { url: string; body: Record<string, unknown> };
/** fetch answers `reply` (an SSE stream) and keeps what was sent. */
function capture(reply: string): Sent[] {
  const sent: Sent[] = [];
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(reply, { status: 200, headers: { "Content-Type": "text/event-stream" } });
  }) as typeof fetch;
  return sent;
}
function messages() {
  let now: ChatMessage[] = [{ id: "a", role: "assistant", content: "", status: "streaming" }];
  const set: Dispatch<SetStateAction<ChatMessage[]>> = (f) => { now = typeof f === "function" ? f(now) : f; };
  return { set, get: () => now };
}
const OK = 'data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n';

test("a turn on the OpenAI adapter: the text first, then the pictures as image_url parts", async () => {
  const sent = capture(OK);
  const m = messages();
  await openaiStreamOne(m.set, "a", "what is wrong here?", new AbortController().signal, "mnemosyne", [PIC]);
  assert.equal(sent[0].url, "/api/openai/mnemosyne/v1/chat/completions");
  assert.deepEqual(sent[0].body.messages, [{ role: "user", content: [{ type: "text", text: "what is wrong here?" }, { type: "image_url", image_url: { url: PIC } }] }]);
  assert.equal(m.get()[0].content, "ok");
  assert.equal(m.get()[0].status, "done");
});

test("no pictures: the message is the text, as before", async () => {
  const sent = capture(OK);
  await openaiStreamOne(messages().set, "a", "hi", new AbortController().signal, "mnemosyne");
  assert.deepEqual(sent[0].body.messages, [{ role: "user", content: "hi" }]);
});

test("Athena's turn: Chat2DB gets the pictures as `images`, none as an empty list", async () => {
  const sent = capture('data: {"type":"done","text_response":"ok"}\n\n');
  await chat2dbStreamOne(messages().set, "a", "chart this", new AbortController().signal, true, "db-northwind", [PIC]);
  await chat2dbStreamOne(messages().set, "a", "hi", new AbortController().signal, false, "");
  assert.equal(sent[0].url, "/api/chat2db");
  assert.deepEqual(sent[0].body, { question: "chart this", send_schema: true, connection_code: "db-northwind", images: [PIC] });
  assert.deepEqual(sent[1].body.images, []);
});
