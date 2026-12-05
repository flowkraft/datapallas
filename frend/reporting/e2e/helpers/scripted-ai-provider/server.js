#!/usr/bin/env node
// The scripted AI provider of the Agora e2e tests: an OpenAI-compatible server that answers from scripts, never from a model.
// The specs connect it on Team & AI Settings, AI Providers, as an account of kind Other (any key works), the way a user connects
// one; every agent turn then reaches it through Letta Code and the key-proxy. It runs in its own container on the `datapallas`
// network, which the Agora's containers share, with no host port (../scripted-ai-provider.ts starts and stops it).
// No npm packages: Node's own http and fs.
//
//   GET  /v1/models              the models (scripts.models, else twelve scripted-model-NN), within milliseconds
//   POST /v1/chat/completions    the next turn of the script that matches, streamed (SSE, the usage last) or as one reply
//   GET  /health                 ok
//   GET  /_scripted/log          what it was asked and what it answered, oldest first (the specs read it)
// The /v1 prefix is optional. PORT [8080]; SCRIPTS [/srv/scripts.json], read again whenever the file changes.
//
// scripts.json (missing: every call gets the default answer):
//   { "scripts": [ { "name": "...", "when": "words" | ["words", "more words"], "system": "words"?,
//                    "turns": [ <turn>, ... ] } ],
//     "default": <turn>?,             not given: { "text": "OK." }
//     "models": ["id", ...]?,
//     "rejectKeys": ["key", ...]? }   these keys get 401, as a provider refuses a wrong key
//   <turn> = { "text": "..." | ["line", "line"]?, "thinking": "..."?,
//              "tools": [ { "name": "Bash", "arguments": { ... } } | { "shell": "command", "description": "..."? } ]?,
//              "error": { "status": 500, "message": "..." }?, "pieces": n?, "delayMs": n?, "waitMs": n? }
// A script matches a request when a user message contains every `when` (case ignored; the user's words arrive wrapped in
// chat2db's prompt and Letta Code's reminders) and the system messages contain its `system`, if given. The newest user message
// that matches decides; the assistant messages after it say which turn comes next (none yet: the first). Several scripts in that
// message: the hub quotes the conversation so far around the user's new words (its feedback in front of them; a meeting's
// transcript after a /todolist or the request for the minutes), so a script that answered before is mostly that conversation:
// the script that answered this very message before (its next turn) goes first, then those that have not answered yet, and among
// those the one whose words end last (on a tie, the first in the book). No script matches, or its turns are used up, or a turn
// calls a tool the request does not offer: the default answer (compaction included).
// A { shell } call runs the command with the shell tool the request offers (Letta Code's toolset decides which: Bash for most
// models), its arguments as that tool takes them.
// A turn: its thinking, its text and its tool calls (finish_reason tool_calls; Letta Code runs them and asks again), or an error.
// Streamed in `pieces` chunks [the words], `delayMs` apart [10], after `waitMs` [0].
'use strict';
const http = require('node:http');
const fs = require('node:fs');

const DEFAULT_TURN = { text: 'OK.' };
const MODELS = Array.from({ length: 12 }, (_, i) => `scripted-model-${String(i + 1).padStart(2, '0')}`);

const asList = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const textOf = (content) => (typeof content === 'string' ? content
  : Array.isArray(content) ? content.map((p) => (typeof p === 'string' ? p : p && typeof p.text === 'string' ? p.text : '')).join('\n') : '');
const tokens = (chars) => Math.max(1, Math.ceil(chars / 4));

/** Checks a scripts book; throws with what is wrong. */
function checkBook(book) {
  if (!book || typeof book !== 'object' || Array.isArray(book)) throw new Error('scripts: an object { scripts, default?, models?, rejectKeys? }');
  const turn = (t, where) => {
    if (!t || typeof t !== 'object') throw new Error(`${where}: a turn is an object`);
    if (t.text === undefined && t.tools === undefined && t.error === undefined && t.thinking === undefined) throw new Error(`${where}: a turn has text, thinking, tools or error`);
    for (const c of asList(t.tools)) if (!c || (typeof c.name !== 'string' && typeof c.shell !== 'string')) throw new Error(`${where}: each tool call has a name or a shell command`);
  };
  for (const [i, s] of asList(book.scripts).entries()) {
    const where = `scripts[${i}]${s && s.name ? ` (${s.name})` : ''}`;
    if (!s || !asList(s.when).length || asList(s.when).some((w) => typeof w !== 'string' || !w)) throw new Error(`${where}: when is a word or a list of words`);
    if (!Array.isArray(s.turns) || !s.turns.length) throw new Error(`${where}: turns is a list`);
    s.turns.forEach((t, j) => turn(t, `${where}.turns[${j}]`));
  }
  if (book.default !== undefined) turn(book.default, 'default');
  return book;
}

/** The shell tools of Letta Code's toolsets, the first offered one runs a { shell } call. */
const SHELL_TOOLS = ['Bash', 'shell_command', 'ShellCommand', 'exec_command', 'shell', 'Shell'];

/** A tool call as the request's tools take it: a { shell, description? } call becomes the offered shell tool's call. */
function callFor(c, offered) {
  if (typeof c.shell !== 'string') return c;
  const name = SHELL_TOOLS.find((t) => offered.has(t)) || 'Bash', command = c.shell;
  if (name === 'exec_command') return { name, arguments: { cmd: command } };
  if (name === 'shell' || name === 'Shell') return { name, arguments: { command: ['bash', '-lc', command] } };
  if (name === 'Bash') return { name, arguments: { command, description: c.description || 'Run a command' } };
  return { name, arguments: { command } };
}

const nameOf = (s) => s.name || asList(s.when).join(' + ');

/** What a server answered before: which script answered each user message (its words), and the scripts that answered. */
const newPast = () => ({ by: new Map(), done: new Set() });

/**
 * Of several scripts that fit one user message (`said`, lower case): the one that answered it before (its next turn), else those
 * that have not answered yet (the others' words are mostly the conversation the hub quotes), and of those the one whose words end
 * last (on a tie, the first in the book).
 */
function choose(fits, said, past) {
  const again = past.by.get(said);
  const same = again !== undefined && fits.find((s) => nameOf(s) === again);
  if (same) return same;
  const fresh = fits.filter((s) => !past.done.has(nameOf(s)));
  const end = (s) => Math.max(...asList(s.when).map((w) => said.lastIndexOf(w.toLowerCase()) + w.length));
  return (fresh.length ? fresh : fits).reduce((a, b) => (end(b) > end(a) ? b : a));
}

/** Which turn answers a request: { script, turn, index, said } or { turn: default, why }; `past`: what the server answered before. */
function pick(book, body, past = newPast()) {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const system = messages.filter((m) => m && (m.role === 'system' || m.role === 'developer')).map((m) => textOf(m.content)).join('\n').toLowerCase();
  const offered = new Set(asList(body.tools).map((t) => t && t.function && t.function.name).filter(Boolean));
  const fallback = (why) => ({ turn: book.default || DEFAULT_TURN, why });
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || m.role !== 'user') continue;
    const said = textOf(m.content).toLowerCase();
    const fits = asList(book.scripts).filter((s) => asList(s.when).every((w) => said.includes(w.toLowerCase()))
      && (!s.system || system.includes(String(s.system).toLowerCase())));
    if (!fits.length) continue;
    const script = choose(fits, said, past);
    const index = messages.slice(i + 1).filter((x) => x && x.role === 'assistant').length;
    if (index >= script.turns.length) return fallback(`${script.name || script.when}: its ${script.turns.length} turn(s) are used up`);
    const turn = script.turns[index].tools === undefined ? script.turns[index]
      : { ...script.turns[index], tools: asList(script.turns[index].tools).map((c) => callFor(c, offered)) };
    const missing = asList(turn.tools).map((c) => c.name).filter((n) => !offered.has(n));
    if (missing.length) return fallback(`${script.name || script.when}: turn ${index + 1} calls ${missing.join(', ')}, not offered`);
    return { script, turn, index, said };
  }
  return fallback('no script matches');
}

/** Splits a text in n pieces (n missing: one per word, the spaces kept). */
function piecesOf(text, n) {
  if (!text) return [];
  if (!n) return text.match(/\S+\s*|\s+/g) || [text];
  const size = Math.ceil(text.length / Math.max(1, n));
  const out = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

/** The turn as OpenAI's parts: text, thinking, tool calls (with ids), finish_reason, and the usage of the exchange. */
function answerOf(turn, body, seq) {
  const text = asList(turn.text).join('\n');
  const thinking = turn.thinking ? String(turn.thinking) : '';
  const calls = asList(turn.tools).map((c, i) => ({
    index: i, id: `call_scripted_${seq}_${i}`, type: 'function',
    function: { name: c.name, arguments: typeof c.arguments === 'string' ? c.arguments : JSON.stringify(c.arguments || {}) },
  }));
  const promptChars = JSON.stringify(body.messages || []).length + JSON.stringify(body.tools || []).length;
  const outChars = text.length + thinking.length + calls.reduce((n, c) => n + c.function.name.length + c.function.arguments.length, 0);
  const usage = { prompt_tokens: tokens(promptChars), completion_tokens: tokens(outChars) };
  usage.total_tokens = usage.prompt_tokens + usage.completion_tokens;
  return { text, thinking, calls, finish: calls.length ? 'tool_calls' : 'stop', usage };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The server; `book()` gives the current scripts (or throws). Returns the http server and its log. */
function create({ book }) {
  const log = [];
  const past = newPast();
  let seq = 0;
  const server = http.createServer((req, res) => {
    const json = (status, obj) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const path = (req.url || '/').split('?')[0].replace(/^\/v1(?=\/)/, '');
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', async () => {
      if (req.method === 'GET' && path === '/health') return json(200, { ok: true });
      if (req.method === 'GET' && path === '/_scripted/log') return json(200, log);
      let b;
      try { b = book(); } catch (e) { return json(500, { error: { message: `scripted provider: ${e.message}`, type: 'scripts_invalid' } }); }
      const key = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (asList(b.rejectKeys).includes(key)) return json(401, { error: { message: 'Incorrect API key provided.', type: 'invalid_request_error', code: 'invalid_api_key' } });
      if (req.method === 'GET' && path === '/models') {
        const ids = asList(b.models).length ? asList(b.models) : MODELS;
        return json(200, { object: 'list', data: ids.map((id) => ({ id, object: 'model', created: 1764806400, owned_by: 'scripted' })) });
      }
      if (req.method !== 'POST' || path !== '/chat/completions') return json(404, { error: { message: `no ${req.method} ${path} here`, type: 'not_found' } });
      let body;
      try { body = JSON.parse(raw || '{}'); } catch { return json(400, { error: { message: 'the body is not JSON', type: 'invalid_request_error' } }); }
      const n = ++seq;
      const chosen = pick(b, body, past);
      const turn = chosen.turn;
      if (chosen.script) { past.by.set(chosen.said, nameOf(chosen.script)); past.done.add(nameOf(chosen.script)); }
      const users = (body.messages || []).filter((m) => m && m.role === 'user');
      const entry = {
        n, at: new Date().toISOString(), model: body.model, stream: body.stream === true,
        user: textOf(users.length ? users[users.length - 1].content : '').slice(-300),
        script: chosen.script ? chosen.script.name || asList(chosen.script.when).join(' + ') : null,
        turn: chosen.script ? chosen.index + 1 : null, why: chosen.why || null,
        tools: asList(turn.tools).map((c) => c.name), error: turn.error ? turn.error.status || 500 : null,
        offered: asList(body.tools).map((t) => t && t.function && t.function.name).filter(Boolean),
      };
      log.push(entry);
      console.log(JSON.stringify(entry));
      if (turn.waitMs) await sleep(turn.waitMs);
      if (turn.error) return json(turn.error.status || 500, { error: { message: turn.error.message || 'scripted error', type: 'server_error' } });
      const a = answerOf(turn, body, n);
      const id = `chatcmpl-scripted-${n}`, created = Math.floor(Date.now() / 1000), model = body.model || MODELS[0];
      if (body.stream !== true) {
        const message = { role: 'assistant', content: a.text || null };
        if (a.thinking) message.reasoning_content = a.thinking;
        if (a.calls.length) message.tool_calls = a.calls.map(({ index, ...c }) => c);
        return json(200, { id, object: 'chat.completion', created, model, choices: [{ index: 0, message, finish_reason: a.finish }], usage: a.usage });
      }
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      let closed = false;
      res.on('close', () => { closed = true; });
      const send = (delta, finish = null) => {
        if (closed) return;
        res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
      };
      const delay = turn.delayMs ?? 10;
      send({ role: 'assistant', content: '' });
      for (const p of piecesOf(a.thinking, turn.pieces)) { send({ reasoning_content: p }); await sleep(delay); }
      for (const p of piecesOf(a.text, turn.pieces)) { send({ content: p }); await sleep(delay); }
      for (const c of a.calls) {
        send({ tool_calls: [{ index: c.index, id: c.id, type: 'function', function: { name: c.function.name, arguments: '' } }] });
        for (const p of piecesOf(c.function.arguments, 3)) { send({ tool_calls: [{ index: c.index, function: { arguments: p } }] }); await sleep(delay); }
      }
      send({}, a.finish);
      if (!closed) res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created, model, choices: [], usage: a.usage })}\n\n`);
      if (!closed) res.end('data: [DONE]\n\n');
    });
  });
  return { server, log };
}

/** The scripts from a file, read again when it changes; a missing file is an empty book. */
function fileBook(file) {
  let stamp = null, cached = { scripts: [] };
  return () => {
    let st;
    try { st = fs.statSync(file); } catch { stamp = null; cached = { scripts: [] }; return cached; }
    const now = `${st.mtimeMs}:${st.size}`;
    if (now !== stamp) { cached = checkBook(JSON.parse(fs.readFileSync(file, 'utf8'))); stamp = now; }
    return cached;
  };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  const { server } = create({ book: fileBook(process.env.SCRIPTS || '/srv/scripts.json') });
  server.listen(port, '0.0.0.0', () => console.log(`scripted AI provider on :${port}`));
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
}

module.exports = { create, fileBook, checkBook, pick, piecesOf, MODELS };
