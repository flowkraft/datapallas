#!/usr/bin/env node
// key-proxy: keeps secrets away from the agents. A caller calls a service (any HTTP(S) API with a key) through the proxy, and the
// proxy adds the secret on the way, so no agent ever holds one. The container its agents work in runs in the proxy's network
// namespace (compose: network_mode: service:<the proxy>), so for a connection from inside it the kernel says which uid opened it
// (/proc/net/tcp; a process cannot make a socket for another uid): that container's own process runs as root, every agent's commands
// as the agent's own Linux user. A service names its callers:
// - the namespace caller (KEY_PROXY_NAMESPACE_CALLER names it; not set: there is none): a connection opened by root in that
//   namespace. An agent's user, agent-none or any other uid there is refused, whatever it sends. In the Agora it is "letta-code"
//   (its compose), whose process makes the model calls;
// - any other name: a container outside the namespace (in the Agora: the hub server, the voice worker, code-server), which shows
//   its own per-install token from keys.json as its key (Authorization: Bearer, or x-api-key). A connection from inside the
//   namespace never counts as one of these, so an agent cannot use a token even if it had one.
// Per request it does five things and nothing more: who are you, may you, swap the key (whatever key came is dropped, the real one
// set), forward the request and the answer unchanged and streamed, log one line (never a key, a body or a query). For a model call
// it also notes in memory what the call used (the usage log, below), for the hub's Agents Events & Debug page. The llm service alone
// may send a model call elsewhere than its account (another connected account, the agents' own GPU) and fixes a few things on the way
// (the GPU section below).
// A service marked native is also answered at its upstream's own address: a caller in the namespace calls that address itself (in the
// Agora, Letta Code calls each connected account with its own provider at https://api.anthropic.com, ...); the name leads to this
// proxy, on 443 in the namespace, which swaps the placeholder key for the real one and changes nothing else (the TLS section below).
// No npm packages: Node's own http, https, net, tls and fs, and the openssl command for the certificates. See README.md.
//
//   node server.js           run, and run again when it ends (supervise, below: the container and its namespace stay)
//   node server.js serve     run (files from KEY_PROXY_CONFIG and KEY_PROXY_KEYS, default /etc/key-proxy/{config,keys}.json; the
//                            namespace caller's name in KEY_PROXY_NAMESPACE_CALLER;
//                            where to listen when config.json does not say: KEY_PROXY_LISTEN_HOSTS, comma separated, else 127.0.0.1;
//                            the install's own CA in KEY_PROXY_TLS_DIR, default /var/lib/key-proxy)
//   node server.js check     read both files, print each service, its upstream and who may call it (never a value)
//   GET /-/ca.pem            the install's CA certificate (public), for the caller in the namespace to trust (in the Agora:
//                            helpers/letta-code/start.sh)
//   GET /_usage?after=<seq>  the usage log since <seq>, GET /_debug/requests the shapes of the last calls: for the container
//                            callers config.json names in usage.callers (the hub) only
//   PUT|GET /_route          where the agents' own GPU is, and what the llm service did with it (the same callers only; below)
//   POST /_private-query     an agent's read-only query whose rows go to the user's sensitive-data pad, not to the agent (below)
//   POST /_a2a/<op>          an agent's message to a colleague agent, passed to the hub with the asking agent's name (below)
//
// The hub writes both files (AI Providers); the proxy reads them again when either changes (and on SIGHUP). Missing files mean
// nothing is set up yet: every service answers 503 until they come. A bad file is logged and the files read before are kept.
'use strict';
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const dns = require('node:dns');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const tls = require('node:tls');
const { StringDecoder } = require('node:string_decoder');

const NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;
// a DNS name in lower case, as a provider's address and a TLS server name are written
const HOSTNAME = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;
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
function load(configPath, keysPath, namespaceCaller = process.env.KEY_PROXY_NAMESPACE_CALLER || '') {
  if (namespaceCaller && !NAME.test(namespaceCaller)) throw new Error('KEY_PROXY_NAMESPACE_CALLER: lower case letters, digits and -');
  const inNamespace = (c) => !!namespaceCaller && c === namespaceCaller;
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
  if (!Array.isArray(usageCallers) || !usageCallers.every((c) => typeof c === 'string' && NAME.test(c) && !inNamespace(c))) fail('config: usage.callers is a list of container callers named in keys.json');

  const tokens = new Map();
  for (const [caller, t] of Object.entries(keys.callers || {})) {
    if (!NAME.test(caller) || inNamespace(caller)) fail(`keys: caller name '${caller}' must be lower case letters, digits and -, not the namespace caller's`);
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
    if (!Array.isArray(callers) || !callers.length || !callers.every((c) => typeof c === 'string' && NAME.test(c))) fail(`config: service ${name}: callers is a list: the namespace caller and/or container callers named in keys.json`);
    // native: also answered at the upstream's own address, on 443 in the namespace (the TLS section), one service per address
    if (s.native !== undefined && typeof s.native !== 'boolean') fail(`config: service ${name}: native is true or false`);
    const native = s.native === true;
    if (native) {
      if (u.protocol !== 'https:' || u.port || !HOSTNAME.test(u.hostname) || net.isIP(u.hostname)) fail(`config: service ${name}: a native service's upstream is https:// at a name, on the usual port`);
      if (!callers.some(inNamespace)) fail(`config: service ${name}: a native service is answered in the namespace only (callers names the namespace caller, ${namespaceCaller || 'none: KEY_PROXY_NAMESPACE_CALLER is not set'})`);
      const other = [...services.values()].find((x) => x.native && x.url.hostname === u.hostname);
      if (other) fail(`config: services ${other.name} and ${name} are both native at ${u.hostname}`);
    }
    const k = (keys.services || {})[name];
    let key;
    if (auth.type !== 'none' && k !== undefined) {
      if (!obj(k) || typeof k.key !== 'string' || !k.key) fail(`keys: service ${name}: { "key": "..." }`);
      key = k.key;
    }
    services.set(name, { name, url: u, base: u.pathname.replace(/\/$/, ''), auth, callers: new Set(callers), key, native });
  }
  const natives = new Map([...services.values()].filter((s) => s.native).map((s) => [s.url.hostname, s]));
  // the private query (the sensitive-data pad): where to ask the hub and Chat2DB, and the tools key; absent while the pad is off
  let privateQuery = null;
  if (config.privateQuery !== undefined || keys.privateQuery !== undefined) {
    const pq = config.privateQuery, pk = keys.privateQuery;
    if (!obj(pq) || !obj(pk)) fail('config: privateQuery { hub, chat2db } and keys: privateQuery { key } come together');
    const url = (v, what) => { let u; try { u = new URL(v); } catch { fail(`config: privateQuery.${what} is not a URL`); } if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) fail(`config: privateQuery.${what} is an http(s) address`); return u; };
    if (typeof pk.key !== 'string' || pk.key.length < 32) fail('keys: privateQuery.key is a string of at least 32 characters');
    privateQuery = { hub: url(pq.hub, 'hub'), chat2db: url(pq.chat2db, 'chat2db'), key: pk.key };
  }
  // the agents' messages to each other: where to ask the hub, and the key it checks; off until both files have it
  let a2a = null;
  if (config.a2a !== undefined && keys.a2a !== undefined) {
    const c = config.a2a, k = keys.a2a;
    if (!obj(c) || !obj(k)) fail('config: a2a { hub } and keys: a2a { key } are objects');
    let u;
    try { u = new URL(c.hub); } catch { fail('config: a2a.hub is not a URL'); }
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) fail('config: a2a.hub is an http(s) address');
    if (typeof k.key !== 'string' || k.key.length < 32) fail('keys: a2a.key is a string of at least 32 characters');
    a2a = { hub: u, key: k.key };
  }
  return { hosts, port, services, natives, tokens, usageCallers: new Set(usageCallers), privateQuery, a2a, namespaceCaller };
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

// The caller: the namespace caller for root in the namespace (none set: refused), a container caller's name for its token from
// outside it, else undefined.
// Also what the log may say about a refused one (a uid, never a token). req is not read for a uid (a connection from the namespace).
function callerOf(state, req, uid) {
  if (uid !== undefined) return uid === 0 && state.namespaceCaller ? { name: state.namespaceCaller } : { refused: `uid ${uid}${uid >= AGENT_UIDS[0] && uid <= AGENT_UIDS[1] ? ' (an agent)' : uid === 0 ? ' (no namespace caller set)' : ''}` };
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

// A model call is a POST to .../chat/completions (OpenAI-style), .../responses (OpenAI's Responses), .../messages (Anthropic-style)
// or .../models/<model>:generateContent and :streamGenerateContent (Gemini). For each one the proxy
// keeps, in memory only, what the answer's own usage says (prompt tokens with the cache, answer tokens, cache reads and writes), the
// model, the agent (the Letta Code agent id the request names, AGENT_INFO) and the request's shape: how many characters the
// system prompt, each role's messages and the tool definitions take, the tools' names and descriptions, the skills listed. Never the
// text of a message, a key or a token. A restart starts the log again.

// Text of a message's content: a string, or the text of its parts (an image counts as nothing).
const textOf = (c) => typeof c === 'string' ? c : Array.isArray(c)
  ? c.map((p) => (typeof p === 'string' ? p : p && typeof p.text === 'string' ? p.text : p && p.type && !/image/.test(p.type) ? JSON.stringify(p) : '')).join('')
  : c == null ? '' : JSON.stringify(c);
const AGENT_ID = /agent-local-[A-Za-z0-9-]+/;
// Which agent a request is for: Letta Code names it in the system prompt of a memfs-v1 agent (<memory_metadata>, "- AGENT_ID: ...").
// A memfs-v2 agent's prompt (a root MEMORY.md, every agent Letta Code 0.34 makes) leaves that block out: there the id is only in
// Letta Code's own reminder in the user's turn (buildAgentInfo). Only that line is read from the user's messages, so an id that a
// user or a colleague writes names no agent.
const AGENT_INFO = /<system-reminder>\s*This is an automated message providing information about you\.\s*\n- \*\*Agent ID \(also stored in `AGENT_ID` env var\)\*\*: (agent-local-[A-Za-z0-9-]+)/;

// The shape of a request body (null when it is not JSON).
function shapeOf(raw) {
  let j;
  try { j = JSON.parse(raw); } catch { return null; }
  if (!j || typeof j !== 'object') return null;
  const chars = { system: 0, user: 0, assistant: 0, toolResults: 0, tools: 0 };
  let reminded = null;  // the agent Letta Code's reminder names, the newest one
  const remindedIn = (t) => { const r = AGENT_INFO.exec(t); if (r) reminded = r[1]; };
  let system = j.system === undefined ? '' : textOf(j.system);
  if (typeof j.instructions === 'string') system += j.instructions;  // Responses
  if (j.systemInstruction) system += textOf(j.systemInstruction.parts || j.systemInstruction);  // Gemini
  // the conversation: messages (chat, Anthropic), input items (Responses), contents (Gemini)
  const messages = Array.isArray(j.messages) ? j.messages : Array.isArray(j.input) ? j.input : Array.isArray(j.contents) ? j.contents : [];
  for (const m of messages) {
    if (m && m.type === 'function_call_output') { chars.toolResults += textOf(m.output).length; continue; }  // Responses items
    if (m && (m.type === 'function_call' || m.type === 'reasoning')) { chars.assistant += JSON.stringify(m).length; continue; }
    if (m && Array.isArray(m.parts)) {  // Gemini: user or model, its parts text, a function call or a function's answer
      for (const p of m.parts) {
        if (p && p.functionResponse) chars.toolResults += JSON.stringify(p.functionResponse).length;
        else if (p && p.functionCall) chars.assistant += JSON.stringify(p.functionCall).length;
        else if (p && typeof p.text === 'string') { chars[m.role === 'model' ? 'assistant' : 'user'] += p.text.length; if (m.role !== 'model') remindedIn(p.text); }
      }
      continue;
    }
    const role = m && m.role;
    const t = textOf(m && m.content) + (m && m.tool_calls ? JSON.stringify(m.tool_calls) : '');
    if (role === 'user') remindedIn(t);
    if (role === 'system' || role === 'developer') system += t;
    else if (role === 'assistant') chars.assistant += t.length;
    else if (role === 'tool') chars.toolResults += t.length;
    else if (role === 'user' && Array.isArray(m.content)) {
      // an Anthropic-style tool result is a part of a user message
      for (const p of m.content) (p && p.type === 'tool_result' ? (chars.toolResults += textOf(p.content).length) : (chars.user += textOf([p]).length));
    } else if (role === 'user') chars.user += t.length;
  }
  chars.system = system.length;
  // Gemini groups its function declarations in one tools entry
  const toolList = Array.isArray(j.tools) ? j.tools.flatMap((t) => (t && Array.isArray(t.functionDeclarations) ? t.functionDeclarations : [t])) : [];
  const tools = toolList.map((t) => ({
    name: String((t && t.function && t.function.name) || (t && t.name) || '?'),
    description: String((t && t.function && t.function.description) || (t && t.description) || '').slice(0, 2000),
    chars: JSON.stringify(t).length,
  }));
  chars.tools = Array.isArray(j.tools) ? JSON.stringify(j.tools).length : 0;
  const list = /<available_skills>\n([\s\S]*?)<\/available_skills>/.exec(system);
  const skills = list ? list[1].split('\n').map((l) => ({ name: (/^- `([^`]+)`/.exec(l) || [])[1], chars: l.length + 1 })).filter((x) => x.name) : [];
  // the thinking level asked for: chat, Responses (and OpenRouter), Anthropic, Gemini
  const str = (v) => (typeof v === 'string' ? v : null);
  const thinking = j.generationConfig && j.generationConfig.thinkingConfig;
  const effort = str(j.reasoning_effort) ?? str(j.reasoning && j.reasoning.effort) ?? str(j.output_config && j.output_config.effort) ?? str(thinking && thinking.thinkingLevel);
  return {
    model: typeof j.model === 'string' ? j.model : null, agent: (AGENT_ID.exec(system) || [])[0] || reminded, effort,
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
    if (Array.isArray(o)) { o.forEach(take); return; }  // a Gemini stream asked for without alt=sse: one JSON array
    if (!o || typeof o !== 'object') return;
    // Responses: the answer (or a stream event's) response; its input counts the cache already
    const resp = o.response && typeof o.response === 'object' ? o.response : o.object === 'response' ? o : null;
    if (resp) {
      if (typeof resp.model === 'string') u.model = resp.model;
      const x = resp.usage;
      if (x && typeof x.input_tokens === 'number') {
        u.prompt = x.input_tokens; u.completion = Number(x.output_tokens) || 0;
        u.cached = Number(x.input_tokens_details && x.input_tokens_details.cached_tokens) || 0; u.cacheWrite = 0; u.seen = true;
      }
      return;
    }
    // Gemini: the prompt counts the cache already; the answer's tokens are its text and its thinking
    if (o.usageMetadata && typeof o.usageMetadata === 'object') {
      const g = o.usageMetadata;
      if (typeof o.modelVersion === 'string') u.model = o.modelVersion;
      if (typeof g.promptTokenCount === 'number') {
        u.prompt = g.promptTokenCount; u.completion = (Number(g.candidatesTokenCount) || 0) + (Number(g.thoughtsTokenCount) || 0);
        u.cached = Number(g.cachedContentTokenCount) || 0; u.cacheWrite = 0; u.seen = true;
      }
      return;
    }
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
    // a model call starts: returns what follows it (its body, its answer, its end); pathModel: the model a Gemini call names in its path
    begin(service, pathModel = null) {
      lastCall = Date.now();
      const t = lastCall, chunks = [];
      let size = 0, scanner = null;
      return {
        body(req) { req.on('data', (d) => { size += d.length; if (size <= BODY_MAX) chunks.push(d); }); },
        answer(ures) { scanner = usageScanner(ures.headers); if (scanner) ures.on('data', (d) => scanner.push(d)); },
        // target: "gpu" when the agents' own GPU answered (its model then), else the account
        end(status, target = 'cloud', gpuModel = null) {
          const shape = size <= BODY_MAX ? shapeOf(Buffer.concat(chunks).toString('utf8')) : null;
          const u = scanner ? scanner.end() : null;
          const e = {
            seq: ++seq, t, service, target, model: gpuModel || (shape && shape.model) || pathModel || (u && u.model) || null, agent: shape ? shape.agent : null, status,
            prompt: u ? u.prompt : null, completion: u ? u.completion : null, cached: u ? u.cached : null, cacheWrite: u ? u.cacheWrite : null,
          };
          ledger.push(e);
          while (ledger.length > LEDGER_MAX) ledger.shift();
          if (shape) {
            recent.push({ ...shape, seq: e.seq, time: new Date(t).toISOString(), service, status, model: e.model, usage: u ? { prompt: u.prompt, completion: u.completion, cached: u.cached, cacheWrite: u.cacheWrite } : null });
            while (recent.length > RECENT_MAX) recent.shift();
          }
          return u;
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

// ---------------------------------------------------------------- the agents' own GPU, and the llm service's few fixes
//
// The hub rents a GPU machine on Vast.ai that serves an open model with vLLM (AI Providers, Own GPUs). Every few seconds it says on
// PUT /_route where that machine is: its HTTPS address, the key vLLM asks for, the certificate the hub made for that machine (the only
// one trusted: pinned, no name check), the model name it serves. While that route is fresh (ROUTE_TTL), every chat completion of the
// `llm` service (the main account: a model without an account mark, below) goes to the GPU with the model name swapped; when the GPU
// refuses it or cannot be reached before it answers, the same request goes to the main account instead (and an unreachable GPU rests
// GPU_REST_MS). A route the hub stopped repeating is forgotten: everything goes to the account, as without a GPU. The answer of
// PUT /_route (also GET /_route) says what really happened: where the next request goes, where the last one went, since when and why
// the requests go to the account although the GPU is wanted, and the timing of each chat request (time to the first token, generation
// time, tokens; no text) for the GPU's speed statistics. In memory only; for the container callers of usage.callers (the hub) only.
// Only chat completions: an Anthropic-style call (.../messages) and every other path always go to the account. Letta Code's own call
// of the main account at the account's own address (the TLS section) is the same: its chat completions go to the GPU, the rest not.
//
// The llm service (the ports of the fixes the Agora's first agents needed for OpenCode Go):
// - a model "~<account>/<model>" goes to the service llm-<account> (another connected account, written by the hub), as <model>: one
//   Letta Code provider reaches every account (aiProviders.ts);
// - an upstream on opencode.ai gets the x-opencode-session header it asks for (one per request);
// - a path that repeats the upstream's /v1 (Letta Code's Anthropic-style client adds /v1/messages to a base that ends in /v1) loses one;
// - a Claude call that thinks (.../messages, model claude-*) drops a thinking block whose signature no longer fits (the agent's memory is
//   part of the prompt the signature is bound to; without this, every turn after a memory change is refused for good).
const ROUTE_TTL = 20000;
const GPU_REST_MS = 30000;
const CONNECT_MS = 10000;
const CALLS_MAX = 500;
const LLM_BODY_MAX = 64 * 1024 * 1024;
const BINDING_BETA = 'thinking-binding-controls-2026-08-01';
const ACCOUNT_MARK = /^~([a-z0-9][a-z0-9-]{0,30})\/(.+)$/;

function createRouter() {
  const boot = crypto.randomBytes(4).toString('hex');
  let route = { want: false, gpu: null, why: null, label: null, from: null, at: 0 };
  let cloudSince = null, reason = null, last = null, lastGpuAt = 0, gpuDownUntil = 0, callSeq = 0;
  const calls = [];
  const live = () => Date.now() - route.at < ROUTE_TTL;
  const wanted = () => live() && !!route.want;
  const r = {
    boot,
    wanted,
    /** the GPU a chat request goes to now, or null */
    gpuNow: () => (wanted() && route.gpu && Date.now() >= gpuDownUntil ? route.gpu : null),
    /** the requests go to the account although the GPU is wanted: since when and why (the first reason is kept until the GPU answers) */
    onCloud(why) { if (wanted() && cloudSince === null) { cloudSince = Date.now(); reason = why; } },
    rest() { gpuDownUntil = Date.now() + GPU_REST_MS; },
    /** why a chat request goes to the account although the GPU is wanted */
    whyNot: () => (route.gpu && Date.now() < gpuDownUntil ? 'the GPU could not be reached a moment ago (it is tried again every 30 s)' : route.why || 'the GPU is not ready'),
    gpuAnswered(at) { lastGpuAt = at; cloudSince = null; reason = null; gpuDownUntil = 0; },
    lastCall(c) { last = c; },
    timed(c) { calls.push({ seq: ++callSeq, ...c }); while (calls.length > CALLS_MAX) calls.shift(); },
    /** sets the route the hub says; true when where the requests go changed (wanted or not, the machine, the model), for the log. Another machine is tried at once (no rest). */
    set(x) {
      // a hub that does not want the GPU never takes the route from another one that does (two hubs on one proxy: development)
      if (!x.want && wanted() && route.from && x.from !== route.from) return false;
      const machine = (gpu) => (gpu ? `${gpu.baseUrl}|${gpu.model}|${gpu.ca}` : '');
      const before = `${wanted()}|${machine(route.gpu)}`;
      const was = wanted();
      const g = x.gpu && typeof x.gpu === 'object' && typeof x.gpu.baseUrl === 'string' && /^https:\/\//.test(x.gpu.baseUrl) && typeof x.gpu.apiKey === 'string' &&
        typeof x.gpu.ca === 'string' && typeof x.gpu.model === 'string' ? x.gpu : null;
      route = { want: !!x.want, gpu: g, why: typeof x.why === 'string' ? x.why : null, label: typeof x.label === 'string' ? x.label : null, from: typeof x.from === 'string' ? x.from : null, at: Date.now() };
      const changed = before !== `${route.want}|${machine(g)}`;
      if (changed) gpuDownUntil = 0;
      if (!route.want) { cloudSince = null; reason = null; gpuDownUntil = 0; return changed; }
      if (!was) { cloudSince = null; reason = null; }
      if (!route.gpu) r.onCloud(route.why || 'the GPU is not ready');
      return changed;
    },
    status(after = '') {
      const [b, n] = String(after).split(':');
      const from = b === boot ? Number(n) || 0 : 0;
      const w = wanted();
      return {
        boot, want: w, route: r.gpuNow() ? 'gpu' : 'cloud', label: route.label, gpuModel: route.gpu ? route.gpu.model : null,
        cloudSince: w ? cloudSince : null, reason: w ? reason : null, last, lastGpuAt, gpuDownUntil, seq: callSeq, calls: calls.filter((c) => c.seq > from),
      };
    },
  };
  return r;
}

function routeAnswer(state, req, res, info, done) {
  const who = callerOf(state, req, info.uidOf(req.socket));
  const answer = (status, v) => { const body = JSON.stringify(v); res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' }); res.end(body); };
  if (!who.name) { req.resume(); refuse(res, 401, 'not accepted'); return done(401, { refused: who.refused }); }
  if (!state.usageCallers.has(who.name)) { req.resume(); refuse(res, 403, `the route is not open to ${who.name}`); return done(403, { caller: who.name }); }
  const q = /[?&]after=([^&]*)/.exec(req.url || '');
  if (req.method === 'GET') { req.resume(); answer(200, info.router.status(q ? decodeURIComponent(q[1]) : '')); return done(200, { caller: who.name }); }
  if (req.method !== 'PUT') { req.resume(); refuse(res, 405, 'GET or PUT'); return done(405, { caller: who.name }); }
  const parts = [];
  let size = 0;
  req.on('data', (d) => { size += d.length; if (size <= 256 * 1024) parts.push(d); });
  req.on('end', () => {
    let x;
    try { x = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { refuse(res, 400, 'not JSON'); return done(400, { caller: who.name }); }
    if (!x || typeof x !== 'object' || size > 256 * 1024) { refuse(res, 400, 'a route is a JSON object'); return done(400, { caller: who.name }); }
    const changed = info.router.set(x);
    answer(200, info.router.status(x.after));
    // the hub repeats its route every few seconds: one log line when where the requests go changes, not one per repeat
    if (changed) done(200, { caller: who.name, route: info.router.gpuNow() ? 'gpu' : 'cloud' });
  });
}

/** A Claude call that thinks: its stale thinking blocks dropped (Anthropic's own remedy, a beta header). Returns the body to send. */
function dropStaleThinking(headers, j) {
  if (typeof j.model !== 'string' || !j.model.startsWith('claude-')) return false;
  const t = j.thinking;
  if (t && t.type !== 'adaptive' && t.type !== 'enabled') return false;
  j.thinking = { ...(t || { type: 'adaptive' }), block_binding: { prefix_mismatch_behavior: 'drop_block' } };
  const have = String(headers['anthropic-beta'] || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!have.includes(BINDING_BETA)) headers['anthropic-beta'] = [...have, BINDING_BETA].join(',');
  return true;
}

// ---------------------------------------------------------------- the private query (the sensitive-data pad)
//
// POST /_private-query { title, connectionId, sql, keep? } -> { ok, rows, columns }: the db-query skill's --private. An agent's query
// whose rows the user sees and the agent (and so the AI vendor behind it) does not: the rows go to the sensitive-data pad of the call or
// meeting the agent is in (the hub's /api/sensitive/tools, ui-startpage/src/services/sensitive/pad.ts); the agent gets back how many rows
// there are and their columns. Only an agent's own Linux user may ask (the kernel names the uid of the connection; agent-users.conf says
// whose it is, never what the agent says); Letta Code itself, agent-none and the containers outside are refused. Refused too: a query
// that is not read-only (the db-query skill's own check), the pad switched off (AGENTS_SENSITIVE_PAD: no privateQuery in the files, or the
// hub answers 404), the agent in no call or meeting (409 "no call"). The tools key goes to the hub only; the query's error (it may quote
// data) goes to the pad too, the agent is told only that it failed.
// Private values: "$NAME" in the query (upper case, digits, _) is filled here with the value the user picked earlier in the same call or
// meeting, as a quoted SQL text ('...'); the agent never sees it. keep { NAME: "column" } makes the answer a choice: the user picks a row
// on the pad and its columns become those values for the queries after.
const PQ_BODY_MAX = 1024 * 1024;
const PQ_TIMEOUT_MS = 120000;
const READ_ONLY = ['DELETE', 'DROP', 'TRUNCATE', 'UPDATE', 'ALTER', 'INSERT', 'CREATE', 'GRANT', 'REVOKE', 'EXEC', 'EXECUTE'];
const notReadOnly = (sql) => READ_ONLY.find((w) => new RegExp(`\\b${w}\\b`, 'i').test(sql));
const VALUE_REF = /\$([A-Z][A-Z0-9_]{0,39})\b/g;
const valuesIn = (sql) => [...new Set([...sql.matchAll(VALUE_REF)].map((m) => m[1]))];
const fillValues = (sql, values) => sql.replace(VALUE_REF, (_, n) => `'${String(values[n]).replace(/'/g, "''")}'`);

// agent-users.conf (<user> <uid> per line, # comments): uid -> the agent's key; read again when it changes
function agentUsers(file) {
  let seen = null, map = new Map();
  return (uid) => {
    let st;
    try { st = fs.statSync(file); } catch { return undefined; }
    const stamp = `${st.mtimeMs}:${st.size}`;
    if (stamp !== seen) {
      seen = stamp; map = new Map();
      try {
        for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
          const m = /^\s*([a-z][a-z0-9-]{0,40})\s+(\d{1,6})\s*(?:#.*)?$/.exec(line);
          if (m) map.set(Number(m[2]), m[1]);
        }
      } catch { /* unreadable: nobody */ }
    }
    return map.get(uid);
  };
}

// a JSON POST (http or https), its status and answer; never throws
function postJson(url, body, headers = {}) {
  return new Promise((resolve) => {
    const data = Buffer.from(JSON.stringify(body));
    const mod = url.protocol === 'https:' ? https : http;
    const req = mod.request(url, { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': data.length, ...headers }, timeout: PQ_TIMEOUT_MS }, (res) => {
      const parts = [];
      res.on('data', (d) => parts.push(d));
      res.on('end', () => { let j = null; try { j = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { /* not JSON */ } resolve({ status: res.statusCode, json: j }); });
      res.on('error', () => resolve({ status: 0, json: null }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => resolve({ status: 0, json: null }));
    req.end(data);
  });
}

function privateQuery(state, req, res, info, done) {
  const answer = (status, v) => { const body = JSON.stringify(v); res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' }); res.end(body); };
  const uid = info.uidOf(req.socket);
  const agent = uid !== undefined && uid >= AGENT_UIDS[0] && uid <= AGENT_UIDS[1] ? info.agentOf(uid) : undefined;
  if (!agent || agent === 'agent-none') { req.resume(); refuse(res, 403, 'only an agent may run a private query'); return done(403, { refused: uid === undefined ? 'a container' : `uid ${uid}` }); }
  if (req.method !== 'POST') { req.resume(); refuse(res, 405, 'POST'); return done(405, { agent }); }
  const pq = state.privateQuery;
  if (!pq) { req.resume(); refuse(res, 404, 'the sensitive-data pad is off in this installation (AGENTS_SENSITIVE_PAD)'); return done(404, { agent }); }
  const parts = [];
  let size = 0;
  req.on('data', (d) => { size += d.length; if (size <= PQ_BODY_MAX) parts.push(d); });
  req.on('end', async () => {
    let x;
    try { x = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { refuse(res, 400, 'not JSON'); return done(400, { agent }); }
    const title = typeof x?.title === 'string' ? x.title.trim() : '';
    if (size > PQ_BODY_MAX || !title || title.length > 200 || typeof x.sql !== 'string' || !x.sql.trim() || typeof x.connectionId !== 'string') {
      refuse(res, 400, 'a private query is { title (1 to 200 characters), connectionId, sql }'); return done(400, { agent });
    }
    const word = notReadOnly(x.sql);
    if (word) { refuse(res, 400, `BLOCKED: destructive SQL detected (${word}); a private query is read-only`); return done(400, { agent, blocked: word }); }
    const hub = (body) => postJson(pq.hub, { agent, ...body }, { 'x-sensitive-key': pq.key });
    const room = await hub({ op: 'room' });
    if (room.status === 404) { refuse(res, 404, 'the sensitive-data pad is off in this installation (AGENTS_SENSITIVE_PAD)'); return done(404, { agent }); }
    if (room.status === 409) { refuse(res, 409, 'no call: you are not in a call or meeting with the user now, and private rows go only to its pad; nothing was run'); return done(409, { agent }); }
    if (room.status !== 200) { refuse(res, 502, 'the Agora did not take the private query'); return done(502, { agent, hub: room.status }); }
    const keepAsked = x.keep !== undefined && x.keep !== null;
    if (keepAsked && (typeof x.keep !== 'object' || Array.isArray(x.keep) || !Object.entries(x.keep).every(([n, c]) => /^[A-Z][A-Z0-9_]{0,39}$/.test(n) && typeof c === 'string'))) {
      refuse(res, 400, 'keep is { NAME: "column" }: names of upper case letters, digits and _'); return done(400, { agent });
    }
    let sql = x.sql;
    const names = valuesIn(sql);
    if (names.length) {
      const v = await hub({ op: 'values', get: names });
      const have = v.json && v.json.values && typeof v.json.values === 'object' ? v.json.values : {};
      const missing = names.filter((n) => typeof have[n] !== 'string');
      if (v.status !== 200 || missing.length) {
        const known = v.json && Array.isArray(v.json.names) ? v.json.names.join(', ') : '';
        refuse(res, 400, `no private value ${missing.map((n) => `$${n}`).join(', ')} in this call or meeting (${known ? `there are: ${known}` : 'there are none yet'}); nothing was run`);
        return done(400, { agent });
      }
      sql = fillValues(sql, have);
    }
    const out = await postJson(new URL('/api/sql', pq.chat2db), { sql, connectionId: x.connectionId });
    const pad = { title, source: 'db-query', sql };
    if (out.status !== 200 || !out.json) {
      const detail = out.json && out.json.message ? String(out.json.message) : `Chat2DB answered ${out.status || 'nothing'}`;
      await hub({ op: 'write', pad: { ...pad, title: `${title} (failed)`, kind: 'text', text: detail.slice(0, 100000) } });
      refuse(res, 502, 'the query failed: its error is on the user\'s pad (it may quote data), ask the user what it says if you need to');
      return done(502, { agent, chat2db: out.status });
    }
    const data = Array.isArray(out.json.data) ? out.json.data : [];
    const columns = data.length && data[0] && typeof data[0] === 'object' ? Object.keys(data[0]) : [];
    const rows = data.map((r) => columns.map((c) => (r == null || r[c] === null || r[c] === undefined ? null : typeof r[c] === 'object' ? JSON.stringify(r[c]) : String(r[c]))));
    let keep;
    if (keepAsked) {
      keep = {};
      for (const [n, c] of Object.entries(x.keep)) {
        const at = columns.indexOf(c);
        if (at < 0) { refuse(res, 400, `keep: no column "${String(c).slice(0, 80)}" in the answer (its columns: ${columns.join(', ')}); nothing is kept`); return done(400, { agent }); }
        keep[n] = at;
      }
    }
    const wrote = await hub({ op: 'write', pad: { ...pad, kind: 'table', columns, rows, ...(keep ? { keep } : {}) } });
    if (wrote.status === 409) { refuse(res, 409, 'no call: the call or meeting ended before the rows came; nothing is kept'); return done(409, { agent }); }
    if (wrote.status !== 200) { refuse(res, 502, `the Agora did not keep the rows${wrote.json && wrote.json.error ? `: ${String(wrote.json.error).slice(0, 200)}` : ''}`); return done(502, { agent, hub: wrote.status }); }
    answer(200, { ok: true, rows: typeof out.json.totalRows === 'number' ? out.json.totalRows : rows.length, columns, pad: 'written: the user sees the rows on the sensitive-data pad; you do not' });
    done(200, { agent, rows: rows.length });
  });
}

// ---------------------------------------------------------------- the agents' messages to each other
//
// POST /_a2a/<op> { ... } -> the hub's answer: the skill agent2agent-communication (send a message to a colleague, ask how one is going).
// Only an agent's own Linux user may ask, as for the private query: the kernel names the uid of the connection and agent-users.conf says
// whose it is; the hub gets the body with `agent` and `op` set here (never what the agent says) and checks the rest
// (ui-startpage/src/services/a2a/a2a.ts). The key goes to the hub only. Off (404) until the hub has written a2a in both files.
const A2A_BODY_MAX = 64 * 1024;
function a2aAnswer(state, req, res, info, done, op) {
  const uid = info.uidOf(req.socket);
  const agent = uid !== undefined && uid >= AGENT_UIDS[0] && uid <= AGENT_UIDS[1] ? info.agentOf(uid) : undefined;
  if (!agent || agent === 'agent-none') { req.resume(); refuse(res, 403, 'only an agent may message a colleague'); return done(403, { refused: uid === undefined ? 'a container' : `uid ${uid}` }); }
  if (req.method !== 'POST') { req.resume(); refuse(res, 405, 'POST'); return done(405, { agent }); }
  if (!/^[a-z]{1,20}$/.test(op)) { req.resume(); refuse(res, 404, 'no such operation'); return done(404, { agent }); }
  const a = state.a2a;
  if (!a) { req.resume(); refuse(res, 404, 'messages between agents are not set up in this installation yet'); return done(404, { agent }); }
  const parts = [];
  let size = 0;
  req.on('data', (d) => { size += d.length; if (size <= A2A_BODY_MAX) parts.push(d); });
  req.on('end', async () => {
    let x;
    try { x = size ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}; } catch { refuse(res, 400, 'not JSON'); return done(400, { agent, op }); }
    if (size > A2A_BODY_MAX || !x || typeof x !== 'object' || Array.isArray(x)) { refuse(res, 400, `a JSON object of at most ${A2A_BODY_MAX / 1024} KB`); return done(400, { agent, op }); }
    const r = await postJson(a.hub, { ...x, agent, op }, { 'x-a2a-key': a.key });
    if (!r.status || !r.json) { refuse(res, 502, 'the Agora did not answer'); return done(502, { agent, op, hub: r.status }); }
    const body = JSON.stringify(r.json);
    res.writeHead(r.status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' });
    res.end(body);
    done(r.status, { agent, op });
  });
}

// ---------------------------------------------------------------- HTTP: /<service>/<path of the service's API>

function refuse(res, status, message) {
  const body = JSON.stringify({ error: { message } });
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-refused-by': 'key-proxy' });
  res.end(body);
}

const isLlm = (s) => s.name === 'llm' || s.name.startsWith('llm-');

/** The headers sent on to the service: whatever key or token came is dropped (authorization, x-api-key, the service's own key header), its key set. */
function upstreamHeaders(s, req) {
  const headers = {};
  const dropped = new Set(String(req.headers.connection || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean));
  for (const [k, v] of Object.entries(req.headers)) {
    if (HOP.has(k) || dropped.has(k) || k === 'expect' || k === 'authorization' || k === 'x-api-key' ||
      (s.auth.type === 'header' && k === s.auth.name.toLowerCase())) continue;
    headers[k] = v;
  }
  headers.host = s.url.host;
  if (s.auth.type === 'bearer') headers.authorization = `Bearer ${s.key}`;
  else if (s.auth.type === 'header') headers[s.auth.name.toLowerCase()] = s.key;
  // OpenCode Go asks every request for a session id
  if (isLlm(s) && /(^|\.)opencode\.ai$/i.test(s.url.hostname)) headers['x-opencode-session'] = crypto.randomUUID();
  return headers;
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
  if (bare === '/_route') { entry.service = '-'; entry.path = bare; return routeAnswer(state, req, res, info, done); }
  if (bare === '/_private-query') { entry.service = '-'; entry.path = bare; return privateQuery(state, req, res, info, done); }
  if (bare.startsWith('/_a2a/')) { entry.service = '-'; entry.path = bare; return a2aAnswer(state, req, res, info, done, bare.slice('/_a2a/'.length)); }
  if (req.url === '/-/health') {
    const body = JSON.stringify({ ok: true, services: state.services.size });
    res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) });
    return res.end(body);
  }
  if (req.method === 'GET' && bare === '/-/ca.pem') {
    // the CA's certificate is public; its key never leaves this container
    req.resume();
    if (!info.caPem) { refuse(res, 503, 'no CA: the TLS side did not start (the proxy\'s log says why)'); return done(503); }
    res.writeHead(200, { 'content-type': 'application/x-pem-file', 'content-length': Buffer.byteLength(info.caPem), 'cache-control': 'no-store' });
    return res.end(info.caPem);
  }
  const s = m && state.services.get(m[1]);
  if (!s) {
    refuse(res, m && m[1] === 'llm' ? 503 : 404, m && m[1] === 'llm' ? 'llm is not set up yet: connect an account in the Agora (AI Providers)' : 'no such service');
    req.resume();
    return done(res.statusCode);
  }
  const who = callerOf(state, req, info.uidOf(req.socket));
  if (!who.name) { entry.refused = who.refused; refuse(res, 401, 'not accepted'); req.resume(); return done(401); }
  entry.caller = who.name;
  if (!s.callers.has(who.name)) { refuse(res, 403, `${s.name} is not open to ${who.name}`); req.resume(); return done(403); }
  if (s.auth.type !== 'none' && !s.key) { refuse(res, 503, `${s.name} has no key yet: connect an account in the Agora (AI Providers)`); req.resume(); return done(503); }

  let path = m[2] || '/';
  // Letta Code's Anthropic-style client adds /v1/messages to a base URL that already ends in /v1: one is dropped
  if (isLlm(s) && s.base.endsWith('/v1') && path.startsWith('/v1/')) path = path.slice(3);
  const isCall = req.method === 'POST' && /\/(chat\/completions|messages)$/.test(path);
  const ctx = { s, req, res, entry, done, caller: who.name, path, query: m[3] || '', call: isCall ? info.meter.begin(s.name) : null, up: null, chat: false, target: 'cloud', gpu: null, model: null, t0, first: 0, net: info.upstream };
  res.on('close', () => closed(ctx, info));
  if (ctx.call) ctx.call.body(req);
  if (!(isLlm(s) && isCall)) return forward(ctx, s, upstreamHeaders(s, req));
  // a model call of the llm service: read whole, as its model and its route depend on what it says
  const parts = [];
  let size = 0;
  req.on('data', (d) => { size += d.length; if (size <= LLM_BODY_MAX) parts.push(d); });
  req.on('end', () => {
    if (size > LLM_BODY_MAX) { refuse(res, 413, 'the request is too large'); return; }
    llmCall(ctx, info, state, Buffer.concat(parts));
  });
}

/** One model call of the llm service: to another account (its mark), to the GPU (a chat completion of the main account while the route says so), or as it came. */
function llmCall(ctx, info, state, body) {
  let j = null;
  try { j = JSON.parse(body.toString('utf8')); } catch { /* not JSON: sent on as it is */ }
  if (!j || typeof j !== 'object' || Array.isArray(j)) j = null;
  let s = ctx.s, changed = false;
  const mark = j && typeof j.model === 'string' ? ACCOUNT_MARK.exec(j.model) : null;
  if (mark && s.name === 'llm') {
    const other = state.services.get(`llm-${mark[1]}`);
    if (!other || !other.callers.has(ctx.caller)) { refuse(ctx.res, 404, `no connected account '${mark[1]}': connect it in the Agora (AI Providers)`); return; }
    if (other.auth.type !== 'none' && !other.key) { refuse(ctx.res, 503, `${other.name} has no key yet: connect the account in the Agora (AI Providers)`); return; }
    s = other; j.model = mark[2]; changed = true;
    ctx.entry.to = s.name;
  }
  if (j && typeof j.model === 'string') ctx.model = j.model;
  const headers = upstreamHeaders(s, ctx.req);
  if (j && ctx.path.endsWith('/messages') && dropStaleThinking(headers, j)) changed = true;
  const out = changed ? Buffer.from(JSON.stringify(j), 'utf8') : body;
  ctx.chat = s.name === 'llm' && ctx.path.endsWith('/chat/completions');
  const g = ctx.chat && j ? info.router.gpuNow() : null;
  if (!g) {
    if (ctx.chat) info.router.onCloud(info.router.whyNot());
    return forward(ctx, s, headers, out);
  }
  toGpu(ctx, info, g, j, (why, rest) => {
    if (rest) info.router.rest();
    info.router.onCloud(why);
    ctx.entry.gpu = 'fallback';
    log({ gpu: 'fallback', why });
    forward(ctx, s, upstreamHeaders(s, ctx.req), out);
  });
}

/** Sends the request on to the service and its answer back, both streamed (a model's answer arrives token by token); `body`: one read whole.
 *  Where to: the service's upstream with the request's path, or `ctx.dest` (a native call: the provider's own address and path). */
function forward(ctx, s, headers, body) {
  const { req, res } = ctx;
  const d = ctx.dest || { protocol: s.url.protocol, hostname: s.url.hostname, port: s.url.port || undefined, path: s.base + ctx.path + ctx.query };
  const lib = d.protocol === 'https:' ? https : http;
  if (body) headers['content-length'] = String(body.length);
  ctx.target = 'cloud';
  const up = lib.request({
    protocol: d.protocol, hostname: d.hostname, port: d.port,
    method: req.method, path: d.path, headers, timeout: UPSTREAM_IDLE_MS,
    // a provider's name leads to this proxy itself in the shared namespace (compose: extra_hosts): its real address comes from DNS
    lookup: ctx.net.lookup, ...(d.protocol === 'https:' && ctx.net.ca ? { ca: ctx.net.ca } : {}),
  }, (ures) => {
    const out = {};
    for (const [k, v] of Object.entries(ures.headers)) if (!HOP.has(k)) out[k] = v;
    res.writeHead(ures.statusCode, ures.statusMessage, out);
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    if (ctx.call) ctx.call.answer(ures);
    ures.once('data', () => { ctx.first = Date.now(); });
    ures.pipe(res);
    ures.on('error', () => res.destroy());
  });
  ctx.up = up;
  up.on('timeout', () => up.destroy(new Error('ETIMEDOUT')));
  up.on('error', (e) => {
    if (!res.headersSent) refuse(res, 502, `cannot reach ${s.name} (${e.code || 'error'})`);
    else res.destroy();
    ctx.entry.error = e.code || 'error';
  });
  if (body) up.end(body);
  else req.pipe(up);
}

/** The chat request to the agents' GPU; `fallback(why, rest)` sends it to the account instead while nothing was answered yet. */
function toGpu(ctx, info, g, j, fallback) {
  const { req, res } = ctx;
  const sent = { ...j, model: g.model };
  // vLLM sends the token count of a streamed answer only when asked
  if (sent.stream && !(sent.stream_options && sent.stream_options.include_usage)) sent.stream_options = { ...(sent.stream_options || {}), include_usage: true };
  const out = Buffer.from(JSON.stringify(sent), 'utf8');
  const u = new URL(g.baseUrl);
  const t0 = Date.now();
  let started = false;
  const failed = (why, status) => info.router.timed({ t: Date.now(), target: 'gpu', model: g.model, machine: g.machine, card: g.card, ok: false, status, ttftMs: 0, ms: Date.now() - t0, genMs: 0, prompt: 0, completion: 0, why });
  const greq = https.request({
    hostname: u.hostname, port: u.port || 443, path: `${u.pathname.replace(/\/+$/, '')}/chat/completions`, method: 'POST', agent: false,
    headers: { 'content-type': 'application/json', 'content-length': out.length, authorization: `Bearer ${g.apiKey}`, accept: req.headers.accept || '*/*' },
    // the pin is the identity: only the certificate the hub made for this machine is trusted, whatever name or address it is reached at
    ca: g.ca, checkServerIdentity: () => undefined,
  }, (gr) => {
    if (gr.statusCode >= 400) { // refused (a request too long for the context it serves, a parameter vLLM does not know ...): the account answers this one
      const parts = [];
      gr.on('data', (c) => { if (parts.length < 64) parts.push(c); });
      gr.on('end', () => {
        if (res.destroyed) return;
        const why = Buffer.concat(parts).toString('utf8').replace(/\s+/g, ' ').trim().slice(0, 200);
        failed(why, gr.statusCode);
        fallback(`the GPU refused a request (${gr.statusCode}${why ? ': ' + why : ''})`, false);
      });
      return;
    }
    started = true;
    ctx.target = 'gpu'; ctx.gpu = g;
    const outH = {};
    for (const [k, v] of Object.entries(gr.headers)) if (!HOP.has(k)) outH[k] = v;
    res.writeHead(gr.statusCode, gr.statusMessage, outH);
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    if (ctx.call) ctx.call.answer(gr);
    gr.once('data', () => { ctx.first = Date.now(); });
    gr.on('end', () => info.router.gpuAnswered(Date.now()));
    gr.pipe(res);
    gr.on('error', () => res.destroy());
  });
  ctx.up = greq;
  greq.on('socket', (sock) => {
    // the connection must come within CONNECT_MS; then the answer may take minutes (a model thinks before its first token)
    sock.setTimeout(CONNECT_MS, () => greq.destroy(new Error(started ? 'ETIMEDOUT' : `no connection in ${CONNECT_MS / 1000} s`)));
    sock.once('secureConnect', () => sock.setTimeout(UPSTREAM_IDLE_MS));
  });
  greq.on('error', (e) => {
    if (started) { res.destroy(); return; } // cut in the middle of an answer: nothing can be sent again
    if (res.destroyed) return;
    failed(String(e.code || e.message));
    fallback(`the GPU could not be reached (${e.code || e.message})`, true);
  });
  greq.end(out);
}

/** The end of a request: the usage log, the GPU's timing of a chat request, the log line. */
function closed(ctx, info) {
  const { res } = ctx;
  const status = res.headersSent ? res.statusCode : 0;
  const u = ctx.call ? ctx.call.end(status, ctx.target, ctx.gpu ? ctx.gpu.model : null) : null;
  if (ctx.chat && status) {
    const end = Date.now(), g = ctx.gpu, model = g ? g.model : ctx.model || (u && u.model) || '?';
    info.router.lastCall({ target: ctx.target, model, at: end, ok: status < 400 });
    info.router.timed({
      t: end, target: ctx.target, model, machine: g ? g.machine : undefined, card: g ? g.card : undefined, ok: status < 400, status,
      ttftMs: (ctx.first || end) - ctx.t0, ms: end - ctx.t0, genMs: end - (ctx.first || end), prompt: u ? u.prompt : 0, completion: u ? u.completion : 0,
    });
  }
  if (ctx.target === 'gpu') ctx.entry.gpu = 'yes';
  if (!res.writableFinished) { if (ctx.up) ctx.up.destroy(); return ctx.done(status, { aborted: 'yes' }); }
  ctx.done(status);
}

// ---------------------------------------------------------------- services at their own addresses (TLS, 443)
//
// A service marked "native" is also reached at its upstream's own address, for a caller in the namespace that calls that address itself
// with a placeholder for the key. In the Agora: the hub writes one per connected account (llm-<account>), and Letta Code calls the
// account with its own provider (opencode-go, openrouter, openai, anthropic, gemini, zai): its own catalog of models and thinking
// levels, its own kinds of API (chat, Responses, Anthropic's messages, Gemini), pictures and caching, exactly as without the Agora;
// it holds only the placeholder key. The names lead to 127.0.0.1 in the namespace (compose: extra_hosts), where this proxy listens on
// 443. A connection there:
// - opened by a caller of the name's native service (callerOf: in the namespace, root): answered with a certificate of this
//   installation's own CA (made at the first start in KEY_PROXY_TLS_DIR; its key never leaves this container; only that caller trusts
//   it: in the Agora helpers/letta-code/start.sh puts /-/ca.pem in NODE_EXTRA_CA_CERTS). Each request goes on to the real address
//   unchanged (path, query, headers, body, both ways streamed) but for the key: the placeholder, wherever the caller put it
//   (Authorization, x-api-key, x-goog-api-key, ?key=), becomes the service's real key. The usage log notes the model calls; a chat
//   completion to the llm service's host goes to the agents' GPU while the route says so (the GPU section);
// - any other (an agent's own user, a name without a native service): passed through untouched to the real address, encrypted end to
//   end; the proxy reads only the name the client asked for (TLS SNI). An agent reaches the address as it would without the proxy,
//   with its own key if it has one, never with the service's.
// A native name leads to the proxy itself in this namespace (its /etc/hosts is the namespace's), so its real address comes from DNS.
// The placeholder has the shape of an API key: Letta Code reads a key's shape (an OpenAI key not starting with "sk-" is taken for a
// ChatGPT sign-in, which sends less: no max_output_tokens, no thinking level changed mid-conversation; an Anthropic key with
// "sk-ant-oat" for a sign-in token). The one without "sk-" (before) is still swapped: a Letta Code not started again since holds it.
const PLACEHOLDER = 'sk-key-proxy-adds-the-real-key';
const PLACEHOLDERS = /(?:sk-)?key-proxy-adds-the-real-key/g;
const TLS_PORT = 443;
const HELLO_MAX = 16 * 1024 + 5;  // a ClientHello comes in one TLS record
const HELLO_MS = 10000;
const LEAF_DAYS = 90;
const LEAF_RENEW_MS = 30 * 86400000;
const CA_NAME = 'Agora key-proxy, this installation';

const resolver = new dns.Resolver();
const isLoopback = (a) => /^(127\.|::1$|::ffff:127\.)/.test(a);
/** dns.lookup, except that a name /etc/hosts sends to the proxy itself is asked of DNS: the provider's real address. */
function upstreamLookup(hostname, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  const all = !!(options && options.all);
  const give = (list) => (all ? cb(null, list) : cb(null, list[0].address, list[0].family));
  const opts = { all: true };
  if (options && options.family) opts.family = options.family;
  dns.lookup(hostname, opts, (err, list) => {
    if (err) return cb(err);
    const real = list.filter((a) => !isLoopback(a.address));
    if (real.length || net.isIP(hostname) || hostname === 'localhost') return give(real.length ? real : list);
    resolver.resolve4(hostname, (e4, a4) => {
      if (!e4 && a4.length) return give(a4.map((address) => ({ address, family: 4 })));
      resolver.resolve6(hostname, (e6, a6) => (!e6 && a6.length ? give(a6.map((address) => ({ address, family: 6 })))
        : cb(Object.assign(new Error(`no address for ${hostname}`), { code: 'ENOTFOUND' }))));
    });
  });
}

const openssl = (args, cwd) => execFileSync('openssl', args, { cwd, stdio: ['ignore', 'ignore', 'pipe'] });
const serial = () => `0x${crypto.randomBytes(16).toString('hex')}`;

/** This installation's CA (EC P-256, 20 years): made at the first start, kept in dir; its key is the proxy user's only (600). */
function ensureCa(dir) {
  const keyPath = path.join(dir, 'ca.key'), certPath = path.join(dir, 'ca.pem');
  if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = fs.mkdtempSync(path.join(dir, '.new-'));
    try {
      fs.writeFileSync(path.join(tmp, 'ca.cnf'), `[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=${CA_NAME}\n` +
        '[ext]\nbasicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n');
      openssl(['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'ca.key'], tmp);
      fs.chmodSync(path.join(tmp, 'ca.key'), 0o600);
      openssl(['req', '-x509', '-new', '-config', 'ca.cnf', '-key', 'ca.key', '-sha256', '-days', '7300', '-set_serial', serial(), '-out', 'ca.pem'], tmp);
      fs.renameSync(path.join(tmp, 'ca.key'), keyPath);
      fs.renameSync(path.join(tmp, 'ca.pem'), certPath);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    log({ tls: 'made the CA of this installation', dir });
  }
  return { keyPath, certPath, cert: fs.readFileSync(certPath, 'utf8') };
}

/** A provider name's certificate, signed by the CA: made when first asked for, made again a month before it runs out. */
function leafMaker(ca) {
  const made = new Map();
  return (host) => {
    const c = made.get(host);
    if (c && c.until - Date.now() > LEAF_RENEW_MS) return c.ctx;
    if (!HOSTNAME.test(host)) throw new Error('not a name');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'key-proxy-leaf-'));
    try {
      fs.writeFileSync(path.join(tmp, 'leaf.cnf'), `[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=${host}\n`);
      fs.writeFileSync(path.join(tmp, 'leaf.ext'), 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\n' +
        `subjectAltName=DNS:${host}\nauthorityKeyIdentifier=keyid\nsubjectKeyIdentifier=hash\n`);
      openssl(['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'leaf.key'], tmp);
      openssl(['req', '-new', '-config', 'leaf.cnf', '-key', 'leaf.key', '-out', 'leaf.csr'], tmp);
      openssl(['x509', '-req', '-in', 'leaf.csr', '-CA', ca.certPath, '-CAkey', ca.keyPath, '-set_serial', serial(), '-days', String(LEAF_DAYS), '-sha256',
        '-extfile', 'leaf.ext', '-out', 'leaf.pem'], tmp);
      const ctx = tls.createSecureContext({ key: fs.readFileSync(path.join(tmp, 'leaf.key')), cert: fs.readFileSync(path.join(tmp, 'leaf.pem')) });
      made.set(host, { ctx, until: Date.now() + LEAF_DAYS * 86400000 });
      return ctx;
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  };
}

/** The server name a TLS ClientHello asks for (SNI, lower case); null: more bytes needed; undefined: none (or not TLS). */
function sniOf(buf) {
  if (buf.length < 5) return null;
  if (buf[0] !== 0x16) return undefined;  // not a handshake record
  const end = 5 + buf.readUInt16BE(3);
  if (buf.length < end) return end > HELLO_MAX ? undefined : null;
  if (buf[5] !== 0x01) return undefined;  // not a ClientHello
  let p = 9 + 2 + 32;  // record header, handshake header, version, random
  if (p >= end) return undefined;
  p += 1 + buf[p];  // session id
  if (p + 2 > end) return undefined;
  p += 2 + buf.readUInt16BE(p);  // cipher suites
  if (p >= end) return undefined;
  p += 1 + buf[p];  // compression methods
  if (p + 2 > end) return undefined;
  const extEnd = Math.min(end, p + 2 + buf.readUInt16BE(p));
  p += 2;
  while (p + 4 <= extEnd) {
    const type = buf.readUInt16BE(p), len = buf.readUInt16BE(p + 2);
    p += 4;
    if (type === 0) {  // server_name: a list of (type, length, name)
      for (let q = p + 2; q + 3 <= Math.min(p + len, extEnd);) {
        const kind = buf[q], n = buf.readUInt16BE(q + 1);
        q += 3;
        if (kind === 0 && q + n <= extEnd) return buf.toString('latin1', q, q + n).toLowerCase();
        q += n;
      }
      return undefined;
    }
    p += len;
  }
  return undefined;
}

/** A connection on 443: its ClientHello's name read, then answered here (a caller of the name's native service) or passed through. */
function onTlsConnection(sock, getState, info, tlsServer) {
  let buf = Buffer.alloc(0);
  sock.setTimeout(HELLO_MS, () => sock.destroy());
  sock.on('error', () => sock.destroy());
  const onData = (d) => {
    buf = Buffer.concat([buf, d]);
    const name = sniOf(buf);
    if (name === null && buf.length < HELLO_MAX) return;
    sock.removeListener('data', onData);
    sock.pause();
    sock.setTimeout(0);
    const state = getState();
    const uid = info.uidOf(sock);
    const caller = uid === undefined ? undefined : callerOf(state, null, uid).name;
    const s = name && caller ? state.natives.get(name) : undefined;
    if (s && s.callers.has(caller)) { sock.unshift(buf); tlsServer.emit('connection', sock); return; }
    passThrough(sock, buf, name || undefined, uid, caller, info);
  };
  sock.on('data', onData);
}

/** Any other connection: to the name's real address, the bytes untouched both ways (the ClientHello read so far first). */
function passThrough(sock, hello, name, uid, caller, info) {
  const by = uid === undefined ? 'another container' : caller || `uid ${uid}`;
  if (!name || !HOSTNAME.test(name)) { log({ tls: 'refused', why: 'no server name', by }); sock.destroy(); return; }
  const up = net.connect({ host: name, port: info.upstream.nativePort, lookup: info.upstream.lookup });
  const end = () => { sock.destroy(); up.destroy(); };
  up.setTimeout(CONNECT_MS, end);
  up.once('connect', () => { up.setTimeout(0); up.write(hello); sock.pipe(up); up.pipe(sock); sock.resume(); });
  up.on('error', end);
  up.on('close', end);
  sock.on('close', end);
  log({ tls: 'passed through', host: name, by });
}

/** A request to a native service's own address: the placeholder key swapped for the service's, everything else sent on as it came. */
function handleNative(getState, req, res, info) {
  const t0 = Date.now();
  const state = getState();
  const name = String(req.socket.servername || '').toLowerCase();
  const url = String(req.url || '/');
  const bare = url.split('?')[0];
  const entry = { https: req.method, host: name, path: bare };
  const done = (status, extra) => log({ ...entry, status, ms: Date.now() - t0, ...extra });
  const s = state.natives.get(name);
  if (!s) { req.resume(); refuse(res, 503, `${name} is no connected account any more: connect it in the Agora (AI Providers)`); return done(503); }
  const uid = info.uidOf(req.socket);
  const caller = uid === undefined ? undefined : callerOf(state, null, uid).name;
  entry.service = s.name; entry.caller = caller;
  if (!caller || !s.callers.has(caller)) { req.resume(); refuse(res, 403, `${s.name} is not open to this caller`); return done(403); }
  if (String(req.headers.host || '').toLowerCase().replace(/:443$/, '') !== name) { req.resume(); refuse(res, 421, 'the request names another host than its connection'); return done(421); }
  if (s.auth.type !== 'none' && !s.key) { req.resume(); refuse(res, 503, `${s.name} has no key yet: connect the account in the Agora (AI Providers)`); return done(503); }
  const swap = (v) => v.replace(PLACEHOLDERS, () => s.key || '');
  const dropped = new Set(String(req.headers.connection || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean));
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (HOP.has(k) || dropped.has(k) || k === 'expect') continue;  // these belong to this connection only
    headers[k] = typeof v === 'string' ? swap(v) : Array.isArray(v) ? v.map(swap) : v;
  }
  headers.host = name;
  const gemini = /\/models\/([^/:]+):(?:stream)?[gG]enerateContent$/.exec(bare);
  let pathModel = null;
  if (gemini) { try { pathModel = decodeURIComponent(gemini[1]); } catch { pathModel = gemini[1]; } }
  const isCall = req.method === 'POST' && (/\/(chat\/completions|messages|responses)$/.test(bare) || !!gemini);
  const main = state.services.get('llm');
  const ctx = {
    s, req, res, entry, done, caller, path: bare, query: '', up: null, target: 'cloud', gpu: null, model: null, t0, first: 0, net: info.upstream,
    call: isCall ? info.meter.begin(s.name, pathModel) : null,
    chat: req.method === 'POST' && /\/chat\/completions$/.test(bare) && !!main && main.url.hostname === name,
    dest: { protocol: 'https:', hostname: name, port: info.upstream.nativePort, path: swap(url) },
  };
  res.on('close', () => closed(ctx, info));
  if (ctx.call) ctx.call.body(req);
  const g = ctx.chat ? info.router.gpuNow() : null;
  if (!g) {
    if (ctx.chat) info.router.onCloud(info.router.whyNot());
    return forward(ctx, s, headers);
  }
  // to the agents' GPU: read whole (the GPU's model goes in it); the account answers when the GPU cannot
  const parts = [];
  let size = 0;
  req.on('data', (d) => { size += d.length; if (size <= LLM_BODY_MAX) parts.push(d); });
  req.on('end', () => {
    if (size > LLM_BODY_MAX) { refuse(res, 413, 'the request is too large'); return; }
    const body = Buffer.concat(parts);
    let j = null;
    try { j = JSON.parse(body.toString('utf8')); } catch { /* not JSON: to the account as it came */ }
    if (!j || typeof j !== 'object' || Array.isArray(j)) return forward(ctx, s, headers, body);
    if (typeof j.model === 'string') ctx.model = j.model;
    toGpu(ctx, info, g, j, (why, rest) => {
      if (rest) info.router.rest();
      info.router.onCloud(why);
      ctx.entry.gpu = 'fallback';
      log({ gpu: 'fallback', why });
      forward(ctx, s, headers, body);
    });
  });
}

/** The TLS side: the CA, a certificate per name, 443 on 127.0.0.1 (the namespace's). Throws when the CA cannot be made. */
function startTls(getState, info, dir, port, host) {
  const ca = ensureCa(dir);
  info.caPem = ca.cert;
  const leaf = leafMaker(ca);
  const server = https.createServer({
    minVersion: 'TLSv1.2',
    SNICallback: (name, cb) => {
      try { cb(null, leaf(String(name).toLowerCase())); } catch (e) { log({ tls: 'no certificate', host: name, error: e.message }); cb(e); }
    },
  }, (req, res) => handleNative(getState, req, res, info));
  server.on('tlsClientError', (e, sock) => { log({ tls: 'handshake failed', error: e.code || e.message }); sock.destroy(); });
  const raw = net.createServer((sock) => onTlsConnection(sock, getState, info, server));
  const ready = new Promise((ok, bad) => { raw.once('error', bad); raw.listen(port, host, () => ok()); });
  const close = () => new Promise((ok) => { raw.close(() => ok()); if (typeof server.closeAllConnections === 'function') server.closeAllConnections(); });
  return { raw, ready, close };
}

// ---------------------------------------------------------------- start, reload, the two commands

// uidOf (socket -> uid), port and tls { port, upstream: { nativePort, lookup, ca } } are for the tests; the server always asks the
// kernel (peerUid), listens where config.json says and on 443, and reaches a provider at its real address.
// paths.agents: agent-users.conf, whose uid is which agent (the private query). paths.tls: the CA's folder (absent: no TLS side).
function start(paths, { quiet, uidOf = (s) => peerUid(s), port, tls: tlsOpts = {} } = {}) {
  let state;
  try { state = load(paths.config, paths.keys); } catch (e) {
    log({ start: 'bad files', error: e.message, kept: 'nothing set up' });
    state = { hosts: defaultHosts(), port: 8080, services: new Map(), natives: new Map(), tokens: new Map(), usageCallers: new Set(), privateQuery: null, a2a: null, namespaceCaller: '' };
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
  const info = {
    uidOf, meter: createMeter(), router: createRouter(), agentOf: agentUsers(paths.agents || '/etc/agent-users.conf'), caPem: null,
    upstream: { nativePort: TLS_PORT, lookup: upstreamLookup, ca: undefined, ...(tlsOpts.upstream || {}) },
  };
  const servers = state.hosts.map((host) => {
    const h = http.createServer((req, res) => handleHttp(getState, req, res, info));
    h.on('clientError', (e, socket) => socket.destroy());
    return { h, host };
  });
  // the TLS side: without it the services on 8080 still work, the native services at their own addresses do not (the log says why)
  let side = null;
  if (paths.tls) {
    try { side = startTls(getState, info, paths.tls, tlsOpts.port ?? TLS_PORT, '127.0.0.1'); } catch (e) { log({ tls: 'off', error: e.message }); }
  }
  const tlsReady = side ? side.ready.then(() => true, (e) => { log({ tls: 'off', error: `cannot listen on ${tlsOpts.port ?? TLS_PORT} (${e.code || e.message})` }); return false; }) : Promise.resolve(false);
  const ready = Promise.all([...servers.map(({ h, host }) => new Promise((ok, bad) => { h.once('error', bad); h.listen(port ?? state.port, host, ok); })), tlsReady]).then(([, ...rest]) => {
    const tlsOn = rest[rest.length - 1];
    if (!quiet) log({ start: 'listening', on: state.hosts.join(','), port: servers[0].h.address().port, tls: tlsOn ? side.raw.address().port : 'off', services: [...state.services.keys()].join(',') || 'none yet' });
  });
  const close = () => Promise.all([...servers.map(({ h }) => new Promise((ok) => h.close(() => ok()))), side ? side.close() : null]);
  return { httpServer: servers[0].h, tlsServer: side ? side.raw : null, ready, reload: () => reload('signal'), close };
}

/**
 * The proxy's process, kept running in its container. The container the agents work in runs in this container's network namespace
 * (compose: network_mode: service:<the proxy>), and Docker keeps a namespace only while its container runs: were the container to end
 * with the proxy's process, the other one would be left in the old namespace, with its loopback only. So the process runs as a child
 * here, and when it ends (a crash) it is started again: after 1 s, then 2, 4 ... at most 30 s while it keeps ending within a minute.
 * The container, its namespace and whoever shares it stay as they are. SIGTERM and SIGINT end both (docker stop); SIGHUP is passed on
 * (read the files again). Returns { stop } (stop: no more restarts).
 */
function supervise({ spawn = require('node:child_process').spawn, script = __filename, on = (sig, fn) => process.on(sig, fn),
  exit = (code) => process.exit(code), wait = setTimeout, cancel = clearTimeout, now = Date.now } = {}) {
  let child = null, timer = null, stopping = false, delay = 1000;
  const run = () => {
    timer = null;
    const began = now();
    const c = spawn(process.execPath, [script, 'serve'], { stdio: 'inherit' });
    child = c;
    let ended = false;
    const end = (why) => {
      if (ended) return;
      ended = true;
      if (child === c) child = null;
      if (stopping) return exit(0);
      const d = now() - began >= 60000 ? 1000 : delay;
      delay = Math.min(d * 2, 30000);
      log({ restart: `the proxy's process ended (${why}); started again in ${d / 1000} s, the container and its network stay` });
      timer = wait(run, d);
    };
    c.on('exit', (code, signal) => end(signal || `exit ${code}`));
    c.on('error', (e) => end(e.code || e.message));
  };
  for (const sig of ['SIGTERM', 'SIGINT']) on(sig, () => {
    stopping = true;
    if (timer) { cancel(timer); timer = null; }
    if (child) child.kill(sig); else exit(0);
  });
  on('SIGHUP', () => { if (child) child.kill('SIGHUP'); });
  run();
  return { stop: () => { stopping = true; if (timer) cancel(timer); } };
}

function main(argv) {
  const paths = {
    config: process.env.KEY_PROXY_CONFIG || '/etc/key-proxy/config.json',
    keys: process.env.KEY_PROXY_KEYS || '/etc/key-proxy/keys.json',
    agents: process.env.KEY_PROXY_AGENT_USERS || '/etc/agent-users.conf',
    tls: process.env.KEY_PROXY_TLS_DIR || '/var/lib/key-proxy',
  };
  const [cmd] = argv;
  if (cmd === 'check') {
    let state;
    try { state = load(paths.config, paths.keys); } catch (e) { console.error(`key-proxy: ${e.message}`); process.exit(3); }
    for (const s of state.services.values()) {
      console.log(`${s.name} (${s.url.origin + s.base}, ${s.auth.type}${s.native ? `, native: also answered at ${s.url.hostname} itself (443, in the namespace)` : ''}${s.auth.type !== 'none' && !s.key ? ', NO KEY YET' : ''}): ${[...s.callers].join(', ')}`);
    }
    if (!state.services.size) console.log('no services yet');
    console.log(`namespace caller (root in the namespace): ${state.namespaceCaller || 'none (KEY_PROXY_NAMESPACE_CALLER not set)'}`);
    console.log(`container callers with a token: ${[...state.tokens.keys()].join(', ') || 'none'}`);
    console.log(`usage log open to: ${[...state.usageCallers].join(', ') || 'nobody'}`);
    console.log(`private query (the sensitive-data pad): ${state.privateQuery ? `on, through ${state.privateQuery.hub.origin}` : 'off'}`);
    console.log(`messages between agents (/_a2a): ${state.a2a ? `on, through ${state.a2a.hub.origin}` : 'off'}`);
    return;
  }
  if (!cmd) { supervise(); return; }
  if (cmd !== 'serve') { console.error('usage: node server.js [serve|check]'); process.exit(2); }
  const srv = start(paths);
  srv.ready.catch((e) => { console.error(`key-proxy cannot listen: ${e.code || e.message}`); process.exit(3); });
  process.on('SIGHUP', srv.reload);
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { srv.close(); setTimeout(() => process.exit(0), 2000).unref(); });
}

module.exports = { load, start, peerUid, callerOf, shapeOf, usageScanner, createRouter, dropStaleThinking, notReadOnly, sniOf, upstreamLookup, supervise, PLACEHOLDER };
if (require.main === module) main(process.argv.slice(2));
