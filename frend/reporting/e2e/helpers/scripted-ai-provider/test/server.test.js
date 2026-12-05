// node --test test/*.test.js (no packages: the provider on a free port of 127.0.0.1, asked as Letta Code and the hub ask it)
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { create, fileBook, checkBook, piecesOf, MODELS } = require('../server.js');

const BOOK = checkBook({
  scripts: [
    { name: 'er-diagram', when: ['ER diagram'], turns: [
      { tools: [{ name: 'Bash', arguments: { command: 'ls /data' } }] },
      { text: ['Here is the diagram:', '```plantuml', '@startuml', 'entity Orders', '@enduml', '```'], pieces: 2, delayMs: 0 },
    ] },
    { name: 'lesson', when: 'which lesson', system: 'Mnemosyne', turns: [{ thinking: 'The query groups by week.', text: 'Lesson 7, GROUP BY.', delayMs: 0 }] },
    { name: 'broken', when: 'break please', turns: [{ error: { status: 503, message: 'overloaded' } }] },
    { name: 'no-tool', when: 'use a missing tool', turns: [{ tools: [{ name: 'Teleport', arguments: {} }] }] },
  ],
  default: { text: 'Default answer.', delayMs: 0 },
  rejectKeys: ['wrong-key'],
});

// Letta Code's built-in tools as its openai-completions client offers them (params.tools: type function, name, parameters)
const TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep'].map((name) => ({ type: 'function', function: { name, description: `${name} tool`, parameters: { type: 'object', properties: {} } } }));
// the user's words as they reach the provider: chat2db's prompt (the database context around the question) inside Letta Code's
// user message, with a reminder part in front (content as a list of parts)
const wrapped = (words) => [
  { type: 'text', text: '<system-reminder>\nThe current date is 2026-12-04.\n</system-reminder>' },
  { type: 'text', text: `<CHAT2DB_CONTEXT>\nDatabase: Northwind (SQLite)\nTables: Orders, Customers\n</CHAT2DB_CONTEXT>\n\nUser question: ${words}` },
];
const lettaRequest = (messages, extra = {}) => ({
  model: 'scripted-model-01', stream: true, stream_options: { include_usage: true }, max_completion_tokens: 8192, tools: TOOLS,
  messages: [{ role: 'system', content: 'You are Athena, the data analyst of the AI crew.' }, ...messages], ...extra,
});

async function withServer(book, fn) {
  const { server, log } = create({ book: typeof book === 'function' ? book : () => book });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base, log); } finally { await new Promise((r) => server.close(r)); }
}

const post = (base, body, key = 'placeholder') => fetch(`${base}/v1/chat/completions`, {
  method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body),
});

// the SSE stream read the way Letta Code reads it: content, reasoning, tool calls by index, finish_reason, the usage
async function readStream(r) {
  assert.strictEqual(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/event-stream/);
  const raw = await r.text();
  const events = raw.split('\n\n').filter(Boolean).map((e) => e.replace(/^data: /, ''));
  assert.strictEqual(events.at(-1), '[DONE]');
  const chunks = events.slice(0, -1).map((e) => JSON.parse(e));
  const out = { text: '', thinking: '', calls: [], finish: null, usage: null, chunks };
  for (const c of chunks) {
    assert.strictEqual(c.object, 'chat.completion.chunk');
    if (c.usage) out.usage = c.usage;
    const ch = c.choices[0];
    if (!ch) continue;
    if (ch.finish_reason) out.finish = ch.finish_reason;
    if (ch.delta.content) out.text += ch.delta.content;
    if (ch.delta.reasoning_content) out.thinking += ch.delta.reasoning_content;
    for (const t of ch.delta.tool_calls || []) {
      const call = (out.calls[t.index] ||= { id: '', name: '', arguments: '' });
      if (t.id) call.id = t.id;
      if (t.function?.name) call.name = t.function.name;
      if (t.function?.arguments) call.arguments += t.function.arguments;
    }
  }
  return out;
}

test('models: the default twelve with and without /v1, the scripts\' own list, a refused key', async () => {
  await withServer(BOOK, async (base) => {
    for (const p of ['/v1/models', '/models']) {
      const r = await fetch(base + p, { headers: { authorization: 'Bearer anything' } });
      assert.strictEqual(r.status, 200);
      const j = await r.json();
      assert.deepStrictEqual(j.data.map((m) => m.id), MODELS);
      assert.strictEqual(MODELS.length, 12);
    }
    const refused = await fetch(`${base}/v1/models`, { headers: { authorization: 'Bearer wrong-key' } });
    assert.strictEqual(refused.status, 401);
  });
  await withServer({ scripts: [], models: ['alpha', 'beta'] }, async (base) => {
    const j = await (await fetch(`${base}/v1/models`)).json();
    assert.deepStrictEqual(j.data.map((m) => m.id), ['alpha', 'beta']);
  });
});

test('a tool call, then the text after its result: two turns of one script, as Letta Code asks them', async () => {
  await withServer(BOOK, async (base, log) => {
    const ask = { role: 'user', content: wrapped('Draw the ER diagram of the database') };
    const first = await readStream(await post(base, lettaRequest([ask])));
    assert.strictEqual(first.finish, 'tool_calls');
    assert.strictEqual(first.calls.length, 1);
    assert.strictEqual(first.calls[0].name, 'Bash');
    assert.match(first.calls[0].id, /^call_scripted_/);
    assert.deepStrictEqual(JSON.parse(first.calls[0].arguments), { command: 'ls /data' });
    assert.ok(first.usage.prompt_tokens > 0 && first.usage.completion_tokens > 0);
    assert.strictEqual(first.usage.total_tokens, first.usage.prompt_tokens + first.usage.completion_tokens);
    assert.deepStrictEqual(first.chunks.at(-1).choices, [], 'the usage comes in its own last chunk');

    const second = await readStream(await post(base, lettaRequest([ask,
      { role: 'assistant', content: null, tool_calls: [{ id: first.calls[0].id, type: 'function', function: { name: 'Bash', arguments: first.calls[0].arguments } }] },
      { role: 'tool', tool_call_id: first.calls[0].id, content: 'orders.csv' },
      // Letta Code may add a reminder as its own user message: it matches no script, so the question above still decides
      { role: 'user', content: '<system-reminder>Keep going.</system-reminder>' },
    ])));
    assert.strictEqual(second.finish, 'stop');
    assert.strictEqual(second.text, 'Here is the diagram:\n```plantuml\n@startuml\nentity Orders\n@enduml\n```');
    assert.strictEqual(second.chunks.filter((c) => c.choices[0]?.delta.content).length, 2, 'pieces: 2');

    // its turns used up: the default answer
    const third = await readStream(await post(base, lettaRequest([ask, { role: 'assistant', content: 'x' }, { role: 'assistant', content: 'y' }])));
    assert.strictEqual(third.text, 'Default answer.');
    assert.deepStrictEqual(log.map((e) => [e.script, e.turn]), [['er-diagram', 1], ['er-diagram', 2], [null, null]]);
    assert.match(log[2].why, /used up/);
    assert.deepStrictEqual(log[0].tools, ['Bash'], 'the tools its turn called');
    assert.deepStrictEqual(log[0].offered, ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep'], 'the tools the request offered');
  });
});

test('the system words choose the agent; thinking streams as reasoning_content', async () => {
  await withServer(BOOK, async (base) => {
    const athena = await readStream(await post(base, lettaRequest([{ role: 'user', content: 'Which lesson is this from?' }])));
    assert.strictEqual(athena.text, 'Default answer.', 'the lesson script is Mnemosyne\'s');
    const mnemo = await readStream(await post(base, { ...lettaRequest([{ role: 'user', content: 'Which lesson is this from?' }]),
      messages: [{ role: 'system', content: 'You are Mnemosyne, the SQL tutor.' }, { role: 'user', content: 'Which LESSON is this from?' }] }));
    assert.strictEqual(mnemo.thinking, 'The query groups by week.');
    assert.strictEqual(mnemo.text, 'Lesson 7, GROUP BY.');
  });
});

test('no match, a tool not offered, a compaction call without tools: the default answer', async () => {
  await withServer(BOOK, async (base, log) => {
    const none = await readStream(await post(base, lettaRequest([{ role: 'user', content: 'Hello there' }])));
    assert.strictEqual(none.text, 'Default answer.');
    const missing = await readStream(await post(base, lettaRequest([{ role: 'user', content: 'Please use a missing tool' }])));
    assert.strictEqual(missing.text, 'Default answer.');
    assert.match(log[1].why, /Teleport, not offered/);
    const compaction = await readStream(await post(base, { model: 'm', stream: true, messages: [{ role: 'user', content: 'Summarize: user asked for the ER diagram ...' }] }));
    assert.strictEqual(compaction.text, 'Default answer.', 'the tool turn is not offered without tools');
  });
  await withServer({ scripts: [] }, async (base) => {
    const plain = await readStream(await post(base, lettaRequest([{ role: 'user', content: 'Hi' }])));
    assert.strictEqual(plain.text, 'OK.');
  });
});

test('several scripts in one message, none answered yet: the one whose words end last (the hub\'s feedback in front quotes earlier words)', async () => {
  const book = checkBook({ scripts: [
    { name: 'best', when: 'five best customers', turns: [{ text: 'The five best.', delayMs: 0 }] },
    { name: 'discount', when: 'average discount', turns: [{ text: 'The discounts.', delayMs: 0 }] },
  ] });
  const feedback = '[Feedback since your last turn, on earlier messages named by their opening words.]\n'
    + '- Edited: the user corrected their earlier message «Who are our five best customers»; it now reads «Who are our five best customers, all time?».\n\n';
  await withServer(book, async (base, log) => {
    const after = await readStream(await post(base, lettaRequest([{ role: 'user', content: wrapped(`${feedback}What is the average discount per shipper?`) }])));
    assert.strictEqual(after.text, 'The discounts.');
    const plain = await readStream(await post(base, lettaRequest([{ role: 'user', content: wrapped('Who are our five best customers?') }])));
    assert.strictEqual(plain.text, 'The five best.');
    assert.deepStrictEqual(log.map((e) => e.script), ['discount', 'best']);
  });
});

test('several scripts in one message: one that has not answered yet goes first (a meeting quotes its conversation after the user\'s words)', async () => {
  const book = checkBook({ scripts: [
    { name: 'adds', when: 'anything to add', turns: [{ text: 'Nothing from me.', delayMs: 0 }] },
    { name: 'todos', when: 'make todos for what we decided', turns: [{ text: 'Two todos.', delayMs: 0 }] },
    { name: 'minutes', when: 'writes the minutes', turns: [{ text: '** Summary', delayMs: 0 }] },
  ] });
  const said = 'the user (the human) said [typed]: Everyone, anything to add?';
  await withServer(book, async (base, log) => {
    assert.strictEqual((await readStream(await post(base, lettaRequest([{ role: 'user', content: said }])))).text, 'Nothing from me.');
    // the hub's /todolist note: the user's words first, then the meeting so far (which holds the words of 'adds')
    const todolist = 'The user typed in the meeting: /todolist --wait-for-go make todos for what we decided\n\n'
      + '(From the meeting, not from the user: this is about the todo list you keep.)\n\nThe conversation so far:\n\n'
      + 'the user: Everyone, anything to add?\nAthena: Nothing from me.';
    assert.strictEqual((await readStream(await post(base, lettaRequest([{ role: 'user', content: todolist }])))).text, 'Two todos.');
    const minutes = `Athena writes the minutes of the meeting.\n\nThe meeting:\n${todolist}\nAthena: Two todos.`;
    assert.strictEqual((await readStream(await post(base, lettaRequest([{ role: 'user', content: minutes }])))).text, '** Summary');
    // asked again, with nothing new: the script that fits answers again
    assert.strictEqual((await readStream(await post(base, lettaRequest([{ role: 'user', content: said }])))).text, 'Nothing from me.');
    assert.deepStrictEqual(log.map((e) => e.script), ['adds', 'todos', 'minutes', 'adds']);
  });
});

test('a script that answered a message keeps its next turn there, though another that fits has not answered yet', async () => {
  const book = checkBook({ scripts: [
    { name: 'plan', when: 'implement the plan', turns: [{ tools: [{ name: 'Bash', arguments: { command: 'tick' } }] }, { text: 'All ticked.', delayMs: 0 }] },
    { name: 'todos', when: 'open todos', turns: [{ text: 'The open todos.', delayMs: 0 }] },
  ] });
  const ask = { role: 'user', content: 'Work through its open todos: implement the plan' };
  await withServer(book, async (base, log) => {
    const first = await readStream(await post(base, lettaRequest([ask])));
    assert.strictEqual(first.calls[0].name, 'Bash');
    const second = await readStream(await post(base, lettaRequest([ask,
      { role: 'assistant', content: null, tool_calls: [{ id: first.calls[0].id, type: 'function', function: { name: 'Bash', arguments: first.calls[0].arguments } }] },
      { role: 'tool', tool_call_id: first.calls[0].id, content: 'ticked' },
    ])));
    assert.strictEqual(second.text, 'All ticked.');
    assert.deepStrictEqual(log.map((e) => [e.script, e.turn]), [['plan', 1], ['plan', 2]]);
  });
});

test('a { shell } call runs with the shell tool offered: Bash (its description), exec_command (cmd), shell (a list)', async () => {
  const book = checkBook({ scripts: [{ name: 'tick', when: 'tick it', turns: [{ tools: [{ shell: 'sed -i s/a/b/ plan.md', description: 'Tick the TODO' }] }] }] });
  const offering = (names) => names.map((name) => ({ type: 'function', function: { name, parameters: { type: 'object', properties: {} } } }));
  await withServer(book, async (base, log) => {
    const ask = [{ role: 'user', content: 'Please tick it' }];
    const bash = await readStream(await post(base, lettaRequest(ask)));
    assert.strictEqual(bash.calls[0].name, 'Bash');
    assert.deepStrictEqual(JSON.parse(bash.calls[0].arguments), { command: 'sed -i s/a/b/ plan.md', description: 'Tick the TODO' });
    const exec = await readStream(await post(base, lettaRequest(ask, { tools: offering(['exec_command', 'apply_patch']) })));
    assert.deepStrictEqual([exec.calls[0].name, JSON.parse(exec.calls[0].arguments)], ['exec_command', { cmd: 'sed -i s/a/b/ plan.md' }]);
    const shell = await readStream(await post(base, lettaRequest(ask, { tools: offering(['shell']) })));
    assert.deepStrictEqual(JSON.parse(shell.calls[0].arguments), { command: ['bash', '-lc', 'sed -i s/a/b/ plan.md'] });
    const none = await readStream(await post(base, lettaRequest(ask, { tools: offering(['Read']) })));
    assert.strictEqual(none.text, 'OK.', 'no shell tool offered: the default answer');
    assert.deepStrictEqual(log.map((e) => e.tools), [['Bash'], ['exec_command'], ['shell'], []]);
  });
});

test('without stream: one chat.completion with the message, its tool calls and the usage', async () => {
  await withServer(BOOK, async (base) => {
    const r = await post(base, lettaRequest([{ role: 'user', content: wrapped('the ER diagram') }], { stream: false }));
    const j = await r.json();
    assert.strictEqual(j.object, 'chat.completion');
    assert.strictEqual(j.choices[0].finish_reason, 'tool_calls');
    assert.strictEqual(j.choices[0].message.tool_calls[0].function.name, 'Bash');
    assert.strictEqual(j.choices[0].message.tool_calls[0].index, undefined);
    assert.ok(j.usage.total_tokens > 0);
  });
});

test('an error turn answers its status; a bad scripts file answers 500 saying why; the file is read again when it changes', async () => {
  await withServer(BOOK, async (base) => {
    const r = await post(base, lettaRequest([{ role: 'user', content: 'break please' }]));
    assert.strictEqual(r.status, 503);
    assert.strictEqual((await r.json()).error.message, 'overloaded');
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scripted-'));
  const file = path.join(dir, 'scripts.json');
  try {
    await withServer(fileBook(file), async (base) => {
      assert.strictEqual((await readStream(await post(base, lettaRequest([{ role: 'user', content: 'hi' }])))).text, 'OK.', 'no file: the default');
      fs.writeFileSync(file, JSON.stringify({ scripts: [{ when: 'hi', turns: [{ text: 'Hi from the file.' }] }] }));
      assert.strictEqual((await readStream(await post(base, lettaRequest([{ role: 'user', content: 'hi' }])))).text, 'Hi from the file.');
      fs.writeFileSync(file, JSON.stringify({ scripts: [{ when: 'hi', turns: [] }] }));
      const bad = await post(base, lettaRequest([{ role: 'user', content: 'hi' }]));
      assert.strictEqual(bad.status, 500);
      assert.match((await bad.json()).error.message, /turns is a list/);
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the log endpoint lists what was asked; a client that leaves mid-stream does not stop the server', async () => {
  await withServer({ scripts: [{ name: 'slow', when: 'slow', turns: [{ text: 'one two three four five', delayMs: 50 }] }] }, async (base) => {
    const ac = new AbortController();
    const r = await fetch(`${base}/v1/chat/completions`, { method: 'POST', body: JSON.stringify(lettaRequest([{ role: 'user', content: 'slow' }])), signal: ac.signal });
    const reader = r.body.getReader();
    await reader.read();
    ac.abort();
    await new Promise((res) => setTimeout(res, 300));
    const log = await (await fetch(`${base}/_scripted/log`)).json();
    assert.strictEqual(log.length, 1);
    assert.strictEqual(log[0].script, 'slow');
    assert.strictEqual(log[0].user, 'slow');
    assert.strictEqual((await fetch(`${base}/health`)).status, 200);
  });
});

test('pieces: one per word, or n of them', () => {
  assert.deepStrictEqual(piecesOf('a bc  d', undefined), ['a ', 'bc  ', 'd']);
  assert.deepStrictEqual(piecesOf('abcdef', 3), ['ab', 'cd', 'ef']);
  assert.deepStrictEqual(piecesOf('', 3), []);
});

test('checkBook names what is wrong', () => {
  assert.throws(() => checkBook([]), /an object/);
  assert.throws(() => checkBook({ scripts: [{ name: 'x', turns: [{ text: 'a' }] }] }), /x\): when/);
  assert.throws(() => checkBook({ scripts: [{ when: 'a', turns: [{ tools: [{}] }] }] }), /each tool call has a name/);
  assert.throws(() => checkBook({ scripts: [], default: {} }), /default: a turn has/);
});
