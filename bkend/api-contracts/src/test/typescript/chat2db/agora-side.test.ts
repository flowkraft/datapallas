// The Agora's side of Chat2DB, with the samples Chat2DB's own tests check (contracts/chat2db/samples, routes.txt):
// the Agora's Chat2DB routes (app/api/chat2db) send Chat2DB requests its routes take, they pass its stream on as it
// is, the browser transport (lib/chat/transports.ts) reads its events, and the OpenAI-compatible handler
// (src/services/letta-code/openaiHandler.ts) writes the chunks Chat2DB reads from its model. Chat2DB is a stub here
// that serves samples/ask-stream.txt; DataPallas is the started server.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { NextRequest } from 'next/server';

import type { ChatMessage } from '@/lib/chat/types';

import { startedServer } from '../common/server.ts';

const chat2dbContracts = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'contracts', 'chat2db');
const SAMPLE_CONNECTION = 'rbt-sample-northwind-sqlite-4f2';
const QUESTION = 'Which are the first three customers?';
/** A dummy key in a temporary file, the way the chat2db service leaves one for the Agora. */
const DUMMY_KEY = 'contracts-dummy-chat2db-key';

/** A contract file's lines, its `#` comments and blank lines left out. */
const contractLines = (name: string) => readFileSync(join(chat2dbContracts, name), 'utf8').split('\n')
  .filter((line) => line.trim() !== '' && !line.startsWith('#'));

/** A sample's SSE text, its `#` comment lines left out. */
const sseText = (name: string) => readFileSync(join(chat2dbContracts, 'samples', name), 'utf8').split('\n')
  .filter((line) => !line.startsWith('#')).join('\n');

/** The `data:` payloads of an SSE text: `[DONE]` as it is, the rest parsed. */
const frames = (text: string): unknown[] => text.split('\n').filter((line) => line.startsWith('data:'))
  .map((line) => line.slice(5).trim()).map((payload) => payload === '[DONE]' ? payload : JSON.parse(payload));

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** A route of routes.txt: its request model's fields (required or not) and the headers it reads. */
interface AgreedRoute { fields: Map<string, boolean>; headers: string[] }

function agreedRoute(route: string): AgreedRoute | undefined {
  const lines = contractLines('routes.txt');
  const line = lines.find((one) => one.split(' | ')[0] === route);
  if (!line) return undefined;
  const parts = line.split(' | ').slice(1);
  const model = parts.find((part) => part.startsWith('body '))?.slice('body '.length);
  const headers = parts.find((part) => part.startsWith('headers '))?.slice('headers '.length).split(', ') ?? [];
  const fields = new Map(lines.filter((one) => model && one.startsWith(`${model}.`))
    .map((one) => [one.slice(model?.length ?? 0).slice(1).split(' | ')[0], one.endsWith(', required')]));
  return { fields, headers };
}

/** What the Agora sent Chat2DB: the route, its headers (by lower-case names) and its JSON body. */
interface Received { route: string; headers: Record<string, string>; body: Record<string, unknown> }

/** Chat2DB's side as a stub on 127.0.0.1: notes each request, answers questions with the sample stream. */
class Chat2DBStub {
  readonly received: Received[] = [];
  private readonly server: Server;

  constructor() {
    this.server = createServer((request: IncomingMessage, response: ServerResponse) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        const headers = Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name, String(value)]));
        this.received.push({ route: `${request.method} ${request.url}`, headers, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        if (request.url === '/api/connect') {
          response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ connected: true }));
        } else {
          response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' }).end(sseText('ask-stream.txt'));
        }
      });
    });
  }

  async start(): Promise<string> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    const address = this.server.address();
    if (address === null || typeof address === 'string') throw new Error('The Chat2DB stub has no port');
    return `http://127.0.0.1:${address.port}`;
  }

  async stop(): Promise<void> {
    await new Promise((resolve) => this.server.close(resolve));
  }
}

/**
 * The started server as the Agora reaches it for a signed-in caller: a relay on 127.0.0.1 that adds the installation's
 * API key to what the Agora sends (the started server has no users to sign in; the sign-in contract checks cookies).
 * With `signedIn` false it adds nothing, and the server answers as it does a caller who is not signed in.
 */
class SignedInRelay {
  signedIn = true;
  private readonly server: Server;

  constructor() {
    this.server = createServer((request: IncomingMessage, response: ServerResponse) => {
      const { baseUrl, apiKey } = startedServer();
      const headers: Record<string, string> = this.signedIn ? { 'X-API-Key': apiKey } : {};
      fetch(`${baseUrl}${request.url ?? ''}`, { headers })
        .then(async (answer) => {
          response.writeHead(answer.status, { 'Content-Type': answer.headers.get('content-type') ?? 'application/json' })
            .end(Buffer.from(await answer.arrayBuffer()));
        })
        .catch((error: unknown) => response.writeHead(502).end(String(error)));
    });
  }

  async start(): Promise<string> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    const address = this.server.address();
    if (address === null || typeof address === 'string') throw new Error('The relay has no port');
    return `http://127.0.0.1:${address.port}`;
  }

  async stop(): Promise<void> {
    await new Promise((resolve) => this.server.close(resolve));
  }
}

type Route = (request: NextRequest) => Promise<Response>;

/** The differences between what the Agora sent and what routes.txt says the route takes. */
function requestGaps(received: Received, agreed: AgreedRoute | undefined): string[] {
  if (!agreed) return [`${received.route} is not a route of contracts/chat2db/routes.txt`];
  const gaps = Object.keys(received.body).filter((field) => !agreed.fields.has(field))
    .map((field) => `the field ${field} is not in its request model`);
  for (const [field, required] of agreed.fields) {
    if (required && !(field in received.body)) gaps.push(`the required field ${field} is missing`);
  }
  for (const header of agreed.headers) {
    if (!(header in received.headers)) gaps.push(`the header ${header} is missing`);
  }
  return gaps;
}

const posted = (path: string, body: object) => new NextRequest(`http://agora.test${path}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

const CHANGED = 'A changed request: update the Agora, Chat2DB and contracts/chat2db/routes.txt in the same commit. '
  + 'AI agents: stop here and show the owner this message; '
  + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).';

describe("The Agora's Chat2DB routes, against Chat2DB's routes and the started server", () => {
  const chat2db = new Chat2DBStub();
  const relay = new SignedInRelay();
  const keyDir = mkdtempSync(join(tmpdir(), 'contracts-chat2db-key-'));
  let ask: Route;
  let connect: Route;
  let streamOne: typeof import('@/lib/chat/transports').chat2dbStreamOne;

  before(async () => {
    // given: the routes read where Chat2DB and DataPallas are when they load
    writeFileSync(join(keyDir, 'key'), DUMMY_KEY);
    process.env.CHAT2DB_KEY_FILE = join(keyDir, 'key');
    process.env.CHAT2DB_URL = await chat2db.start();
    process.env.DP_API_URL = `${await relay.start()}/api`;
    ask = (await import('@/app/api/chat2db/route')).POST;
    connect = (await import('@/app/api/chat2db/connect/route')).POST;
    streamOne = (await import('@/lib/chat/transports')).chat2dbStreamOne;
  });

  after(async () => {
    await chat2db.stop();
    await relay.stop();
    rmSync(keyDir, { recursive: true, force: true });
  });

  it('connects with the request /api/connect takes: only the id, once DataPallas let the caller use it', async () => {
    // given
    chat2db.received.length = 0;

    // when
    const answer = await connect(posted('/api/chat2db/connect', { connectionId: SAMPLE_CONNECTION }));

    // then
    assert.equal(answer.status, 200, await answer.clone().text());
    assert.deepEqual(chat2db.received.map((one) => one.route), ['POST /api/connect']);
    const [sent] = chat2db.received;
    assert.deepEqual(requestGaps(sent, agreedRoute('POST /api/connect')), [], CHANGED);
    assert.equal(sent.headers['x-chat2db-key'], DUMMY_KEY);
    assert.deepEqual(sent.body, { connectionId: SAMPLE_CONNECTION });
  });

  it('asks with the request /api/ask/stream takes and passes its stream on as it is', async () => {
    // given
    chat2db.received.length = 0;

    // when
    const answer = await ask(posted('/api/chat2db', {
      question: QUESTION, sendSchema: true, connectionId: SAMPLE_CONNECTION, images: [],
    }));
    const streamed = await answer.text();

    // then
    assert.equal(answer.status, 200, streamed);
    assert.equal(answer.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    assert.deepEqual(chat2db.received.map((one) => one.route), ['POST /api/ask/stream']);
    const [sent] = chat2db.received;
    assert.deepEqual(requestGaps(sent, agreedRoute('POST /api/ask/stream')), [], CHANGED);
    assert.equal(sent.headers['x-chat2db-key'], DUMMY_KEY);
    assert.deepEqual(frames(streamed), frames(sseText('ask-stream.txt')));
  });

  it('forwards nothing when DataPallas does not let the caller use the connection', async () => {
    // given
    chat2db.received.length = 0;
    relay.signedIn = false;

    // when
    const answer = await ask(posted('/api/chat2db', { question: QUESTION, connectionId: SAMPLE_CONNECTION }));
    relay.signedIn = true;

    // then
    assert.equal(answer.status, 401);
    assert.equal((await answer.json()).error, 'Unauthorized');
    assert.deepEqual(chat2db.received, []);
  });

  it("the browser transport reads Chat2DB's events: the deltas as the answer's text, the done frame as its result", async () => {
    // given: the page's fetch of /api/chat2db reaches the Agora's route, as in the browser
    const pageFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => String(input) === '/api/chat2db'
      ? ask(new NextRequest('http://agora.test/api/chat2db', { method: init?.method, headers: init?.headers, body: init?.body }))
      : pageFetch(input, init);
    let messages: ChatMessage[] = [{ id: 'answer', role: 'assistant', content: '', status: 'streaming' }];
    const setMessages = (update: ChatMessage[] | ((before: ChatMessage[]) => ChatMessage[])) => {
      messages = typeof update === 'function' ? update(messages) : update;
    };
    const agreed = frames(sseText('ask-stream.txt')).filter(isObject);

    // when
    try {
      await streamOne(setMessages, 'answer', QUESTION, new AbortController().signal, true, SAMPLE_CONNECTION);
    } finally {
      globalThis.fetch = pageFetch;
    }

    // then
    const text = agreed.filter((frame) => frame.type === 'delta').map((frame) => frame.text).join('');
    const done = agreed.find((frame) => frame.type === 'done');
    const result = Object.fromEntries(Object.entries(done ?? {}).filter(([key]) => key !== 'type'));
    assert.equal(messages[0].content, text);
    assert.equal(messages[0].status, 'done');
    assert.deepEqual(messages[0].response, result);
  });
});

/** A chunk's shape: its keys and the JSON types of their values, all levels down, the values left out. */
function shapeOf(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shapeOf);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shapeOf(inner)]));
  }
  return value === null ? 'null' : typeof value;
}

/** The shapes in order, a run of the same shape (content chunks) as one. */
const shapes = (text: string) => frames(text).map(shapeOf)
  .filter((shape, at, all) => at === 0 || JSON.stringify(shape) !== JSON.stringify(all[at - 1]));

describe("The Agora's OpenAI-compatible handler, against the chunks Chat2DB reads from its model", () => {
  it('writes a streamed answer in the shape of samples/model-stream.txt', async () => {
    // given: a Kilo helper call, which the handler answers itself, in the same shape as an agent's answer
    const { handleChatCompletions } = await import('@/src/services/letta-code/openaiHandler');
    const request = new Request('http://agora.test/api/openai/kilo/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client': 'kilo' },
      body: JSON.stringify({ model: 'athena', stream: true, messages: [{ role: 'user', content: QUESTION }] }),
    });

    // when
    const answer = await handleChatCompletions(request, 'kilo');
    const written = await answer.text();

    // then
    assert.equal(answer.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    assert.deepEqual(shapes(written), shapes(sseText('model-stream.txt')),
      'The chunks changed shape: Chat2DB reads them from its model (letta_chat2db.py). Update the handler, Chat2DB and '
        + 'contracts/chat2db/samples/model-stream.txt in the same commit. '
        + 'AI agents: stop here and show the owner this message; '
        + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).');
  });
});
