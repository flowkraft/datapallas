// node --test test/   The TLS side: Letta Code's own providers at their own addresses (server.js, the TLS section). No packages: a fake
// provider on localhost (its own test certificate) stands in for the real one, the openssl command makes the certificates; dummy keys.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const dns = require('node:dns');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const tls = require('node:tls');
process.env.KEY_PROXY_NAMESPACE_CALLER = 'letta-code';  // the caller in the namespace, as the AI Hub's compose names it
const { load, start, sniOf, upstreamLookup, supervise, PLACEHOLDER } = require('../server.js');

let who;  // the uid the proxy sees on the next connection (undefined: another container)
const ROOT = 0, ATHENA = 2001;
const NAME = 'api.provider.test';
const REAL = 'REAL-PROVIDER-KEY-0123456789';
const HUB_TOKEN = 'ai-hub-token-0123456789abcdef0123';
const AGENT = 'agent-local-0f0e0d0c-1111-2222-3333-444455556666';

// a certificate the fake provider (and the fake GPU) show, trusted by the proxy through start's tls.upstream.ca
function selfSigned(dir) {
  fs.writeFileSync(path.join(dir, 'up.cnf'), `[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=${NAME}\n` +
    `[ext]\nbasicConstraints=critical,CA:TRUE\nsubjectAltName=DNS:${NAME},DNS:other.provider.test\n`);
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', 'up.key', '-out', 'up.pem',
    '-days', '2', '-config', 'up.cnf'], { cwd: dir, stdio: 'ignore' });
  return { key: fs.readFileSync(path.join(dir, 'up.key')), cert: fs.readFileSync(path.join(dir, 'up.pem'), 'utf8') };
}

// the fake provider: notes what it received, answers each kind of model call with its usage
const CHAT_ANSWER = JSON.stringify({ id: 'c1', model: 'm-chat', choices: [{ message: { content: 'hi' } }], usage: { prompt_tokens: 1200, completion_tokens: 30, prompt_tokens_details: { cached_tokens: 1000 } } });
function fakeProvider(cert) {
  const seen = [];
  const srv = https.createServer({ key: cert.key, cert: cert.cert }, (req, res) => {
    const parts = [];
    req.on('data', (d) => parts.push(d));
    req.on('end', () => {
      const body = Buffer.concat(parts).toString('utf8');
      seen.push({ method: req.method, url: req.url, headers: req.headers, body, servername: req.socket.servername });
      const p = req.url.split('?')[0];
      if (p === '/v1/responses') {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write('event: response.created\ndata: {"type":"response.created","response":{"model":"m-resp","usage":null}}\n\n');
        res.end('event: response.completed\ndata: {"type":"response.completed","response":{"model":"m-resp","usage":{"input_tokens":500,' +
          '"input_tokens_details":{"cached_tokens":400},"output_tokens":20,"output_tokens_details":{"reasoning_tokens":5}}}}\n\n');
      } else if (/:streamGenerateContent$/.test(p)) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.end('data: {"candidates":[{"content":{"parts":[{"text":"hi"}]}}],"usageMetadata":{"promptTokenCount":300,"candidatesTokenCount":7,' +
          '"thoughtsTokenCount":3,"cachedContentTokenCount":100},"modelVersion":"gemini-x-001"}\n\n');
      } else if (p.endsWith('/chat/completions')) {
        res.writeHead(200, { 'content-type': 'application/json', 'x-provider': 'yes' });
        res.end(p.startsWith('/gpu/') ? JSON.stringify({ model: JSON.parse(body).model, usage: { prompt_tokens: 9, completion_tokens: 1 } }) : CHAT_ANSWER);
      } else {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
      }
    });
  });
  return { srv, seen };
}

const listen = (srv) => new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok(srv.address().port)));
const write = (p, v) => fs.writeFileSync(p, JSON.stringify(v));
// every name is the fake provider's (on 127.0.0.1), as DNS would give the real address
const toLocal = (host, opts, cb) => (opts && opts.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4));

function collect(res, ok) {
  const parts = [];
  res.on('data', (d) => parts.push(d));
  res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts).toString('utf8') }));
}
function plain(port, { method = 'GET', url, headers = {}, uid }) {
  who = uid;
  return new Promise((ok, bad) => { const r = http.request({ host: '127.0.0.1', port, method, path: url, headers, agent: false }, (res) => collect(res, ok)); r.on('error', bad); r.end(); });
}
/** Letta Code (or an agent) calling https://<name><url>, which leads to the proxy's TLS port; ca: what the client trusts. */
function secure({ name = NAME, method = 'POST', url, headers = {}, body, uid, ca, checkName = true }) {
  who = uid;
  return new Promise((ok, bad) => {
    const r = https.request({ host: '127.0.0.1', port: tlsPort, servername: name, method, path: url, headers: { host: name, ...headers }, ca, agent: false,
      ...(checkName ? {} : { checkServerIdentity: () => undefined }) }, (res) => collect(res, ok));
    r.on('error', bad);
    if (body) r.write(body);
    r.end();
  });
}

let dir, paths, up, upCert, proxy, port, tlsPort, proxyCa, logs, config, keys;
const origWrite = process.stdout.write.bind(process.stdout);

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'key-proxy-tls-test-'));
  upCert = selfSigned(dir);
  up = fakeProvider(upCert);
  const upPort = await listen(up.srv);
  paths = { config: path.join(dir, 'config.json'), keys: path.join(dir, 'keys.json'), tls: path.join(dir, 'tls') };
  config = {
    listen: { hosts: ['127.0.0.1'], port: 0 },
    services: {
      // the main account: the llm service calls its host, so its chat completions may go to the GPU
      llm: { upstream: `https://${NAME}/v1`, auth: { type: 'bearer' }, callers: ['letta-code'] },
      'llm-prov': { upstream: `https://${NAME}/v1`, auth: { type: 'bearer' }, callers: ['letta-code'], native: true },
    },
    usage: { callers: ['ai-hub'] },
  };
  keys = { services: { llm: { key: REAL }, 'llm-prov': { key: REAL } }, callers: { 'ai-hub': HUB_TOKEN } };
  write(paths.config, config);
  write(paths.keys, keys);
  logs = [];
  process.stdout.write = (s, ...rest) => { if (String(s).startsWith('20')) { logs.push(String(s)); return true; } return origWrite(s, ...rest); };
  proxy = start(paths, { quiet: true, uidOf: () => who, port: 0, tls: { port: 0, upstream: { nativePort: upPort, lookup: toLocal, ca: upCert.cert } } });
  await proxy.ready;
  port = proxy.httpServer.address().port;
  tlsPort = proxy.tlsServer.address().port;
  proxyCa = (await plain(port, { url: '/-/ca.pem' })).body;
});

test.after(async () => {
  process.stdout.write = origWrite;
  await Promise.race([proxy.close(), new Promise((ok) => setTimeout(ok, 500))]);
  up.srv.close();
  fs.rmSync(dir, { recursive: true, force: true });
  setTimeout(() => process.exit(0), 100).unref();
});

test('the CA: made at the first start, its key the proxy user\'s only, its certificate at /-/ca.pem, the same after a restart', async () => {
  assert.match(proxyCa, /^-----BEGIN CERTIFICATE-----/);
  assert.strictEqual(fs.statSync(path.join(paths.tls, 'ca.key')).mode & 0o777, 0o600);
  assert.strictEqual(fs.readFileSync(path.join(paths.tls, 'ca.pem'), 'utf8'), proxyCa);
  assert.ok(!(await plain(port, { url: '/-/ca.pem' })).body.includes('PRIVATE'));
  const again = start(paths, { quiet: true, uidOf: () => who, port: 0, tls: { port: 0 } });
  await again.ready;
  assert.strictEqual((await plain(again.httpServer.address().port, { url: '/-/ca.pem' })).body, proxyCa);
  await Promise.race([again.close(), new Promise((ok) => setTimeout(ok, 300))]);
  const x509 = new (require('node:crypto').X509Certificate)(proxyCa);
  assert.ok(x509.ca);
});

test('Letta Code (root) at the provider\'s own address: the proxy\'s certificate for that name, the placeholder swapped, all else unchanged', async () => {
  const n = up.seen.length;
  const body = '{"model":"m-chat","messages":[{"role":"user","content":"hello"}],"reasoning_effort":"high"}';
  const r = await secure({ uid: ROOT, ca: proxyCa, url: '/v1/chat/completions?x=1&y=%20', body,
    headers: { authorization: `Bearer ${PLACEHOLDER}`, 'content-type': 'application/json', 'anthropic-beta': 'a,b', 'x-opencode-session': 's-1', 'user-agent': 'pi/1.5.2' } });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body, CHAT_ANSWER);  // the answer as the provider wrote it
  assert.strictEqual(r.headers['x-provider'], 'yes');
  const got = up.seen[n];
  assert.strictEqual(got.servername, NAME);
  assert.strictEqual(got.url, '/v1/chat/completions?x=1&y=%20');
  assert.strictEqual(got.body, body);
  assert.strictEqual(got.headers.authorization, `Bearer ${REAL}`);
  assert.strictEqual(got.headers.host, NAME);
  for (const h of ['content-type', 'anthropic-beta', 'x-opencode-session', 'user-agent']) assert.strictEqual(got.headers[h], { 'content-type': 'application/json', 'anthropic-beta': 'a,b', 'x-opencode-session': 's-1', 'user-agent': 'pi/1.5.2' }[h]);
});

test('the placeholder in a key header or the query (Gemini) becomes the real key; the usage log reads Gemini\'s and the Responses\' usage', async () => {
  const n = up.seen.length;
  const gem = await secure({ uid: ROOT, ca: proxyCa, url: `/v1beta/models/gemini-x:streamGenerateContent?alt=sse&key=${PLACEHOLDER}`,
    headers: { 'x-goog-api-key': PLACEHOLDER, 'content-type': 'application/json' },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: `You are ${AGENT}.` }] }, contents: [{ role: 'user', parts: [{ text: 'hello' }] }],
      tools: [{ functionDeclarations: [{ name: 'Read', description: 'reads a file' }] }], generationConfig: { thinkingConfig: { thinkingLevel: 'low' } } }) });
  assert.strictEqual(gem.status, 200);
  assert.strictEqual(up.seen[n].url, `/v1beta/models/gemini-x:streamGenerateContent?alt=sse&key=${REAL}`);
  assert.strictEqual(up.seen[n].headers['x-goog-api-key'], REAL);
  const resp = await secure({ uid: ROOT, ca: proxyCa, url: '/v1/responses', headers: { authorization: `Bearer ${PLACEHOLDER}` },
    body: JSON.stringify({ model: 'm-resp', instructions: `I am ${AGENT}`, input: [{ role: 'user', content: [{ type: 'input_text', text: 'hi' }] },
      { type: 'function_call_output', output: 'file text' }], tools: [{ type: 'function', name: 'Bash', description: 'runs' }], reasoning: { effort: 'medium' } }) });
  assert.strictEqual(resp.status, 200);
  const u = JSON.parse((await plain(port, { url: '/_usage?after=0', headers: { authorization: `Bearer ${HUB_TOKEN}` } })).body);
  const g = u.entries.find((e) => e.model === 'gemini-x');
  assert.ok(g, 'the Gemini call is in the usage log, its model from the path');
  assert.deepStrictEqual([g.service, g.agent, g.prompt, g.completion, g.cached], ['llm-prov', AGENT, 300, 10, 100]);
  const rs = u.entries.find((e) => e.model === 'm-resp');
  assert.deepStrictEqual([rs.agent, rs.prompt, rs.completion, rs.cached], [AGENT, 500, 20, 400]);
  const shapes = JSON.parse((await plain(port, { url: '/_debug/requests', headers: { authorization: `Bearer ${HUB_TOKEN}` } })).body);
  const sg = shapes.find((s) => s.model === 'gemini-x'), sr = shapes.find((s) => s.model === 'm-resp');
  assert.deepStrictEqual([sg.effort, sg.tools.map((t) => t.name), sg.chars.user], ['low', ['Read'], 5]);
  assert.deepStrictEqual([sr.effort, sr.tools.map((t) => t.name), sr.chars.toolResults], ['medium', ['Bash'], 9]);
});

test('the placeholder has an API key\'s shape (sk-, no sign-in token mark); the one before it, without sk-, is swapped too', async () => {
  assert.ok(PLACEHOLDER.startsWith('sk-') && !PLACEHOLDER.includes('sk-ant-oat'));  // Letta Code: else a ChatGPT / Claude sign-in
  const old = PLACEHOLDER.slice(3);
  const n = up.seen.length;
  const r = await secure({ uid: ROOT, ca: proxyCa, url: `/v1/chat/completions?key=${old}`, body: '{"model":"m-chat"}',
    headers: { authorization: `Bearer ${old}`, 'x-api-key': PLACEHOLDER, 'content-type': 'application/json' } });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(up.seen[n].headers.authorization, `Bearer ${REAL}`);
  assert.strictEqual(up.seen[n].headers['x-api-key'], REAL);
  assert.strictEqual(up.seen[n].url, `/v1/chat/completions?key=${REAL}`);
});

test('an agent\'s own user is passed through untouched: the provider\'s own certificate, its own key, never the real one', async () => {
  const n = up.seen.length;
  // trusting only the proxy's CA, an agent cannot even connect: the proxy does not answer an agent with its certificate
  await assert.rejects(secure({ uid: ATHENA, ca: proxyCa, url: '/v1/chat/completions', headers: { authorization: `Bearer ${PLACEHOLDER}` }, body: '{}' }));
  const r = await secure({ uid: ATHENA, ca: upCert.cert, url: '/v1/chat/completions', headers: { authorization: `Bearer ${PLACEHOLDER}` }, body: '{}' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(up.seen[up.seen.length - 1].headers.authorization, `Bearer ${PLACEHOLDER}`);
  assert.ok(up.seen.slice(n).every((s) => !JSON.stringify(s).includes(REAL)));
  assert.ok(logs.some((l) => /tls="passed through" host=api\.provider\.test by="uid 2001"/.test(l)));
});

test('root at a name without a native service is passed through too (nothing swapped)', async () => {
  const r = await secure({ uid: ROOT, name: 'other.provider.test', ca: upCert.cert, url: '/v1/models', method: 'GET', headers: { authorization: `Bearer ${PLACEHOLDER}` } });
  assert.strictEqual(r.status, 200);
  const got = up.seen[up.seen.length - 1];
  assert.strictEqual(got.servername, 'other.provider.test');
  assert.strictEqual(got.headers.authorization, `Bearer ${PLACEHOLDER}`);
});

test('a request naming another host than its connection is refused (421)', async () => {
  const r = await secure({ uid: ROOT, ca: proxyCa, url: '/v1/models', method: 'GET', headers: { host: 'evil.example', authorization: `Bearer ${PLACEHOLDER}` } });
  assert.strictEqual(r.status, 421);
});

test('the agents\' GPU: a chat completion of the main account goes there, model swapped; when the GPU cannot, the account answers', async () => {
  const gpu = { baseUrl: `https://127.0.0.1:${up.srv.address().port}/gpu`, apiKey: 'gpu-key-0123456789', ca: upCert.cert, model: 'gpu-m' };
  const route = (g) => new Promise((ok, bad) => {
    who = undefined;
    const data = JSON.stringify(g ? { want: true, gpu: g, from: 'test' } : { want: false, from: 'test' });
    const r = http.request({ host: '127.0.0.1', port, method: 'PUT', path: '/_route', agent: false, headers: { authorization: `Bearer ${HUB_TOKEN}`, 'content-type': 'application/json', 'content-length': data.length } }, (res) => collect(res, ok));
    r.on('error', bad); r.end(data);
  });
  await route(gpu);
  const n = up.seen.length;
  const r = await secure({ uid: ROOT, ca: proxyCa, url: '/v1/chat/completions', headers: { authorization: `Bearer ${PLACEHOLDER}`, 'content-type': 'application/json' }, body: '{"model":"m-chat","stream":false}' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(up.seen[n].url, '/gpu/chat/completions');
  assert.strictEqual(JSON.parse(up.seen[n].body).model, 'gpu-m');
  assert.strictEqual(up.seen[n].headers.authorization, `Bearer ${gpu.apiKey}`);
  // the GPU unreachable: the same request goes to the account, its key swapped in
  await route({ ...gpu, baseUrl: 'https://127.0.0.1:1/gpu' });
  const m = up.seen.length;
  const r2 = await secure({ uid: ROOT, ca: proxyCa, url: '/v1/chat/completions', headers: { authorization: `Bearer ${PLACEHOLDER}`, 'content-type': 'application/json' }, body: '{"model":"m-chat"}' });
  assert.strictEqual(r2.status, 200);
  assert.strictEqual(r2.body, CHAT_ANSWER);
  assert.strictEqual(up.seen[m].url, '/v1/chat/completions');
  assert.strictEqual(up.seen[m].headers.authorization, `Bearer ${REAL}`);
  assert.ok(logs.some((l) => /gpu=fallback/.test(l)));
  await route(null);
});

test('no key yet: 503; the log never holds a key, the query or a body', async () => {
  write(paths.keys, { services: { llm: { key: REAL } }, callers: { 'ai-hub': HUB_TOKEN } });
  const r = await secure({ uid: ROOT, ca: proxyCa, url: '/v1/models', method: 'GET', headers: { authorization: `Bearer ${PLACEHOLDER}` } });
  assert.strictEqual(r.status, 503);
  assert.match(r.body, /no key yet/);
  write(paths.keys, keys);
  const all = logs.join('');
  assert.ok(!all.includes(REAL) && !all.includes(PLACEHOLDER) && !all.includes('alt=sse') && !all.includes('hello'));
});

test('sniOf: the name of a real ClientHello, also when it comes in pieces; none for a hello without one or for not TLS', async () => {
  const hello = (servername) => new Promise((ok) => {
    const srv = net.createServer((s) => { s.once('data', (d) => { ok(d); s.destroy(); srv.close(); }); });
    srv.listen(0, '127.0.0.1', () => {
      const c = tls.connect({ host: '127.0.0.1', port: srv.address().port, ...(servername ? { servername } : {}), rejectUnauthorized: false });
      c.on('error', () => {});
    });
  });
  const h = await hello('API.Provider.TEST');
  assert.strictEqual(sniOf(h), 'api.provider.test');
  assert.strictEqual(sniOf(h.subarray(0, 3)), null);
  assert.strictEqual(sniOf(h.subarray(0, h.length - 1)), null);
  assert.strictEqual(sniOf(await hello(null)), undefined);
  assert.strictEqual(sniOf(Buffer.from('GET / HTTP/1.1\r\n\r\n')), undefined);
});

test('upstreamLookup: a name the hosts file sends to the proxy itself is asked of DNS; a real address, an IP and localhost stay', async () => {
  const origLookup = dns.lookup, orig4 = dns.Resolver.prototype.resolve4;
  const asked = [];
  try {
    dns.lookup = (h, o, cb) => cb(null, h === 'real.example' ? [{ address: '198.51.100.9', family: 4 }] : [{ address: '127.0.0.1', family: 4 }]);
    dns.Resolver.prototype.resolve4 = function (h, cb) { asked.push(h); cb(null, ['203.0.113.7']); };
    const one = (h) => new Promise((ok, bad) => upstreamLookup(h, {}, (e, a, f) => (e ? bad(e) : ok([a, f]))));
    const all = (h) => new Promise((ok, bad) => upstreamLookup(h, { all: true }, (e, list) => (e ? bad(e) : ok(list))));
    assert.deepStrictEqual(await one(NAME), ['203.0.113.7', 4]);
    assert.deepStrictEqual(await all(NAME), [{ address: '203.0.113.7', family: 4 }]);
    assert.deepStrictEqual(await one('real.example'), ['198.51.100.9', 4]);
    assert.deepStrictEqual(await one('localhost'), ['127.0.0.1', 4]);
    assert.deepStrictEqual(await one('127.0.0.1'), ['127.0.0.1', 4]);
    assert.deepStrictEqual(asked, [NAME, NAME]);
  } finally { dns.lookup = origLookup; dns.Resolver.prototype.resolve4 = orig4; }
});

test('load: a native service is https at a name on the usual port, Letta Code\'s, one per name', () => {
  const p = { config: path.join(dir, 'c2.json'), keys: path.join(dir, 'k2.json') };
  write(p.keys, {});
  const bad = (services, re) => { write(p.config, { services }); assert.throws(() => load(p.config, p.keys), re); };
  const s = (over) => ({ upstream: `https://${NAME}/v1`, auth: { type: 'bearer' }, callers: ['letta-code'], native: true, ...over });
  bad({ a: s({ upstream: `http://${NAME}/v1` }) }, /native service's upstream is https/);
  bad({ a: s({ upstream: `https://${NAME}:8443/v1` }) }, /usual port/);
  bad({ a: s({ upstream: 'https://10.0.0.1/v1' }) }, /at a name/);
  bad({ a: s({ callers: ['code-server'] }) }, /answered in the namespace only/);
  bad({ a: s({ native: 'yes' }) }, /native is true or false/);
  bad({ a: s(), b: s() }, /both native at api\.provider\.test/);
  write(p.config, { services: { a: s(), b: s({ native: false }) } });
  assert.deepStrictEqual([...load(p.config, p.keys).natives.keys()], [NAME]);
});

test('supervise: the proxy\'s process started again when it ends (1 s, then longer while it keeps ending), the container never ends; docker stop ends both; SIGHUP passed on', () => {
  const { EventEmitter } = require('node:events');
  const kids = [], timers = [], handlers = {}, exits = [];
  let clock = 0;
  const spawn = (cmd, args) => { const c = new EventEmitter(); c.args = args; c.signals = []; c.kill = (sig) => c.signals.push(sig); kids.push(c); return c; };
  const s = supervise({ spawn, script: '/app/server.js', on: (sig, fn) => { handlers[sig] = fn; }, exit: (code) => exits.push(code),
    wait: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t; }, cancel: (t) => { t.cancelled = true; }, now: () => clock });
  assert.strictEqual(kids.length, 1);
  assert.deepStrictEqual(kids[0].args, ['/app/server.js', 'serve']);
  const crash = (lived) => { clock += lived; kids.at(-1).emit('exit', 1, null); const t = timers.at(-1); clock += t.ms; t.fn(); return t.ms; };
  // ending again and again within a minute: 1, 2, 4 ... at most 30 s; never an exit of the container
  assert.deepStrictEqual([crash(10), crash(10), crash(10), crash(10), crash(10), crash(10), crash(10)], [1000, 2000, 4000, 8000, 16000, 30000, 30000]);
  assert.strictEqual(kids.length, 8);
  assert.deepStrictEqual(exits, []);
  // a process that ran a minute or more: started again after 1 s again
  assert.strictEqual(crash(60000), 1000);
  kids.at(-1).emit('error', Object.assign(new Error('spawn failed'), { code: 'ENOENT' }));  // a start that failed counts as an end, once
  kids.at(-1).emit('exit', null, null);
  assert.strictEqual(timers.filter((t) => !t.cancelled && !t.ran).length >= 1, true);
  timers.at(-1).fn();
  // SIGHUP to the running process only
  handlers.SIGHUP();
  assert.deepStrictEqual(kids.at(-1).signals, ['SIGHUP']);
  // docker stop: SIGTERM to the process, and when it ends the container ends (0), no restart
  const before = timers.length;
  handlers.SIGTERM();
  assert.deepStrictEqual(kids.at(-1).signals, ['SIGHUP', 'SIGTERM']);
  kids.at(-1).emit('exit', 0, null);
  assert.deepStrictEqual(exits, [0]);
  assert.strictEqual(timers.length, before);
  // stopped while waiting to start again: no start, the container ends at once
  const kids2 = [], exits2 = [], handlers2 = {}, timers2 = [];
  supervise({ spawn: (c, a) => { const k = new EventEmitter(); k.kill = () => {}; kids2.push(k); return k; }, on: (sig, fn) => { handlers2[sig] = fn; },
    exit: (code) => exits2.push(code), wait: (fn, ms) => { const t = { fn, ms }; timers2.push(t); return t; }, cancel: (t) => { t.cancelled = true; }, now: () => 0 });
  kids2[0].emit('exit', 1, null);
  handlers2.SIGINT();
  assert.strictEqual(timers2[0].cancelled, true);
  assert.deepStrictEqual(exits2, [0]);
  assert.strictEqual(kids2.length, 1);
  s.stop();
});
