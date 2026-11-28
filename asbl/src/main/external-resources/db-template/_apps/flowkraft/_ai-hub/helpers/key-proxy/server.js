#!/usr/bin/env node
// key-proxy: holds the AI Hub's provider keys, so neither Letta Code's environment nor any agent ever holds one. It shares the
// letta-code container's network namespace, so for a connection from inside it the kernel says which uid opened it
// (/proc/net/tcp; a process cannot make a socket for another uid): Letta Code's own process runs as root, every agent's commands
// as the agent's own Linux user (helpers/letta-code/patches). A service names its callers:
// - "letta-code": a connection opened by root in that namespace (Letta Code itself). An agent's user, agent-none or any other uid
//   there is refused, whatever it sends;
// - any other name: a container outside the namespace (the hub server, the voice worker, code-server), which shows its own
//   per-install token from keys.json as its key (Authorization: Bearer, or x-api-key). A connection from inside the namespace never
//   counts as one of these, so an agent cannot use a token even if it had one.
// Per request it does five things and nothing more: who are you, may you, swap the key (whatever key came is dropped, the real one
// set), forward the request and the answer unchanged and streamed, log one line (never a key, a body or a query). For a model call
// it also notes in memory what the call used (the usage log, below), for the hub's Agents Events & Debug page.
// No npm packages: Node's own http, https and fs. See README.md.
//
//   node server.js           run (files from KEY_PROXY_CONFIG and KEY_PROXY_KEYS, default /etc/key-proxy/{config,keys}.json;
//                            where to listen when config.json does not say: KEY_PROXY_LISTEN_HOSTS, comma separated, else 127.0.0.1)
//   node server.js check     read both files, print each service, its upstream and who may call it (never a value)
//   GET /_usage?after=<seq>  the usage log since <seq>, GET /_debug/requests the shapes of the last calls: for the container
//                            callers config.json names in usage.callers (the hub) only
//
// The hub writes both files (AI Providers); the proxy reads them again when either changes (and on SIGHUP). Missing files mean
// nothing is set up yet: every service answers 503 until they come. A bad file is logged and the files read before are kept.
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const { StringDecoder } = require('node:string_decoder');

const NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;
// the usage log: how many calls it keeps, how many call shapes, and how much of a request or a whole (not streamed) answer it reads
const LEDGER_MAX = 5000;
const RECENT_MAX = 20;
const BODY_MAX = 8 * 1024 * 1024;
const ANSWER_MAX = 4 * 1024 * 1024;
const AUTH_TYPES = ['bearer', 'header', 'none'];
// headers that belong to one connection, never forwarded either way (RFC 9110 7.6.1), plus host (set to the upstream's)
const HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te',
  'trailer', 'transfer-encoding', 'upgrade', 'host']);
// the agents' users (agent-users.conf: 2001-2099, agent-none included): never a caller
const AGENT_UIDS = [2001, 2099];
const PROC_NET = ['/proc/net/tcp', '/proc/net/tcp6'];
// a model can think for minutes before its first byte
const UPSTREAM_IDLE_MS = 600000;

// ---------------------------------------------------------------- the two files

// Where to listen when config.json does not say. The compose sets KEY_PROXY_LISTEN_HOSTS to 0.0.0.0, so the callers in other
// containers reach the proxy from its first start, before the hub has written any file (listen is read at start only).
const defaultHosts = () => (process.env.KEY_PROXY_LISTEN_HOSTS || '127.0.0.1').split(',').map((h) => h.trim()).filter(Boolean);

// config.json (no secrets): where to listen, the services (upstream, how the key goes on, who may call). keys.json: each service's
// key and each container caller's token. Every error names the file, service or caller, never a value.
function load(configPath, keysPath) {
  const read = (p) => {
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { throw new Error(`${p}: ${e.code || 'not valid JSON'}`); }
  };
  const missing = (p) => !fs.existsSync(p);
  const config = missing(configPath) ? {} : read(configPath);
  const keys = missing(keysPath) ? {} : read(keysPath);
  const fail = (msg) => { throw new Error(msg); };
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  if (!obj(config) || !obj(keys)) fail('config.json and keys.json are JSON objects');

  const l = config.listen || {};
  const hosts = l.hosts === undefined ? defaultHosts() : l.hosts;
  if (!Array.isArray(hosts) || !hosts.length || !hosts.every((h) => typeof h === 'string' && /^[0-9a-fA-F.:]+$/.test(h))) fail('config: listen.hosts is a list of addresses');
  const port = l.port === undefined ? 8080 : l.port;
  if (!Number.isInteger(port) || port < 0 || port > 65535) fail('config: listen.port is a port number');

  const usage = config.usage === undefined ? {} : config.usage;
  if (!obj(usage)) fail('config: usage is an object');
  const usageCallers = usage.callers === undefined ? [] : usage.callers;
  if (!Array.isArray(usageCallers) || !usageCallers.every((c) => typeof c === 'string' && NAME.test(c) && c !== 'letta-code')) fail('config: usage.callers is a list of container callers named in keys.json');

  const tokens = new Map();
  for (const [caller, t] of Object.entries(keys.callers || {})) {
    if (!NAME.test(caller) || caller === 'letta-code') fail(`keys: caller name '${caller}' must be lower case letters, digits and -, not letta-code`);
    if (typeof t !== 'string' || t.length < 24) fail(`keys: caller ${caller}: its token is a string of at least 24 characters`);
    tokens.set(caller, t);
  }

  const services = new Map();
  for (const [name, s] of Object.entries(config.services || {})) {
    if (!NAME.test(name) || name === '-') fail(`config: service name '${name}' must be lower case letters, digits and -`);
    if (!obj(s)) fail(`config: service ${name} is an object`);
    let u;
    try { u = new URL(s.upstream); } catch { fail(`config: service ${name}: upstream is not a URL`); }
    if (!['http:', 'https:'].includes(u.protocol)) fail(`config: service ${name}: upstream must be http:// or https://`);
    if (u.username || u.password || u.search || u.hash) fail(`config: service ${name}: upstream holds no login and no query (keys go in keys.json)`);
    const auth = s.auth || {};
    if (!AUTH_TYPES.includes(auth.type)) fail(`config: service ${name}: auth.type is one of ${AUTH_TYPES.join(', ')}`);
    if (auth.type === 'header' && !/^[A-Za-z0-9-]+$/.test(auth.name || '')) fail(`config: service ${name}: auth.name is the header that carries the key`);
    const callers = s.callers;
    if (!Array.isArray(callers) || !callers.length || !callers.every((c) => typeof c === 'string' && NAME.test(c))) fail(`config: service ${name}: callers is a list: letta-code and/or container callers named in keys.json`);
    const k = (keys.services || {})[name];
    let key;
    if (auth.type !== 'none' && k !== undefined) {
      if (!obj(k) || typeof k.key !== 'string' || !k.key) fail(`keys: service ${name}: { "key": "..." }`);
      key = k.key;
    }
    services.set(name, { name, url: u, base: u.pathname.replace(/\/$/, ''), auth, callers: new Set(callers), key });
  }
  return { hosts, port, services, tokens, usageCallers: new Set(usageCallers) };
}

// ---------------------------------------------------------------- who is on the other end: the uid of its socket

// An address as 32 hex digits (IPv4 as ::ffff:a.b.c.d), so Node's addresses and the kernel's compare.
function addrHex(a) {
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/i.exec(a || '');
  if (v4) return '00000000000000000000ffff' + v4.slice(1).map((x) => Number(x).toString(16).padStart(2, '0')).join('');
  const [head, tail] = String(a).split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const groups = tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  return groups.map((g) => g.padStart(4, '0')).join('').toLowerCase();
}

// /proc/net/tcp writes an address as 32-bit words in the host's byte order (little-endian here), tcp6 as four of them.
function procHex(h) {
  const hex = h.match(/.{8}/g).map((w) => w.match(/../g).reverse().join('')).join('').toLowerCase();
  return hex.length === 8 ? '00000000000000000000ffff' + hex : hex;
}

// The uid that owns the client's end of an open connection: /proc/net/tcp and tcp6 list every socket of this network namespace with
// the uid that made it; the client's end has the proxy's address as its remote one. undefined when the client is not in this
// namespace (another container).
function peerUid(socket, files = PROC_NET) {
  const want = `${addrHex(socket.remoteAddress)}:${socket.remotePort}>${addrHex(socket.localAddress)}:${socket.localPort}`;
  for (const f of files) {
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
    for (const line of text.split('\n').slice(1)) {
      const c = line.trim().split(/\s+/);  // sl local rem st tx:rx tr:when retrnsmt uid ...
      if (c.length < 8 || c[3] !== '01') continue;  // ESTABLISHED only
      const [la, lp] = c[1].split(':'), [ra, rp] = c[2].split(':');
      if (`${procHex(la)}:${parseInt(lp, 16)}>${procHex(ra)}:${parseInt(rp, 16)}` === want) return Number(c[7]);
    }
  }
  return undefined;
}

// The caller: "letta-code" for root in the namespace, a container caller's name for its token from outside it, else undefined.
// Also what the log may say about a refused one (a uid, never a token).
function callerOf(state, req, uid) {
  if (uid !== undefined) return uid === 0 ? { name: 'letta-code' } : { refused: `uid ${uid}${uid >= AGENT_UIDS[0] && uid <= AGENT_UIDS[1] ? ' (an agent)' : ''}` };
  const bearer = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
  const shown = bearer ? bearer[1] : String(req.headers['x-api-key'] || '');
  if (!shown) return { refused: 'no token' };
  for (const [name, t] of state.tokens) {
    if (shown.length === t.length && crypto.timingSafeEqual(Buffer.from(shown), Buffer.from(t))) return { name };
  }
  return { refused: 'unknown token' };
}

// ---------------------------------------------------------------- one log line per request

function log(fields) {
  const parts = [new Date().toISOString()];
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === '') continue;
    const s = String(v);
    parts.push(`${k}=${/[\s"]/.test(s) ? JSON.stringify(s) : s}`);
  }
  process.stdout.write(parts.join(' ') + '\n');
}

// ---------------------------------------------------------------- the usage log

// A model call is a POST to <service>/.../chat/completions (OpenAI-style) or .../messages (Anthropic-style). For each one the proxy
// keeps, in memory only, what the answer's own usage says (prompt tokens with the cache, answer tokens, cache reads and writes), the
// model, the agent (the Letta Code agent id the request's system prompt names) and the request's shape: how many characters the
// system prompt, each role's messages and the tool definitions take, the tools' names and descriptions, the skills listed. Never the
// text of a message, a key or a token. A restart starts the log again.

// Text of a message's content: a string, or the text of its parts (an image counts as nothing).
const textOf = (c) => typeof c === 'string' ? c : Array.isArray(c)
  ? c.map((p) => (typeof p === 'string' ? p : p && typeof p.text === 'string' ? p.text : p && p.type && !/image/.test(p.type) ? JSON.stringify(p) : '')).join('')
  : c == null ? '' : JSON.stringify(c);
const AGENT_ID = /agent-local-[A-Za-z0-9-]+/;

// The shape of a request body (null when it is not JSON).
function shapeOf(raw) {
  let j;
  try { j = JSON.parse(raw); } catch { return null; }
  if (!j || typeof j !== 'object') return null;
  const chars = { system: 0, user: 0, assistant: 0, toolResults: 0, tools: 0 };
  let system = j.system === undefined ? '' : textOf(j.system);
  const messages = Array.isArray(j.messages) ? j.messages : [];
  for (const m of messages) {
    const role = m && m.role;
    const t = textOf(m && m.content) + (m && m.tool_calls ? JSON.stringify(m.tool_calls) : '');
    if (role === 'system' || role === 'developer') system += t;
    else if (role === 'assistant') chars.assistant += t.length;
    else if (role === 'tool') chars.toolResults += t.length;
    else if (role === 'user' && Array.isArray(m.content)) {
      // an Anthropic-style tool result is a part of a user message
      for (const p of m.content) (p && p.type === 'tool_result' ? (chars.toolResults += textOf(p.content).length) : (chars.user += textOf([p]).length));
    } else if (role === 'user') chars.user += t.length;
  }
  chars.system = system.length;
  const tools = Array.isArray(j.tools) ? j.tools.map((t) => ({
    name: String((t && t.function && t.function.name) || (t && t.name) || '?'),
    description: String((t && t.function && t.function.description) || (t && t.description) || '').slice(0, 2000),
    chars: JSON.stringify(t).length,
  })) : [];
  chars.tools = Array.isArray(j.tools) ? JSON.stringify(j.tools).length : 0;
  const list = /<available_skills>\n([\s\S]*?)<\/available_skills>/.exec(system);
  const skills = list ? list[1].split('\n').map((l) => ({ name: (/^- `([^`]+)`/.exec(l) || [])[1], chars: l.length + 1 })).filter((x) => x.name) : [];
  const effort = typeof j.reasoning_effort === 'string' ? j.reasoning_effort : (j.reasoning && typeof j.reasoning.effort === 'string' ? j.reasoning.effort : null);
  return {
    model: typeof j.model === 'string' ? j.model : null, agent: (AGENT_ID.exec(system) || [])[0] || null, effort,
    messages: messages.length, chars, tools, skills,
  };
}

// Reads the usage out of an answer as it passes (an event stream line by line, a JSON answer whole); null for a compressed answer.
function usageScanner(headers) {
  const enc = String(headers['content-encoding'] || 'identity').toLowerCase();
  if (enc !== 'identity') return null;
  const sse = /event-stream/i.test(String(headers['content-type'] || ''));
  const dec = new StringDecoder('utf8');
  const u = { seen: false, prompt: 0, completion: 0, cached: 0, cacheWrite: 0, model: null };
  const take = (o) => {
    if (!o || typeof o !== 'object') return;
    if (typeof o.model === 'string') u.model = o.model;
    if (o.message && typeof o.message.model === 'string') u.model = o.message.model;
    const x = o.usage || (o.message && o.message.usage);
    if (!x || typeof x !== 'object') return;
    if (typeof x.prompt_tokens === 'number') {  // OpenAI-style: the prompt counts the cache already
      u.prompt = x.prompt_tokens; u.completion = Number(x.completion_tokens) || 0;
      u.cached = Number(x.prompt_tokens_details && x.prompt_tokens_details.cached_tokens) || 0; u.cacheWrite = Number(x.cache_write_tokens) || 0;
      u.seen = true;
      return;
    }
    if (typeof x.input_tokens === 'number') {  // Anthropic-style: input leaves the cache out
      const r = Number(x.cache_read_input_tokens) || 0, w = Number(x.cache_creation_input_tokens) || 0;
      u.prompt = x.input_tokens + r + w; u.cached = r; u.cacheWrite = w; u.seen = true;
    }
    if (typeof x.output_tokens === 'number') { u.completion = x.output_tokens; u.seen = true; }
  };
  let tail = '', whole = '', size = 0;
  const line = (l) => { const m = /^data:\s*(\{.*\})\s*$/.exec(l); if (m) { try { take(JSON.parse(m[1])); } catch { /* not JSON */ } } };
  return {
    push(chunk) {
      size += chunk.length;
      if (sse) {
        tail += dec.write(chunk);
        const lines = tail.split('\n');
        tail = lines.pop();
        lines.forEach(line);
        if (tail.length > ANSWER_MAX) tail = '';
      } else if (size <= ANSWER_MAX) whole += dec.write(chunk);
    },
    end() {
      if (sse) line(tail + dec.end());
      else if (size <= ANSWER_MAX) { try { take(JSON.parse(whole + dec.end())); } catch { /* not JSON */ } }
      return u.seen ? u : null;
    },
  };
}

// The log of one proxy process.
function createMeter() {
  const ledger = [], recent = [];
  let seq = 0, lastCall = 0;
  return {
    // a model call starts: returns what follows it (its body, its answer, its end)
    begin(service) {
      lastCall = Date.now();
      const t = lastCall, chunks = [];
      let size = 0, scanner = null;
      return {
        body(req) { req.on('data', (d) => { size += d.length; if (size <= BODY_MAX) chunks.push(d); }); },
        answer(ures) { scanner = usageScanner(ures.headers); if (scanner) ures.on('data', (d) => scanner.push(d)); },
        end(status) {
          const shape = size <= BODY_MAX ? shapeOf(Buffer.concat(chunks).toString('utf8')) : null;
          const u = scanner ? scanner.end() : null;
          const e = {
            seq: ++seq, t, service, model: (shape && shape.model) || (u && u.model) || null, agent: shape ? shape.agent : null, status,
            prompt: u ? u.prompt : null, completion: u ? u.completion : null, cached: u ? u.cached : null, cacheWrite: u ? u.cacheWrite : null,
          };
          ledger.push(e);
          while (ledger.length > LEDGER_MAX) ledger.shift();
          if (shape) {
            recent.push({ ...shape, seq: e.seq, time: new Date(t).toISOString(), service, status, model: e.model, usage: u ? { prompt: u.prompt, completion: u.completion, cached: u.cached, cacheWrite: u.cacheWrite } : null });
            while (recent.length > RECENT_MAX) recent.shift();
          }
        },
      };
    },
    usage(after) { return { seq, lastCall, entries: ledger.filter((e) => e.seq > after) }; },
    recent() { return recent.slice(); },
  };
}

function usageAnswer(state, req, res, info, done) {
  const who = callerOf(state, req, info.uidOf(req.socket));
  if (!who.name) { refuse(res, 401, 'not accepted'); return done(401, { refused: who.refused }); }
  if (!state.usageCallers.has(who.name)) { refuse(res, 403, `the usage log is not open to ${who.name}`); return done(403, { caller: who.name }); }
  const q = /[?&]after=(\d+)/.exec(req.url || '');
  const body = JSON.stringify(req.url.startsWith('/_usage') ? info.meter.usage(q ? Number(q[1]) : 0) : info.meter.recent());
  res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' });
  res.end(body);
  done(200, { caller: who.name });
}

// ---------------------------------------------------------------- HTTP: /<service>/<path of the service's API>

function refuse(res, status, message) {
  const body = JSON.stringify({ error: { message } });
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-refused-by': 'key-proxy' });
  res.end(body);
}

function handleHttp(getState, req, res, info) {
  const t0 = Date.now();
  const state = getState();
  const m = /^\/([a-z0-9][a-z0-9-]*)(\/[^?#]*)?(\?[^#]*)?$/.exec(req.url || '');
  const entry = { http: req.method, service: m ? m[1] : undefined, path: m ? (m[2] || '/') : '(bad path)' };
  const done = (status, extra) => log({ ...entry, status, ms: Date.now() - t0, ...extra });

  const bare = String(req.url || '').split('?')[0];
  if (req.method === 'GET' && (bare === '/_usage' || bare === '/_debug/requests')) {
    entry.service = '-'; entry.path = bare;
    req.resume();
    return usageAnswer(state, req, res, info, done);
  }
  if (req.url === '/-/health') {
    const body = JSON.stringify({ ok: true, services: state.services.size });
    res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) });
    return res.end(body);
  }
  const s = m && state.services.get(m[1]);
  if (!s) {
    refuse(res, m && m[1] === 'llm' ? 503 : 404, m && m[1] === 'llm' ? 'llm is not set up yet: connect an account in the AI Hub (AI Providers)' : 'no such service');
    req.resume();
    return done(res.statusCode);
  }
  const who = callerOf(state, req, info.uidOf(req.socket));
  if (!who.name) { entry.refused = who.refused; refuse(res, 401, 'not accepted'); req.resume(); return done(401); }
  entry.caller = who.name;
  if (!s.callers.has(who.name)) { refuse(res, 403, `${s.name} is not open to ${who.name}`); req.resume(); return done(403); }
  if (s.auth.type !== 'none' && !s.key) { refuse(res, 503, `${s.name} has no key yet: connect an account in the AI Hub (AI Providers)`); req.resume(); return done(503); }

  const headers = {};
  const dropped = new Set(String(req.headers.connection || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean));
  for (const [k, v] of Object.entries(req.headers)) {
    // whatever key or token came is dropped: authorization, x-api-key and the service's own key header
    if (HOP.has(k) || dropped.has(k) || k === 'expect' || k === 'authorization' || k === 'x-api-key' ||
      (s.auth.type === 'header' && k === s.auth.name.toLowerCase())) continue;
    headers[k] = v;
  }
  headers.host = s.url.host;
  if (s.auth.type === 'bearer') headers.authorization = `Bearer ${s.key}`;
  else if (s.auth.type === 'header') headers[s.auth.name.toLowerCase()] = s.key;
  const call = req.method === 'POST' && /\/(chat\/completions|messages)$/.test(m[2] || '') ? info.meter.begin(s.name) : null;
  forward(s, req, res, headers, m, entry, done, call);
}

// Sends the request on to the service and its answer back, both streamed (a model's answer arrives token by token).
function forward(s, req, res, headers, m, entry, done, call) {
  const lib = s.url.protocol === 'https:' ? https : http;
  const up = lib.request({
    protocol: s.url.protocol, hostname: s.url.hostname, port: s.url.port || undefined,
    method: req.method, path: s.base + (m[2] || '/') + (m[3] || ''), headers, timeout: UPSTREAM_IDLE_MS,
  }, (ures) => {
    const out = {};
    for (const [k, v] of Object.entries(ures.headers)) if (!HOP.has(k)) out[k] = v;
    res.writeHead(ures.statusCode, ures.statusMessage, out);
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    if (call) call.answer(ures);
    ures.pipe(res);
    ures.on('error', () => res.destroy());
  });
  up.on('timeout', () => up.destroy(new Error('ETIMEDOUT')));
  up.on('error', (e) => {
    if (!res.headersSent) refuse(res, 502, `cannot reach ${s.name} (${e.code || 'error'})`);
    else res.destroy();
    entry.error = e.code || 'error';
  });
  res.on('close', () => {
    if (call) call.end(res.headersSent ? res.statusCode : 0);
    if (!res.writableFinished) { up.destroy(); return done(res.headersSent ? res.statusCode : 0, { aborted: 'yes' }); }
    done(res.statusCode);
  });
  req.pipe(up);
  if (call) call.body(req);
}

// ---------------------------------------------------------------- start, reload, the two commands

// uidOf (socket -> uid) and port are for the tests; the server always asks the kernel (peerUid) and listens where config.json says.
function start(paths, { quiet, uidOf = (s) => peerUid(s), port } = {}) {
  let state;
  try { state = load(paths.config, paths.keys); } catch (e) {
    log({ start: 'bad files', error: e.message, kept: 'nothing set up' });
    state = { hosts: defaultHosts(), port: 8080, services: new Map(), tokens: new Map(), usageCallers: new Set() };
  }
  const stamp = () => [paths.config, paths.keys].map((p) => { try { const st = fs.statSync(p); return `${st.mtimeMs}:${st.size}:${st.ino}`; } catch { return '-'; } }).join('|');
  let seen = stamp();
  const reload = (why) => {
    seen = stamp();
    try { state = load(paths.config, paths.keys); log({ reload: 'ok', why, services: state.services.size }); }
    catch (e) { log({ reload: 'failed', why, error: e.message, kept: 'the files read before' }); }
  };
  // the hub rewrites the files: read them again when either changed, before the request that follows
  const getState = () => { if (stamp() !== seen) reload('changed'); return state; };
  const info = { uidOf, meter: createMeter() };
  const servers = state.hosts.map((host) => {
    const h = http.createServer((req, res) => handleHttp(getState, req, res, info));
    h.on('clientError', (e, socket) => socket.destroy());
    return { h, host };
  });
  const ready = Promise.all(servers.map(({ h, host }) => new Promise((ok, bad) => { h.once('error', bad); h.listen(port ?? state.port, host, ok); }))).then(() => {
    if (!quiet) log({ start: 'listening', on: state.hosts.join(','), port: servers[0].h.address().port, services: [...state.services.keys()].join(',') || 'none yet' });
  });
  const close = () => Promise.all(servers.map(({ h }) => new Promise((ok) => h.close(() => ok()))));
  return { httpServer: servers[0].h, ready, reload: () => reload('signal'), close };
}

function main(argv) {
  const paths = {
    config: process.env.KEY_PROXY_CONFIG || '/etc/key-proxy/config.json',
    keys: process.env.KEY_PROXY_KEYS || '/etc/key-proxy/keys.json',
  };
  const [cmd] = argv;
  if (cmd === 'check') {
    let state;
    try { state = load(paths.config, paths.keys); } catch (e) { console.error(`key-proxy: ${e.message}`); process.exit(3); }
    for (const s of state.services.values()) {
      console.log(`${s.name} (${s.url.origin + s.base}, ${s.auth.type}${s.auth.type !== 'none' && !s.key ? ', NO KEY YET' : ''}): ${[...s.callers].join(', ')}`);
    }
    if (!state.services.size) console.log('no services yet');
    console.log(`container callers with a token: ${[...state.tokens.keys()].join(', ') || 'none'}`);
    console.log(`usage log open to: ${[...state.usageCallers].join(', ') || 'nobody'}`);
    return;
  }
  if (cmd) { console.error('usage: node server.js [check]'); process.exit(2); }
  const srv = start(paths);
  srv.ready.catch((e) => { console.error(`key-proxy cannot listen: ${e.code || e.message}`); process.exit(3); });
  process.on('SIGHUP', srv.reload);
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { srv.close(); setTimeout(() => process.exit(0), 2000).unref(); });
}

module.exports = { load, start, peerUid, callerOf, shapeOf, usageScanner };
if (require.main === module) main(process.argv.slice(2));
