// node --test test/   (no packages: a fake upstream on localhost stands in for the provider; dummy keys)
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
process.env.KEY_PROXY_NAMESPACE_CALLER = 'letta-code';  // the caller in the namespace, as the Agora's compose names it
const { load, start, peerUid, shapeOf, callerOf } = require('../server.js');

// the uid the proxy sees on the next connection (the server asks the kernel; the tests say it through start's uidOf).
// undefined: a connection from another container.
let who;
const ROOT = 0, ATHENA = 2001, AGENT_NONE = 2099, HUB_USER = 1001;
const REAL = { llm: 'REAL-LLM-KEY-0123456789', anthropic: 'REAL-ANTHROPIC-KEY-0123456789' };
const TOKENS = { 'code-server': 'code-server-token-0123456789abcdef', 'voice': 'voice-token-0123456789abcdef0123', 'ai-hub': 'ai-hub-token-0123456789abcdef0123' };

// a fake provider: answers with what it received; /v1/stream sends a first event, waits, then the rest
function fakeUpstream() {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body });
      if (req.url.startsWith('/api/v1/stream')) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write('data: first\n\n');
        setTimeout(() => res.end('data: [DONE]\n\n'), 300);
      } else if (req.url.startsWith('/api/v1/chat/completions')) {
        // an OpenAI-style answer with its usage (the prompt counts the cache)
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, model: 'm', usage: { prompt_tokens: 1200, completion_tokens: 30, prompt_tokens_details: { cached_tokens: 1000 } } }));
      } else if (req.url.startsWith('/anthropic/v1/messages') && body.includes('"stream":true')) {
        // an Anthropic-style stream: the input side first, the answer's tokens at the end, an event split over two writes
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write('event: message_start\ndata: {"type":"message_start","message":{"model":"claude-x","usage":{"input_tokens":100,"cache_read_input_tokens":900,');
        res.write('"cache_creation_input_tokens":50,"output_tokens":1}}}\n\n');
        res.end('event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":40}}\n\ndata: [DONE]\n\n');
      } else {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      }
    });
  });
  return { srv, seen };
}

const listen = (srv) => new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv.address().port)));
const write = (p, v) => fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v));

function request(port, { method = 'GET', url, headers = {}, body, uid }) {
  who = uid;
  return new Promise((ok, bad) => {
    // a new connection per request, so each carries its own uid
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push({ at: Date.now(), d: String(d) }));
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, chunks, body: chunks.map((c) => c.d).join('') }));
    });
    req.on('error', bad);
    if (body) req.write(body);
    req.end();
  });
}

let up, proxy, port, dir, paths, logs, config, keys;
const origWrite = process.stdout.write.bind(process.stdout);

test.before(async () => {
  up = fakeUpstream();
  const upPort = await listen(up.srv);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'key-proxy-test-'));
  paths = { config: path.join(dir, 'config.json'), keys: path.join(dir, 'keys.json') };
  config = {
    listen: { hosts: ['127.0.0.1'], port: 0 },
    services: {
      llm: { upstream: `http://127.0.0.1:${upPort}/api`, auth: { type: 'bearer' }, callers: ['letta-code', 'code-server'] },
      anthropic: { upstream: `http://127.0.0.1:${upPort}/anthropic`, auth: { type: 'header', name: 'x-api-key' }, callers: ['code-server'] },
      down: { upstream: 'http://127.0.0.1:1', auth: { type: 'bearer' }, callers: ['letta-code'] },
    },
    usage: { callers: ['ai-hub'] },
  };
  keys = { services: { llm: { key: REAL.llm }, anthropic: { key: REAL.anthropic }, down: { key: 'x' } }, callers: TOKENS };
  logs = [];
  process.stdout.write = (s, ...rest) => { if (String(s).startsWith('20')) { logs.push(String(s)); return true; } return origWrite(s, ...rest); };
  // nothing set up yet: the hub has not written the files
  proxy = start(paths, { quiet: true, uidOf: () => who, port: 0 });
  await proxy.ready;
  port = proxy.httpServer.address().port;
});

test.after(async () => {
  process.stdout.write = origWrite;
  await Promise.race([proxy.close(), new Promise((ok) => setTimeout(ok, 500))]);
  up.srv.close();
  fs.rmSync(dir, { recursive: true, force: true });
  setTimeout(() => process.exit(0), 100).unref();
});

test('no files yet: llm answers 503 "not set up"; the files written by the hub are read at the next request', async () => {
  const r = await request(port, { url: '/llm/v1/models', uid: ROOT });
  assert.strictEqual(r.status, 503);
  assert.match(r.body, /not set up yet/);
  assert.strictEqual(r.headers['x-refused-by'], 'key-proxy');
  write(paths.config, config);
  write(paths.keys, keys);
  const r2 = await request(port, { url: '/llm/v1/models', uid: ROOT });
  assert.strictEqual(r2.status, 200);
  assert.ok(logs.some((l) => /reload=ok why=changed/.test(l)));
});

test('llm: Letta Code (root in the namespace) gets through, its placeholder dropped and the real key set', async () => {
  const n = up.seen.length;
  const r = await request(port, { method: 'POST', url: '/llm/v1/chat/completions?x=1', uid: ROOT,
    headers: { authorization: 'Bearer key-proxy-adds-the-real-key', 'content-type': 'application/json' }, body: '{"model":"m"}' });
  assert.strictEqual(r.status, 200);
  const got = up.seen[n];
  assert.strictEqual(got.url, '/api/v1/chat/completions?x=1');
  assert.strictEqual(got.headers.authorization, `Bearer ${REAL.llm}`);
  assert.strictEqual(got.body, '{"model":"m"}');
  assert.strictEqual(got.headers.host, `127.0.0.1:${up.srv.address().port}`);
});

test('llm: every agent user, agent-none and any other uid in the namespace are refused, nothing reaches the provider', async () => {
  const n = up.seen.length;
  for (const uid of [ATHENA, 2006, AGENT_NONE, HUB_USER]) {
    const r = await request(port, { method: 'POST', url: '/llm/v1/chat/completions', uid, body: '{}' });
    assert.strictEqual(r.status, 401, `uid ${uid}`);
    // an agent that somehow had a token is still known by its uid
    const r2 = await request(port, { url: '/llm/v1/models', uid, headers: { authorization: `Bearer ${TOKENS['code-server']}` } });
    assert.strictEqual(r2.status, 401, `uid ${uid} with a token`);
  }
  assert.strictEqual(up.seen.length, n);
  assert.ok(logs.some((l) => /refused="uid 2001 \(an agent\)"/.test(l)));
});

test('container callers: their own token (Bearer or x-api-key), only on services that name them; the token never goes on', async () => {
  const n = up.seen.length;
  const a = await request(port, { url: '/llm/v1/models', headers: { authorization: `Bearer ${TOKENS['code-server']}` } });
  assert.strictEqual(a.status, 200);
  assert.strictEqual(up.seen[n].headers.authorization, `Bearer ${REAL.llm}`);
  const b = await request(port, { method: 'POST', url: '/anthropic/v1/messages', headers: { 'x-api-key': TOKENS['code-server'] }, body: '{}' });
  assert.strictEqual(b.status, 200);
  assert.strictEqual(up.seen[n + 1].headers['x-api-key'], REAL.anthropic);
  assert.strictEqual(up.seen[n + 1].headers.authorization, undefined);
  assert.strictEqual((await request(port, { url: '/llm/v1/models', headers: { 'x-api-key': TOKENS.voice } })).status, 403, 'not one of its callers');
  assert.strictEqual((await request(port, { url: '/llm/v1/models', headers: { authorization: 'Bearer wrong-token-0123456789abcdef' } })).status, 401);
  assert.strictEqual((await request(port, { url: '/llm/v1/models' })).status, 401, 'no token');
  assert.strictEqual((await request(port, { url: '/anthropic/v1/messages', uid: ROOT })).status, 403, 'letta-code is not a caller of it');
  assert.strictEqual(up.seen.length, n + 2);
});

test('streaming: an event stream comes through as it is written', async () => {
  const r = await request(port, { url: '/llm/v1/stream', uid: ROOT });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body, 'data: first\n\ndata: [DONE]\n\n');
  assert.ok(r.chunks.length >= 2 && r.chunks.at(-1).at - r.chunks[0].at >= 200, 'the first event arrived before the end');
});

test('an unknown service is 404, a provider down is 502, /-/health answers', async () => {
  assert.strictEqual((await request(port, { url: '/nothing/v1', uid: ROOT })).status, 404);
  const d = await request(port, { url: '/down/v1/models', uid: ROOT });
  assert.strictEqual(d.status, 502);
  const h = await request(port, { url: '/-/health' });
  assert.strictEqual(h.status, 200);
  assert.deepStrictEqual(JSON.parse(h.body), { ok: true, services: 3 });
});

test('a service with no key yet answers 503; a bad file keeps the files read before', async () => {
  write(paths.keys, { ...keys, services: { anthropic: { key: REAL.anthropic } } });
  const r = await request(port, { url: '/llm/v1/models', uid: ROOT });
  assert.strictEqual(r.status, 503);
  assert.match(r.body, /no key yet/);
  write(paths.keys, '{ not json');
  const r2 = await request(port, { url: '/llm/v1/models', uid: ROOT });
  assert.strictEqual(r2.status, 503, 'still the files read before');
  assert.ok(logs.some((l) => /reload=failed/.test(l)));
  write(paths.keys, keys);
  assert.strictEqual((await request(port, { url: '/llm/v1/models', uid: ROOT })).status, 200);
});

test('the log never holds a key, a token, a query or a body', async () => {
  await request(port, { method: 'POST', url: '/llm/v1/chat/completions?secret=QUERYVALUE', uid: ROOT, body: '{"BODYVALUE":1}' });
  const all = logs.join('');
  for (const v of [REAL.llm, REAL.anthropic, ...Object.values(TOKENS), 'QUERYVALUE', 'BODYVALUE', 'key-proxy-adds-the-real-key']) {
    assert.ok(!all.includes(v), `log holds ${v.slice(0, 6)}...`);
  }
  assert.ok(/caller=letta-code/.test(all));
});

test('the usage log: each model call\'s tokens, model and agent, open to the hub\'s token only, never a message\'s text', async () => {
  const before = JSON.parse((await request(port, { url: '/_usage', headers: { authorization: `Bearer ${TOKENS['ai-hub']}` } })).body).seq;
  const system = 'You are athena. Memory: /root/.letta/lc-local-backend/memfs/agent-local-0a1b-2c3d/memory\n<available_skills>\n- `db-query`: query a database\n- `plan-writing`: plans\n</available_skills>';
  const openai = {
    model: 'm', reasoning_effort: 'low',
    messages: [{ role: 'system', content: system }, { role: 'user', content: 'SECRET-USER-TEXT' }, { role: 'assistant', content: 'SECRET-ANSWER', tool_calls: [{ id: 't1' }] }, { role: 'tool', content: 'SECRET-RESULT' }],
    tools: [{ type: 'function', function: { name: 'Bash', description: 'runs a command' } }],
  };
  assert.strictEqual((await request(port, { method: 'POST', url: '/llm/v1/chat/completions', uid: ROOT, body: JSON.stringify(openai) })).status, 200);
  const anthropic = { model: 'claude-x', stream: true, system: [{ type: 'text', text: 'agent-local-9z9z' }], messages: [{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'SECRET-TOOL-OUTPUT' }] }] };
  assert.strictEqual((await request(port, { method: 'POST', url: '/anthropic/v1/messages', headers: { 'x-api-key': TOKENS['code-server'] }, body: JSON.stringify(anthropic) })).status, 200);
  await request(port, { url: '/llm/v1/models', uid: ROOT });  // not a model call: not in the log

  const hub = { authorization: `Bearer ${TOKENS['ai-hub']}` };
  const u = JSON.parse((await request(port, { url: `/_usage?after=${before}`, headers: hub })).body);
  assert.strictEqual(u.entries.length, 2);
  const [a, b] = u.entries;
  assert.deepStrictEqual([a.service, a.model, a.agent, a.status, a.prompt, a.completion, a.cached, a.cacheWrite], ['llm', 'm', 'agent-local-0a1b-2c3d', 200, 1200, 30, 1000, 0]);
  assert.deepStrictEqual([b.service, b.model, b.agent, b.prompt, b.completion, b.cached, b.cacheWrite], ['anthropic', 'claude-x', 'agent-local-9z9z', 1050, 40, 900, 50]);
  assert.ok(u.lastCall >= a.t && u.seq === b.seq);
  assert.strictEqual(JSON.parse((await request(port, { url: `/_usage?after=${b.seq}`, headers: hub })).body).entries.length, 0);

  const recent = JSON.parse((await request(port, { url: '/_debug/requests', headers: hub })).body);
  const shape = recent.find((r) => r.seq === a.seq);
  assert.deepStrictEqual(shape.tools.map((t) => t.name), ['Bash']);
  assert.deepStrictEqual(shape.skills.map((x) => x.name), ['db-query', 'plan-writing']);
  assert.strictEqual(shape.effort, 'low');
  assert.strictEqual(shape.chars.system, system.length);
  assert.strictEqual(shape.chars.user, 'SECRET-USER-TEXT'.length);
  assert.strictEqual(shape.chars.toolResults, 'SECRET-RESULT'.length);
  assert.strictEqual(recent.find((r) => r.seq === b.seq).chars.toolResults, 'SECRET-TOOL-OUTPUT'.length);
  const served = JSON.stringify(recent) + JSON.stringify(u) + logs.join('');
  for (const v of ['SECRET-USER-TEXT', 'SECRET-ANSWER', 'SECRET-RESULT', 'SECRET-TOOL-OUTPUT', 'You are athena', REAL.llm, TOKENS['ai-hub']]) assert.ok(!served.includes(v), `holds ${v.slice(0, 12)}`);

  // nobody else reads it: Letta Code, an agent, another container's token, no token
  assert.strictEqual((await request(port, { url: '/_usage', uid: ROOT })).status, 403);
  assert.strictEqual((await request(port, { url: '/_usage', uid: ATHENA, headers: hub })).status, 401);
  assert.strictEqual((await request(port, { url: '/_debug/requests', headers: { authorization: `Bearer ${TOKENS['code-server']}` } })).status, 403);
  assert.strictEqual((await request(port, { url: '/_debug/requests' })).status, 401);
});

test('shapeOf: a body that is not JSON has no shape; a request without a system prompt names no agent', () => {
  assert.strictEqual(shapeOf('not json'), null);
  const s = shapeOf(JSON.stringify({ model: 'm', messages: [{ role: 'user', content: [{ type: 'text', text: 'agent-local-1' }, { type: 'image_url', image_url: 'x' }] }] }));
  assert.deepStrictEqual([s.agent, s.chars.user, s.tools.length, s.skills.length], [null, 'agent-local-1'.length, 0, 0]);
});

test('shapeOf: a memfs-v2 agent (no id in its system prompt) is named by Letta Code\'s own reminder in the user\'s turn, the newest one', () => {
  const info = (id) => `<system-reminder> This is an automated message providing information about you.\n- **Agent ID (also stored in \`AGENT_ID\` env var)**: ${id}\n- **Agent name**: hermes\n</system-reminder>`;
  const system = 'You are a Letta Code agent.\n# Memory\n- [persona](persona.md): who I am';
  const chat = shapeOf(JSON.stringify({ model: 'm', messages: [{ role: 'system', content: system },
    { role: 'user', content: `${info('agent-local-old-1')}hello` }, { role: 'assistant', content: 'hi' },
    { role: 'user', content: [{ type: 'text', text: info('agent-local-81a7-6e8f') }, { type: 'text', text: 'Hermes, which model?' }] }] }));
  assert.strictEqual(chat.agent, 'agent-local-81a7-6e8f');
  // Responses and Gemini carry the same turn in their own shapes
  assert.strictEqual(shapeOf(JSON.stringify({ model: 'm', instructions: system, input: [{ role: 'user', content: [{ type: 'input_text', text: info('agent-local-r1') }] }] })).agent, 'agent-local-r1');
  assert.strictEqual(shapeOf(JSON.stringify({ contents: [{ role: 'user', parts: [{ text: info('agent-local-g1') }] }] })).agent, 'agent-local-g1');
  // the system prompt's id (memfs-v1) comes first; the reminder in an answer, or an id the user writes, names no agent
  assert.strictEqual(shapeOf(JSON.stringify({ model: 'm', messages: [{ role: 'system', content: '- AGENT_ID: agent-local-v1' }, { role: 'user', content: info('agent-local-x') }] })).agent, 'agent-local-v1');
  assert.strictEqual(shapeOf(JSON.stringify({ model: 'm', messages: [{ role: 'assistant', content: info('agent-local-a') }, { role: 'user', content: 'I am agent-local-u, really' }] })).agent, null);
});

test('peerUid: the kernel names the uid of the client\'s end of a real connection', async () => {
  const srv = net.createServer();
  await listen(srv);
  const accepted = new Promise((ok) => srv.once('connection', ok));
  const c = net.connect(srv.address().port, '127.0.0.1');
  const s = await accepted;
  try {
    assert.strictEqual(peerUid(s), process.getuid());
  } finally { c.destroy(); s.destroy(); srv.close(); }
});

test('peerUid: /proc/net/tcp and tcp6, little-endian words, open connections only', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'key-proxy-proc-'));
  const head = '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n';
  const tcp = path.join(d, 'tcp'), tcp6 = path.join(d, 'tcp6');
  fs.writeFileSync(tcp, head +
    '   0: 0100007F:1F90 0100007F:D431 01 00000000:00000000 00:00000000 00000000  1001        0 11 1\n' +   // the proxy's end
    '   1: 0100007F:D431 0100007F:1F90 06 00000000:00000000 00:00000000 00000000     0        0 12 1\n' +   // an old one (TIME_WAIT)
    '   2: 0100007F:D431 0100007F:1F90 01 00000000:00000000 00:00000000 00000000  2001        0 13 1\n');   // the client's end
  fs.writeFileSync(tcp6, head +
    '   0: 0000000000000000FFFF00000100007F:D432 0000000000000000FFFF00000100007F:1F90 01 00000000:00000000 00:00000000 00000000     0        0 14 1\n' +
    '   1: 00000000000000000000000001000000:D433 00000000000000000000000001000000:1F90 01 00000000:00000000 00:00000000 00000000  2006        0 15 1\n');
  const sock = (remoteAddress, remotePort, localAddress, localPort) => ({ remoteAddress, remotePort, localAddress, localPort });
  try {
    assert.strictEqual(peerUid(sock('127.0.0.1', 0xD431, '127.0.0.1', 8080), [tcp, tcp6]), 2001);
    assert.strictEqual(peerUid(sock('::ffff:127.0.0.1', 0xD432, '::ffff:127.0.0.1', 8080), [tcp, tcp6]), 0);
    assert.strictEqual(peerUid(sock('::1', 0xD433, '::1', 8080), [tcp, tcp6]), 2006);
    assert.strictEqual(peerUid(sock('127.0.0.1', 0xD439, '127.0.0.1', 8080), [tcp, tcp6]), undefined, 'no such connection: another container');
    assert.strictEqual(peerUid(sock('127.0.0.1', 0xD431, '127.0.0.1', 8080), [path.join(d, 'missing')]), undefined);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('the namespace caller is the deployment\'s setting, no name built in: another name works, none set refuses root there', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'key-proxy-ns-'));
  const p = { config: path.join(d, 'config.json'), keys: path.join(d, 'keys.json') };
  try {
    write(p.config, { services: { db: { upstream: 'https://db-api.example', auth: { type: 'bearer' }, callers: ['job-runner'] } } });
    write(p.keys, { services: { db: { key: 'k' } } });
    const s = load(p.config, p.keys, 'job-runner');
    assert.deepStrictEqual(callerOf(s, null, 0), { name: 'job-runner' });
    assert.match(callerOf(s, null, 2001).refused, /an agent/);
    const none = load(p.config, p.keys, '');
    assert.match(callerOf(none, null, 0).refused, /no namespace caller set/);
    write(p.config, { services: { n: { upstream: 'https://api.example', auth: { type: 'bearer' }, callers: ['job-runner'], native: true } } });
    assert.throws(() => load(p.config, p.keys, ''), /answered in the namespace only/);
    assert.throws(() => load(p.config, p.keys, 'Bad Name'), /KEY_PROXY_NAMESPACE_CALLER/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('bad files: each error names the place, never a value', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'key-proxy-bad-'));
  const p = { config: path.join(d, 'config.json'), keys: path.join(d, 'keys.json') };
  const ok = { services: { llm: { upstream: 'https://provider.example/api', auth: { type: 'bearer' }, callers: ['letta-code'] } } };
  const cases = [
    [{ services: { llm: { ...ok.services.llm, upstream: 'https://SECRETUSER:SECRETPASS@provider.example' } } }, {}, /llm: upstream holds no login/],
    [{ services: { llm: { ...ok.services.llm, upstream: 'https://provider.example/?key=SECRETQUERY' } } }, {}, /llm: upstream holds no login/],
    [{ services: { llm: { ...ok.services.llm, callers: [] } } }, {}, /llm: callers is a list/],
    [{ services: { llm: { ...ok.services.llm, auth: { type: 'basic' } } } }, {}, /llm: auth.type is one of/],
    [ok, { services: { llm: { key: 42 } } }, /keys: service llm/],
    [ok, { callers: { 'letta-code': 'SECRETTOKEN-0123456789abcdefgh' } }, /keys: caller name 'letta-code'/],
    [ok, { callers: { hub: 'SHORTSECRET' } }, /keys: caller hub: its token/],
    [{ ...ok, usage: { callers: ['letta-code'] } }, {}, /usage.callers is a list/],
  ];
  try {
    for (const [c, k, want] of cases) {
      write(p.config, c); write(p.keys, k);
      assert.throws(() => load(p.config, p.keys), (e) => want.test(e.message) && !/SECRET/.test(e.message), String(want));
    }
    write(p.config, '{ broken'); write(p.keys, {});
    assert.throws(() => load(p.config, p.keys), /config.json: not valid JSON/);
    write(p.config, ok); write(p.keys, { services: { llm: { key: 'k' } } });
    const s = load(p.config, p.keys);
    assert.deepStrictEqual([s.hosts, s.port, [...s.services.keys()]], [['127.0.0.1'], 8080, ['llm']]);
    process.env.KEY_PROXY_LISTEN_HOSTS = '0.0.0.0';
    try {
      assert.deepStrictEqual(load(p.config, p.keys).hosts, ['0.0.0.0'], 'no listen in config.json: the compose default');
      write(p.config, { ...ok, listen: { hosts: ['127.0.0.1'] } });
      assert.deepStrictEqual(load(p.config, p.keys).hosts, ['127.0.0.1'], 'config.json says: it wins');
    } finally { delete process.env.KEY_PROXY_LISTEN_HOSTS; }
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('/_a2a: an agent\'s message goes to the hub named by its uid (never by what it says); anybody else is refused; off until the hub sets it up', async () => {
  const seen = [];
  const hub = http.createServer((req, res) => {
    let b = '';
    req.on('data', (x) => { b += x; });
    req.on('end', () => {
      seen.push({ url: req.url, key: req.headers['x-a2a-key'], body: JSON.parse(b) });
      res.writeHead(202, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: 'm1', status: 'queued' }));
    });
  });
  const hubPort = await listen(hub);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'key-proxy-a2a-'));
  const p = { config: path.join(d, 'config.json'), keys: path.join(d, 'keys.json'), agents: path.join(d, 'agent-users.conf') };
  const A2A_KEY = 'a2a-key-0123456789abcdef0123456789abcdef';
  write(p.agents, '# user uid\nathena 2001\nagent-none 2099\n');
  write(p.config, { listen: { hosts: ['127.0.0.1'], port: 0 } });
  write(p.keys, {});
  const px = start(p, { quiet: true, uidOf: () => who, port: 0 });
  await px.ready;
  const pp = px.httpServer.address().port;
  const send = (uid, body = { to: 'hermes', text: 'hello' }, url = '/_a2a/send', method = 'POST') =>
    request(pp, { method, url, uid, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const off = await send(ATHENA);
    assert.strictEqual(off.status, 404);
    assert.match(off.body, /not set up/);
    write(p.config, { listen: { hosts: ['127.0.0.1'], port: 0 }, a2a: { hub: `http://127.0.0.1:${hubPort}/api/a2a-agent` } });
    write(p.keys, { a2a: { key: A2A_KEY } });
    const r = await send(ATHENA, { to: 'hermes', text: 'hello', agent: 'zeus', op: 'other' });
    assert.strictEqual(r.status, 202, 'the hub\'s own status');
    assert.deepStrictEqual(JSON.parse(r.body), { id: 'm1', status: 'queued' });
    assert.deepStrictEqual(seen[0], { url: '/api/a2a-agent', key: A2A_KEY, body: { to: 'hermes', text: 'hello', agent: 'athena', op: 'send' } });
    for (const uid of [ROOT, AGENT_NONE, HUB_USER, undefined, 2002]) assert.strictEqual((await send(uid)).status, 403, `uid ${uid}`);
    assert.strictEqual((await send(ATHENA, {}, '/_a2a/send', 'GET')).status, 405);
    assert.strictEqual((await send(ATHENA, {}, '/_a2a/Bad-Op')).status, 404);
    assert.strictEqual(seen.length, 1, 'nothing else reached the hub');
    assert.ok(!logs.join('').includes(A2A_KEY), 'the key is never logged');
    write(p.keys, { a2a: { key: 'SHORTSECRET' } });
    assert.throws(() => load(p.config, p.keys), (e) => /keys: a2a.key is a string of at least 32/.test(e.message) && !/SECRET/.test(e.message));
  } finally {
    await Promise.race([px.close(), new Promise((ok) => setTimeout(ok, 500))]);
    hub.close();
    fs.rmSync(d, { recursive: true, force: true });
  }
});
