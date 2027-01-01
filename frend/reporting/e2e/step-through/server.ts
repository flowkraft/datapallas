// Go through e2e tests by hand, in the browser, on a development DataPallas: one, or several of a spec file.
//
//   npm run custom:step-through            and open http://localhost:8445/?test=D1
//   e2e/step-through/start-on-dp-dev.sh    the same for dp-dev: https://dp-dev-tests.bkstg.flowkraft.com/?test=D1
//
// `?test=` is any part of a test's title, `&file=` narrows it to a spec file; the guide page of a sample dashboard
// (`?test=dd-payroll`, `?test=dd-inventory-low-code`) is the test that builds that dashboard. The page shows the test's own browser,
// live, under a small toolbar: run it to its end (slowly too, to follow it like a film), pause it and go on, stop it (it is
// then prepared anew when it is run again; run again without that, it stays prepared), do the line the test is at, do one action of it, take a picture of the screen;
// and beside any element, a picture of it alone. Its Code tab shows the test's code with the line that comes next, and the
// name of the test opens the list to find another one.
//
// "Take Screenshots" has a test that builds a sample dashboard take the screenshots of the website's demo too, with the same recorder as in a
// release; the page shows them in their order. They stay here: the website gets its own from a release.
//
// Beside it stands the list of the file's tests. The ones the person ticks there are one `playwright test`: what the file
// prepares for them (an Agora, for one) is prepared once. They run in the order of the file; after each one the page
// stands still until the person goes on, or goes on by itself, and the list says how each of them ended.
//
// The parts: this server (finds the test, starts `playwright test` for it, passes messages), `in-the-test.ts` (loaded
// into the test's process, makes every action wait for the person), `code.ts` (the code of the tests), `viewer.html`
// (the page), `screenshots.ts` and `screenshots.html` (the pictures the person takes), `list-the-tests.ts` (which tests
// there are, and where in the menu of the app each belongs) and `bench.ts`: the tests of the Canvas run on the
// DataPallas that is there, and take back what they make; all the others need one they may empty and change, and run on
// the bench. Without a bench only the Canvas tests are here.
//
// Development only: it lives among the e2e tests, which are in no installation, and it runs the repository's own specs.
import { type ChildProcess, spawn } from 'child_process';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as http from 'http';
import * as net from 'net';
import * as os from 'os';
import * as path from 'path';

import { CANVAS_SPECS, colouredLines, E2E, lastLineOfTest, newestChange, REPORTING } from './code';
import { Caller, openDoor } from './doors';
import type { ListedTest } from './list-the-tests';
import { dropShot, filmOf, keepShot, newExecution, serveShots, Shot } from './screenshots';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { ws: WebSocket, wsServer: WebSocketServer } = require('playwright-core/lib/utilsBundle');

const PORT = Number(process.env.STEP_THROUGH_PORT) || 8445;
const PLAYWRIGHT = [path.join(REPORTING, 'node_modules/@playwright/test/cli.js'), 'test', '-c', 'e2e/step-through/step-through.config.ts'];
/** Where bench.ts listens; empty: there is none. */
const BENCH = process.env.STEP_THROUGH_BENCH ?? '';
const DATAPALLAS = 'http://localhost:9090';
const AGORA = 'http://localhost:8440';
/** The two other pages this one links to, where they answer: Argus (argus/README.md), and the Agora itself, not its door. */
const LINKED = { argus: process.env.STEP_THROUGH_ARGUS || 'http://localhost:8046', agora: process.env.STEP_THROUGH_AGORA || AGORA };
const LEAVE_MS = 60_000;
const NOBODY_LOOKS_MS = 60 * 60_000;

/** `day`: some titles name what is tested that day. */
type Test = ListedTest & { day: string };
/** `result`: `passed`, `failed` or `skipped`, once it is over; with Playwright's error, or why it was skipped. */
type Tried = Test & { result: string; error: string };
/** How the person goes through a test: to its end, a line or an action at a time; `leave`: not any more. */
type Mode = 'end' | 'step' | 'action' | 'leave';
/** The process that runs a test, here or on the bench. `ended`: with its exit code. */
interface TestProcess { kill(signal?: NodeJS.Signals): void; ended: Promise<number | null> }
/** What is done before the first test: by itself, or `byHand` until it is well done. `now`: it is not done yet; `result`: `passed` or `failed`, once it is. */
interface Preparation { byHand: boolean; now: boolean; result: string }
interface Run {
  bench: boolean;
  /** All of its file: what the file prepares serves every one that is chosen, in any order and as often as they are run. */
  tests: Test[];
  /** Only the processes of this very run get in with it: one that is still ending is not taken for the next test. */
  key: string;
  mode: Mode;
  process: TestProcess;
  link: any;
  canvasesBefore: Set<string>;
  canvasesSeen: Set<string>;
  output: string;
  skipped: string;
  ended: Promise<void>;
}

const onTheBench = (test: Test): boolean => !CANVAS_SPECS.includes(test.file);

// straight to DataPallas, not through its door: the door itself asks this caller to sign in
const caller = new Caller(process.env.STEP_THROUGH_DATAPALLAS || DATAPALLAS);
const viewers = new Set<any>();
let run: Run | null = null;
/** The tests that were opened together, in the order of their file, and the one it is at (`state.test` is that one). `before`: the ones that were, since the preparation. */
let series: { t: 'series'; tests: Tried[]; at: number; before: Tried[]; preparation: Preparation } = { t: 'series', tests: [], at: 0, before: [], preparation: { byHand: false, now: false, result: '' } };
/**
 * What every page shows; a page that opens later, or is loaded again, gets it at once. `next`: the text is what comes
 * next, not what is being done. `by`: what the person did last, a whole `line` or one `action`: so far ahead the page says what comes next.
 * `pace`: how long the test rests between two actions while it runs, in ms; 0: not at all. `toItsEnd`: once ready, it runs by itself.
 * `since`: when the preparation began. `onward`: it is done already, only another test comes. The status is `between` when the person paused after a test that others come after.
 * `result`: `passed` or `failed`, once the test is over. `execution`: the folder of its screenshots; `shots`: the ones there are, in the order they were taken.
 * `camera`: "Take Screenshots" is on; `filmed`: it was when this test began; `tours`: of which dashboards this execution has the website's screenshots.
 */
let state: Record<string, unknown> = { t: 'state', status: 'idle', pace: 0, camera: false };
let picture: Buffer | null = null;

const say = (viewer: any, message: object): void => viewer.send(JSON.stringify(message));
const sayAll = (message: object): void => viewers.forEach((viewer) => say(viewer, message));
function setState(change: Record<string, unknown>): void {
  state = { ...state, ...change };
  sayAll(state);
}
function setSeries(change: Partial<typeof series>): void {
  series = { ...series, ...change };
  sayAll(series);
}
/** How a test of the series ended. */
const setTried = (at: number, how: { result: string; error: string }): void =>
  setSeries({ tests: series.tests.map((test, index) => (index === at ? { ...test, ...how } : test)) });

// ── The tests ────────────────────────────────────────────────────────────────

let listed: { stamp: string; tests: Promise<Test[]> } | null = null;
/** The last list that is ready. To make a new one takes seconds: nobody waits for it who does not have to. */
let known: { since: number; tests: Test[] } | null = null;

/** The list is made again when anything of the tests was edited, and on another day. */
function allTests(): Promise<Test[]> {
  const day = new Date().toISOString().slice(0, 10);
  const stamp = `${day} ${newestChange(E2E)}`;
  if (listed?.stamp !== stamp) {
    const since = Date.now();
    const tests = listTests(day);
    listed = { stamp, tests };
    tests.then((ready) => (known = { since, tests: ready }), () => (listed = null));
  }
  return listed!.tests;
}

/** Its own file is as it was when the tests were listed: its name and its line are still right. */
const isAsListed = (test: Test): boolean => !!known && fs.existsSync(path.join(E2E, test.path)) && newestChange(path.join(E2E, test.path)) <= known.since;

/** The tests an address asks for. */
async function lookFor(viewer: any, wanted: string, file: string): Promise<Test[]> {
  const fresh = allTests();
  const found = known ? matching(known.tests, wanted, file) : [];
  if (found.length && found.every(isAsListed)) return found;
  say(viewer, { t: 'listing' });
  const tests = await fresh;
  say(viewer, state); // what is open, instead of "looking"
  return matching(tests, wanted, file);
}

function listTests(day: string): Promise<Test[]> {
  const report = path.join(os.tmpdir(), 'step-through-list.json');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...PLAYWRIGHT, '--list', `--reporter=${path.join(__dirname, 'list-the-tests.ts')}`], {
      cwd: REPORTING, env: { ...process.env, E2E_ROTATION_DATE: day, STEP_THROUGH_LIST: report },
    });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('close', (code) => {
      if (code) return reject(new Error(`The tests could not be listed.\n${output.slice(-1500)}`));
      resolve(JSON.parse(fs.readFileSync(report, 'utf8')).map((test: ListedTest) => ({ ...test, day })));
    });
  });
}

/** A sample dashboard's guide page is named like its recipe, "17-dd-payroll.recipe.ts", and the number is in the title of its test. */
function testOfDashboard(page: string): { test: string; file: string } | null {
  const recipe = fs.readdirSync(path.join(E2E, 'dashboard-demos/recipes')).find((name) => name.replace(/^\d+-/, '') === `${page}.recipe.ts`);
  if (!recipe) return null;
  return { test: `DD${recipe.split('-')[0]}`, file: page.endsWith('-low-code') ? 'canvas-dashboard-demos-low-code.spec.ts' : 'canvas-dashboard-demos.spec.ts' };
}

const isSame = (a: Test, b: Test): boolean => a.title === b.title && a.file === b.file && a.suite === b.suite;

/** The tests a person can mean: the exact title, else the word itself ("D1" is not "D10"), else any part of a title. */
function matching(tests: Test[], wanted: string, file: string): Test[] {
  const named = file.toLowerCase().replace(/\.spec\.ts$/, '');
  const own = tests.filter((t) => t.file.toLowerCase() === `${named}.spec.ts`);
  const ofFile = own.length ? own : tests.filter((t) => t.file.toLowerCase().includes(named));
  const want = wanted.trim().toLowerCase();
  if (!want) return ofFile;
  const dashboard = testOfDashboard(want);
  if (dashboard) return matching(tests, dashboard.test, dashboard.file);
  // "DD17" is the test that builds that dashboard; the one that looks at it in the gallery has the same number
  if (/^dd\d+$/.test(want) && !file) return matching(tests.filter((t) => t.app !== 'DataPallas'), want, 'canvas-dashboard');
  const word = new RegExp(`(^|[^\\p{L}\\p{N}])${want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu');
  for (const fits of [(t: Test) => t.title.toLowerCase() === want, (t: Test) => word.test(t.title), (t: Test) => t.title.toLowerCase().includes(want)]) {
    const found = ofFile.filter(fits);
    if (found.length) return found;
  }
  return [];
}

/** A file of the tests, coloured, and the lines in it that are the open test. */
function codeOf(file: string): object {
  const at = path.resolve(E2E, file);
  if (!at.startsWith(E2E + path.sep) || !at.endsWith('.ts')) throw new Error('Only the code of the tests is shown here.');
  const text = fs.readFileSync(at, 'utf8');
  const { test } = state as { test?: Test };
  const own = test?.path === file ? { from: test.line, to: lastLineOfTest(text.split('\n'), test.line) } : null;
  return { t: 'code', file, lines: colouredLines(text), test: own };
}

// ── The pages this one links to ──────────────────────────────────────────────

/** Somebody listens there. No page is asked for: a development Agora would have to build it first. */
const isRunning = (address: string): Promise<boolean> => new Promise((resolve) => {
  const { hostname, port } = new URL(address);
  const line = net.connect({ host: hostname, port: Number(port) || 80, timeout: 2_000 });
  const say = (runs: boolean) => (): void => { line.destroy(); resolve(runs); };
  line.on('connect', say(true)).on('error', say(false)).on('timeout', say(false));
});

async function tellLinks(): Promise<void> {
  const [argus, agora] = await Promise.all([isRunning(LINKED.argus), isRunning(LINKED.agora)]);
  sayAll({ t: 'links', argus, agora });
}

// ── One run at a time ────────────────────────────────────────────────────────

/** The canvases that exist, asked of DataPallas and through the Agora: both must be the same installation. */
async function canvasesBefore(): Promise<Set<string>> {
  const headers = await caller.signedIn();
  const ids = async (url: string): Promise<string[]> => {
    const answer = await fetch(url, { headers }).catch((e) => { throw new Error(`${url} does not answer: ${e.cause?.message ?? e.message}`); });
    if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
    return ((await answer.json()) as Array<{ id: string }>).map((canvas) => canvas.id).sort();
  };
  const [own, throughAgora] = [await ids(`${DATAPALLAS}/api/canvases`), await ids(`${AGORA}/api/dp/canvases`)];
  if (own.join() !== throughAgora.join()) {
    throw new Error('This Agora works on another DataPallas than this one. Nothing was started, so nothing is written there.');
  }
  return new Set(own);
}

let changing: Promise<void> = Promise.resolve();
/** Start, restart and leave happen one after the other, whoever asks. */
function change(what: () => Promise<void>): void {
  changing = changing.then(what).catch((e) => {
    console.error(e);
    setState({ status: 'ended', text: 'The test did not start', error: String((e as Error).message) });
  });
}

/** Run Playwright here, against the DataPallas and the Agora that are running. */
function startHere(args: string[], env: Record<string, string>, hear: (text: string) => void): TestProcess {
  const child: ChildProcess = spawn(process.execPath, args, { cwd: REPORTING, env: { ...process.env, ...env } });
  for (const from of [child.stdout, child.stderr]) from!.on('data', (d) => hear(String(d)));
  return { kill: (signal) => child.kill(signal), ended: new Promise((resolve) => child.on('close', resolve)) };
}

/** Run it on the bench. To close the line is to end it: the bench throws away whatever it left. */
function startOnTheBench(args: string[], env: Record<string, string>, hear: (text: string) => void): TestProcess {
  const line = new WebSocket(`ws://${BENCH}/?key=${process.env.STEP_THROUGH_KEY}`);
  const ended = new Promise<number | null>((resolve) => {
    line.on('open', () => line.send(JSON.stringify({ args, env })));
    line.on('message', (data: Buffer) => {
      const message = JSON.parse(String(data));
      if (message.t === 'out') hear(message.data);
      else resolve(message.code);
    });
    line.on('error', (e: Error) => hear(`The DataPallas of the tests does not answer: ${e.message}`));
    line.on('close', () => {
      hear('The line to the DataPallas of the tests was closed.');
      resolve(1);
    });
  });
  void ended.then(() => line.terminate());
  return { kill: () => line.terminate(), ended };
}

const untried = (test: Test): Tried => ({ ...test, result: '', error: '' });
const chosen = (): Test[] => series.tests.map(({ result, error, ...test }) => test);
/** The camera takes a test from its start, or not at all: switched since this one began, it needs another beginning. */
const isCameraAsItBegan = (): boolean => !!state.camera === !!state.filmed;
const filmTo = (): string => (state.camera && state.execution ? filmOf(state.execution as string) : '');

/** What the file prepared is still good for these, whichever of its tests they are and whatever was run before: the open one stands still, or is over. */
const servesToo = (tests: Test[]): boolean => !!run?.link && series.preparation.result === 'passed' && ['paused', 'between', 'over'].includes(state.status as string)
  && tests.every((test) => run!.tests.some((t) => isSame(t, test)));

/** On to these, without another preparation. Without an `order` they stand still before the first action. */
function goOn(tests: Test[], order?: 'run' | 'step' | 'next'): void {
  const here = isSame(tests[0], state.test as Test) && state.status === 'paused' && state.count === 1 && isCameraAsItBegan();
  const again = isSame(tests[0], state.test as Test) || series.before.some((t) => isSame(t, tests[0]));
  const before = [...series.before, ...series.tests.filter((t) => t.result)].filter((t) => !tests.some((test) => isSame(t, test)));
  setSeries({ tests: tests.map(untried), at: 0, before });
  if (here) {
    tell({ t: 'choose', tests });
    return order ? press(order) : sayAll(state);
  }
  run!.mode = order === 'run' ? 'end' : 'action';
  tell({ t: 'goTo', tests, mode: run!.mode });
  setState({ test: series.tests[0], by: 'line', onward: true, again, toItsEnd: order === 'run' });
  onward(again ? 'What it made is cleared away. The preparation stays.' : undefined);
}

/** Play, or one of the two steps. */
function press(order: 'run' | 'step' | 'next'): void {
  if (order !== 'run') setState({ by: order === 'step' ? 'line' : 'action' });
  if (run) run.mode = ({ run: 'end', step: 'step', next: 'action' } as Record<string, Mode>)[order];
  tell({ t: order });
}

let opened = 0;
/**
 * Leave the test that is open and get these ready, one or several of a file. Every page says so at once, with the name of
 * the new one; asked for another meanwhile, only the last one is started. `toItsEnd`: it then runs by itself; otherwise
 * it stands still before its first action; or already before the first one of the preparation, when that goes `byHand`.
 */
function open(tests: Test[], { toItsEnd = false, byHand = false } = {}): void {
  const mine = ++opened;
  const [test] = tests;
  const again = series.tests.length === tests.length && tests.every((t, index) => isSame(t, series.tests[index]));
  setSeries({ tests: tests.map(untried), at: 0, before: [], preparation: { byHand, now: true, result: '' } });
  state = {
    t: 'state', status: 'leaving', test, again, toItsEnd, count: 0, by: 'line', pace: state.pace, camera: state.camera, since: Date.now(),
    execution: newExecution(test.title), shots: [], tours: [], text: again ? 'Stopping it…' : 'Leaving the last test…',
  };
  sayAll(state);
  change(async () => {
    if (mine === opened) await leave();
    const now = mine === opened && (await asTheyAreNow(tests));
    if (now && mine === opened) await start(now, toItsEnd);
  });
}

/** The person stops the preparation, or the tests: what they made is cleared away, nothing runs any more, and they stay chosen. */
function cancel(): void {
  const mine = ++opened;
  const said = series.preparation.now ? 'The preparation was stopped' : 'Stopped';
  setState({ status: 'leaving', cancelled: true, result: '', error: '', since: Date.now(), text: said === 'Stopped' ? 'Stopping…' : 'Stopping the preparation…' });
  change(async () => {
    if (mine === opened) await leave();
    if (mine === opened) setState({ status: 'ended', text: said });
  });
}

async function asTheyAreNow(tests: Test[]): Promise<Test[]> {
  if (tests.every(isAsListed)) return tests;
  setState({ text: 'The code of this test was changed: reading it again…' });
  const all = await allTests();
  return tests.map((test) => {
    const now = all.find((t) => isSame(t, test));
    if (!now) throw new Error(`“${test.title}” has another name now, or is gone. Find it in the list.`);
    return now;
  });
}

const inARegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nameOf = (test: Test): string => [test.suite, test.title].filter(Boolean).join(' ');

async function start(tests: Test[], toItsEnd: boolean): Promise<void> {
  picture = null;
  const [test] = tests;
  const bench = onTheBench(test);
  setSeries({ tests: tests.map(untried), at: 0 });
  setState({ status: 'starting', test, text: bench ? 'Making a fresh DataPallas ready for it…' : 'Starting its browser…' });
  const before = bench ? new Set<string>() : await canvasesBefore();
  const all = (known?.tests ?? tests).filter((t) => t.path === test.path);
  const args = [...PLAYWRIGHT, `/${inARegExp(test.file)}$`, '-g', `${inARegExp(test.file)} (${all.map((t) => inARegExp(nameOf(t))).join('|')})$`];
  const key = randomUUID();
  const last = all[all.length - 1];
  const env = {
    STEP_THROUGH_LINK: `ws://${bench ? os.hostname() : '127.0.0.1'}:${PORT}/in-the-test?key=${key}`,
    STEP_THROUGH_LAST: JSON.stringify({ title: last.title, suite: last.suite }),
    STEP_THROUGH_ON: bench ? 'bench' : '',
    E2E_ROTATION_DATE: test.day,
  };
  const hear = (text: string): void => {
    process.stdout.write(text);
    current.output = (current.output + text).slice(-6000);
  };
  const current: Run = {
    bench, tests: all, key, mode: toItsEnd ? 'end' : 'action', process: (bench ? startOnTheBench : startHere)(args, env, hear), link: null, canvasesBefore: before, canvasesSeen: new Set(),
    output: '', skipped: '', ended: Promise.resolve(),
  };
  run = current;
  current.ended = current.process.ended.then(async (code) => {
    await takeBackCanvases(current).catch((e) => console.error(e));
    if (run === current) run = null;
    if (state.status !== 'leaving') theEnd(current, code);
  });
}

/** Playwright ended by itself. */
function theEnd(current: Run, code: number | null): void {
  clearTimeout(slow);
  const { at, tests } = series;
  if (tests.length === 1) {
    const how = howItEnded(current, code);
    setTried(0, { result: how.result || (current.skipped && 'skipped'), error: how.error });
    return setState({ status: 'ended', ...how });
  }
  // the last one said how it ended, unless what the file prepares for all of them could not be made
  const text = tests.every((test) => test.result) ? 'The tests are at their end' : 'The tests that are left did not run';
  setState({ status: 'ended', text, ...(tests[at].result ? {} : { error: howItEnded(current, code).error }) });
}

/** For a test that is over before its clean-up reaches a page: one that opens no screen, one that does not run here. */
function howItEnded({ skipped, output }: Run, code: number | null): { text: string; result: string; error: string } {
  if (skipped) return { text: 'This test does not run in a browser', result: '', error: skipped };
  if (!code) return { text: picture ? 'The test is at its end' : 'The test is at its end. It opens no screen.', result: 'passed', error: '' };
  // eslint-disable-next-line no-control-regex
  const said = output.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').split(REPORTING + path.sep).join('').trim();
  const [, report] = /^ *1\) [^\n]*\n([\s\S]*?)\n *1 failed\b/m.exec(said) ?? []; // Playwright's own, without its counting
  return report ? { text: 'The test stopped here, on an error', result: 'failed', error: report.replace(/^ {4}/gm, '').trim() } : { text: 'The test did not start', result: '', error: said.slice(-1500) };
}

/** Leave the test: its own clean-up runs, without stops. Only when that does not end is it stopped from outside. */
async function leave(): Promise<void> {
  const current = run;
  if (!current) return;
  clearTimeout(slow);
  current.mode = 'leave'; // the next process of this run hears it too
  const leaving = state.again ? 'Stopping it' : 'Leaving the last test';
  setState({ status: 'leaving', text: state.cancelled ? state.text : current.bench ? `${leaving}…` : `${leaving}: it takes back what it made…`, error: '' });
  if (current.bench) {
    current.process.kill();
    current.link?.terminate(); // its process ends with this line, not half a minute later
  } else if (current.link) current.link.send(JSON.stringify({ t: 'leave' }));
  else current.process.kill('SIGTERM');
  const timer = setTimeout(() => current.process.kill('SIGTERM'), LEAVE_MS);
  const last = setTimeout(() => current.process.kill('SIGKILL'), LEAVE_MS + 10_000);
  await current.ended;
  current.link?.terminate(); // its process has nobody any more who would end it
  clearTimeout(timer);
  clearTimeout(last);
}

/** The canvases this test opened, that were not there before it and are still there after its own clean-up. */
async function takeBackCanvases(ended: Run): Promise<void> {
  if (ended.bench) return;
  await caller.signedIn();
  for (const id of ended.canvasesSeen) {
    if (ended.canvasesBefore.has(id)) continue;
    const answer = await caller.call(`/api/canvases/${id}`);
    if (answer.ok) {
      const deleted = await caller.call(`/api/canvases/${id}`, { method: 'DELETE' });
      console.log(`step-through: canvas ${id}, left by a test, taken back: ${deleted.status}`);
    }
  }
}

/** Between two tests the clean-up of the one and what the other sets up take a moment, or longer: then the page says so. */
let slow: NodeJS.Timeout;
const QUICK_MS = 700;
const isBetween = (): boolean => (series.at > 0 || !!state.onward) && !state.count;
function onward(text = 'On to the next test…'): void {
  clearTimeout(slow);
  slow = setTimeout(() => setState({ status: 'starting', since: Date.now() }), QUICK_MS);
  setState({ status: 'running', next: false, count: 0, step: null, result: '', error: '', text });
}

/** What the test's process tells. */
function fromTheTest(message: any): void {
  if (message.t === 'frame') {
    picture = Buffer.from(message.data, 'base64');
    viewers.forEach(sendPicture);
    return;
  }
  if (message.t === 'at') {
    const canvas = /\/explore-data\/([^/?#]+)/.exec(message.url)?.[1];
    if (canvas) run?.canvasesSeen.add(canvas);
    return;
  }
  if (message.t === 'left') return void run?.process.kill('SIGTERM');
  if (state.status === 'leaving') return;
  if (message.t === 'edited') return open(chosen(), { toItsEnd: !!state.toItsEnd });
  const isIt = (test: Test): boolean => test.title === message.title && test.suite === message.suite;
  if (message.t === 'cleaned' && series.before.some(isIt)) return setSeries({ before: series.before.map((test) => (isIt(test) ? { ...test, result: message.result, error: message.error } : test)) });
  const at = message.title ? series.tests.findIndex(isIt) : series.at;
  if (at < 0) return;
  switch (message.t) {
    case 'test':
      if (at === series.at) return;
      setSeries({ at });
      return setState({ test: series.tests[at], text: 'On the way to its first action…' });
    case 'preparing': return void ((state.status === 'starting' || isBetween()) && !(state.onward && state.again) && setState({ text: message.text }));
    // what a test does before its first action happens by itself; it is not running yet for the person
    case 'began': {
      const { now, byHand } = series.preparation;
      if (now) setSeries({ preparation: { byHand: byHand && !!message.failed, now: false, result: message.failed ? 'failed' : 'passed' } });
      if (now && state.status !== 'starting') return setState({ next: false, count: 0, step: null, text: 'On the way to its first action…' });
      return void (state.status === 'starting' && setState(run?.mode === 'end' ? { status: 'running', text: 'The test is at work' } : { text: 'On the way to its first action…' }));
    }
    case 'skipped': return void (run && (run.skipped = message.reason));
    case 'paused':
    case 'next':
    case 'running':
      clearTimeout(slow);
      if (message.t === 'paused' && run) run.mode = 'action';
      return setState({
        status: message.t === 'paused' ? 'paused' : 'running', next: message.t !== 'running', count: message.count, text: message.text, step: message.step, filmed: message.filmed,
        result: '', error: '',
      });
    case 'waiting': return void (['starting', 'running'].includes(state.status as string) && setState({ text: message.text }));
    case 'check': return void (!message.ok && setState({ error: message.message }));
    case 'over': {
      clearTimeout(slow);
      setTried(at, message.result ? message : { result: 'skipped', error: run?.skipped ?? '' });
      if (run) run.skipped = '';
      return setState({
        status: !message.stays ? 'running' : message.next ? 'between' : 'over', next: false, count: message.count, result: message.result, error: message.error,
        text: message.result === 'failed' ? 'The test stopped here, on an error' : picture ? 'The test is at its end' : 'The test is at its end. It opens no screen.',
      });
    }
    case 'cleaned': return setTried(at, message);
    case 'onward': return onward();
    case 'tour': {
      const others = (state.tours as Array<{ name: string }>).filter(({ name }) => name !== message.name);
      return setState({ filmed: true, tours: message.isReady ? [...others, { name: message.name, dashboard: message.dashboard, at: Date.now() }] : others });
    }
    case 'shot': {
      const { execution, test, shots, next, count, text } = state as { execution: string; test: Test; shots: Shot[]; next?: boolean; count: number; text: string };
      const shot = keepShot(execution, test.title, shots, { ...message, step: next ? `${count} · Next: ${text}` : text });
      return setState({ shots: [...shots, shot] });
    }
    default: sayAll(message);
  }
}

/** The newest picture, never a queue of old ones: a slow line just sees fewer. */
function sendPicture(viewer: any): void {
  if (viewer.busy || !picture) return;
  viewer.busy = true;
  const sent = picture;
  viewer.send(sent, () => {
    viewer.busy = false;
    if (picture !== sent) sendPicture(viewer);
  });
}

const tell = (message: object): void => run?.link?.send(JSON.stringify(message));

async function fromAViewer(viewer: any, message: any): Promise<void> {
  if (message.t === 'open') {
    const found = await lookFor(viewer, message.test, message.file);
    // loaded again: the page goes on where the test is, or shows how the tests ended
    if ((run || series.tests.length > 1) && (message.test || message.file) && series.tests.some((now) => found.some((t) => isSame(t, now)))) return;
    const others = [...viewers].filter((v) => v !== viewer).length;
    const isClear = message.test ? found.length === 1 : !!message.file && !!found.length && found.every((t) => t.path === found[0].path);
    if (isClear && !(run && others)) return open(found);
    return say(viewer, { t: 'tests', tests: found, wanted: message.test, open: run ? (state.test as Test).title : '' });
  }
  if (message.t === 'links') return tellLinks();
  if (message.t === 'list') {
    const fresh = allTests();
    const before = known?.tests;
    if (before) say(viewer, { t: 'list', tests: before });
    const tests = await fresh;
    if (JSON.stringify(tests) !== JSON.stringify(before)) say(viewer, { t: 'list', tests });
    return;
  }
  if (message.t === 'code') return say(viewer, codeOf(message.file));
  if (message.t === 'choose') {
    const wanted: Test[] = message.tests ?? [];
    const found = (known?.tests ?? (await allTests())).filter((t) => wanted.some((w) => isSame(t, w) && w.file === wanted[0].file));
    if (found.length && found.length === wanted.length) return !message.byHand && servesToo(found) ? goOn(found, message.order) : open(found, { toItsEnd: message.order === 'run', byHand: !!message.byHand });
    return say(viewer, { t: 'note', text: `${wanted.length > 1 ? 'One of these tests' : 'This test'} is not in the list any more.` });
  }
  const isOver = state.status === 'over' || state.status === 'ended';
  if (message.t === 'restart' || (message.t === 'run' && isOver)) {
    if (servesToo(chosen())) goOn(chosen(), message.t === 'run' ? 'run' : undefined);
    else if (series.tests.length) open(chosen(), { toItsEnd: message.t === 'run', byHand: series.preparation.byHand });
    return;
  }
  if (message.t === 'cancel') return void (!state.cancelled && !['idle', 'ended'].includes(state.status as string) && cancel());
  if (message.t === 'drop') {
    const { execution, test, shots } = state as { execution: string; test: Test; shots: Shot[] };
    if (message.execution === execution) setState({ shots: dropShot(execution, test.title, shots, message.file) });
    return;
  }
  if (message.t === 'pace') {
    setState({ pace: Math.min(Math.max(Number(message.ms) || 0, 0), 10_000) });
    return tell({ t: 'pace', ms: state.pace });
  }
  if (message.t === 'camera') {
    setState({ camera: !!message.on });
    return tell({ t: 'film', to: filmTo() });
  }
  if (message.t === 'pause' && state.status === 'running') {
    if (run) run.mode = 'action';
    setState({ status: 'pausing', text: 'Pausing before the next action…', next: false });
  }
  if (!['run', 'step', 'next'].includes(message.t)) return tell(message);
  if (state.status === 'paused' && state.count === 1 && !series.at && !isCameraAsItBegan() && servesToo(chosen())) return goOn(chosen(), message.t);
  if (['paused', 'between'].includes(state.status as string)) press(message.t);
}

// ── The page ─────────────────────────────────────────────────────────────────

const PAGE = path.join(__dirname, 'viewer.html');
/** An open page that is not this one any more loads itself again: the test and all it shows are here, not in the page. */
const pageNow = (): string => String(fs.statSync(PAGE).mtimeMs);
fs.watchFile(PAGE, { interval: 2000 }, () => fs.existsSync(PAGE) && sayAll({ t: 'page', version: pageNow() }));

const server = http.createServer((req, res) => {
  const address = new URL(`http://step-through${req.url}`).pathname;
  if (address.startsWith('/shots/')) return serveShots(address, res);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(fs.readFileSync(PAGE, 'utf8').replace('THIS_PAGE', pageNow()));
});

const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 * 1024 });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(`http://step-through${req.url}`);
  const ofTheTest = url.pathname === '/in-the-test' && !!run && url.searchParams.get('key') === run.key ? run : null;
  // a page of another site must not drive this one with the person's own login
  const ofAViewer = url.pathname === '/live' && !!req.headers.origin && new URL(req.headers.origin).host === req.headers.host;
  if (!ofTheTest && !ofAViewer) return void socket.destroy();
  sockets.handleUpgrade(req, socket, head, (ws: any) => {
    if (ofTheTest) {
      ofTheTest.link = ws; // the process that runs the tests that are left, after one that failed, takes the place of the first
      ws.send(JSON.stringify({ t: 'setUp', tests: series.tests, pace: state.pace, mode: ofTheTest.mode, film: filmTo(), preparation: series.preparation.byHand && series.preparation.now }));
      ws.on('message', (data: Buffer) => run === ofTheTest && ofTheTest.link === ws && fromTheTest(JSON.parse(String(data))));
      return;
    }
    viewers.add(ws);
    say(ws, series);
    say(ws, state);
    say(ws, { t: 'page', version: pageNow() });
    sendPicture(ws);
    ws.on('message', (data: Buffer) => fromAViewer(ws, JSON.parse(String(data))).catch((e) => say(ws, { t: 'note', text: String(e.message) })));
    ws.on('close', () => viewers.delete(ws));
  });
});

let looked = Date.now();
setInterval(() => {
  viewers.forEach((viewer) => viewer.ping()); // a proxy closes a line on which nothing is said
  if (viewers.size) {
    looked = Date.now();
    void tellLinks();
  } else if (run && Date.now() - looked > NOBODY_LOOKS_MS) change(leave);
}, 60_000).unref();

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => void leave().finally(() => process.exit(0)));
}

// On dp-dev the tests' localhost addresses are other containers (start-on-dp-dev.sh names them).
if (process.env.STEP_THROUGH_DATAPALLAS) openDoor(9090, process.env.STEP_THROUGH_DATAPALLAS, () => caller.signedIn());
if (process.env.STEP_THROUGH_AGORA) openDoor(8440, process.env.STEP_THROUGH_AGORA);

server.listen(PORT, () => {
  console.log(`step-through: http://localhost:${PORT}/?test=D1`);
  allTests().catch((e) => console.error(e.message)); // ready before the first person asks
});
