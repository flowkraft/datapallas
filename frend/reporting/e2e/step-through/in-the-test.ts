// Runs inside the process that runs the test. Every action the test is about to do in the browser (a click, a key, a
// text, a drag) waits here until the person says "next"; what lies between two actions (waits, checks) goes on by
// itself. It hooks in where Playwright 1.41.2 hands a call to the browser, so it does not matter how a test is written.
//
// All tests of a file come by in this process, one after the other; the ones the person did not choose are skipped. So
// what the file prepares is there for whatever they choose next: a test that comes later, the same one again, or one
// before it. Playwright knows only the first; the way back is made here (_runTest). A test that failed does not end the
// process either: it is cleaned up after like Playwright does it then, and the tests go on in this one.
//
// Nothing is ever drawn into the tested page: the picture goes out, the mouse and the keys come in.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { AsyncLocalStorage } from 'async_hooks';
import * as fs from 'fs';
import Module from 'module';
import * as path from 'path';

import { notOfTheTest as tool } from '../helpers/calls-not-of-the-test';
import { E2E, lastLineOfTest, Place, REPORTING } from './code';
import { recipeNow, skipPreparation } from './skip-preparation';

const inside = (name: string, file: string) => require(path.join(path.dirname(require.resolve(`${name}/package.json`)), 'lib', file));
const { ws: WebSocket } = inside('playwright-core', 'utilsBundle.js');
const { Connection } = inside('playwright-core', 'client/connection.js');
const { BrowserType } = inside('playwright-core', 'client/browserType.js');
const { TimeoutError } = inside('playwright-core', 'client/errors.js');
const { Waiter } = inside('playwright-core', 'client/waiter.js');
const { captureLibraryStackTrace } = inside('playwright-core', 'utils/stackTrace.js');
const { TestInfoImpl } = inside('playwright', 'worker/testInfo.js');
const { WorkerMain } = inside('playwright', 'worker/workerMain.js');
const { currentTestInfo } = inside('playwright', 'common/globals.js');
const { formatError, prepareErrorStack } = inside('playwright', 'reporters/base.js');
const { codeFrameColumns } = inside('playwright', 'transform/babelBundle.js');
const { asLocator } = inside('playwright-core', 'utils/isomorphic/locatorGenerators.js');

// ── The line to the server ───────────────────────────────────────────────────

const link = new WebSocket(process.env.STEP_THROUGH_LINK);
const linkOpen = new Promise<void>((resolve) => link.on('open', resolve));
const tell = (message: object): void => void linkOpen.then(() => link.send(JSON.stringify(message)));
link.on('message', (data: Buffer) => void tool.run(true, () => onOrder(JSON.parse(String(data)))));
link.on('close', () => process.exit(1)); // the server is gone: nobody could press "next" any more

// ── What the test is doing ───────────────────────────────────────────────────

interface Titled { title: string; suite: string }
interface Frame { file: string; line: number; function?: string }
interface Call { page: any; frame: any; handle: any; method: string; params: any; frames: Frame[] }
/** Something a test calls: `by` whom it is (Playwright, or a helper function, of a FluentTester or not). */
interface Called { by: string; code: string }
/**
 * `places`: the way from the test to the browser, outermost first; `own` is the one the test itself is at.
 * `code`: that line as it is written; `begun`: a part of it has been done. `lineCalls`: what the test calls there;
 * `callsNow`: what that comes down to in Playwright, for this action.
 */
interface Step { key: string; title: string; code: string; begun: boolean; places: Place[]; own: number; lineCalls: Called; callsNow: Called }

/** The test has a DataPallas of its own (bench.ts): its preparation is real, and worth looking at. */
const ON_THE_BENCH = process.env.STEP_THROUGH_ON === 'bench';

/**
 * `action`: stand still before the next action. `step`: before the next step of the test. `end`: run it to its end.
 * `leave`: only its clean-up is left.
 */
let mode: 'action' | 'step' | 'end' | 'leave' = 'action';
/** The server has said where the person is: at which tests, how they run, and how fast. */
let setUp: () => void = () => {};
const isSetUp = new Promise<void>((resolve) => (setUp = resolve));
/** The tests the person chose, in the order of the file. */
let wanted: string[] = [];
const want = (tests: Titled[]): void => void (wanted = tests.map(({ title, suite }) => JSON.stringify({ title, suite })));
/** The test that is on now is not one of them. */
let passing = false;
/** The one that comes next is not further on in the file: it was here before, or was left out. */
let back = false;
/** A test has done something since the file's first one began. */
let used = false;
/** The next one must find everything as the file's first one did, on what is prepared: the way goes back to it, or the last one was left midway. */
let anew = false;
/** The browser was started with the camera on (tellTours): its tests are recorded. */
let filmed = false;
/** Before that Playwright cleans up completely, like after a test that failed. */
let thorough = false;
/** The person goes through what is done before the first test too. Otherwise that goes by itself. */
let throughPreparation = false;
/** Played slowly: this long between two actions, to see what the last one did. 0: as fast as the test goes. */
let pace = 0;
let resting = false;
let stepNow = '';
let count = 0;
/** `call`: the action that comes next; `next`: another test does. */
let waiting: { call: Call | null; next?: boolean; go: () => void; stop: (e: Error) => void } | null = null;
let turn: Promise<void> = Promise.resolve();
let mouseAt = { x: 0, y: 0 };
let lastUrl = '';
const namedSteps: Array<{ id: string; title: string }> = [];

const FRAME_ACTIONS = new Set([
  'check', 'click', 'dblclick', 'dispatchEvent', 'dragAndDrop', 'fill', 'focus', 'goto', 'hover', 'press', 'selectOption',
  'setInputFiles', 'tap', 'type', 'uncheck',
]);
const PAGE_ACTIONS = new Set([
  'goBack', 'goForward', 'reload', 'keyboardInsertText', 'keyboardPress', 'keyboardType', 'mouseClick', 'mouseDown', 'mouseWheel',
]);

const isAction = (type: string, method: string): boolean =>
  type === 'Page' ? PAGE_ACTIONS.has(method) : (type === 'Frame' || type === 'ElementHandle') && FRAME_ACTIONS.has(method);

/**
 * A test of the Canvas deletes its canvas in a `finally`. That would take away what the person looks at, and nobody knows
 * there yet how the test ended: it is done once the test is over and the person leaves it, or at once when it is left midway.
 */
const cleanUps: Array<() => Promise<unknown>> = [];
let cleaning = false;
/** The code of the tests as this process has read it. What is edited after that needs another process. */
const loaded = new Map<string, number>();
const isEdited = (): boolean => Array.from(loaded).some(([file, then]) => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs !== then);
const compile = (Module as any).prototype._compile; // the last step before a file runs: Playwright has translated it by then
(Module as any).prototype._compile = function (code: string, file: string) {
  if (file.startsWith(E2E) && !file.startsWith(__dirname)) loaded.set(file, fs.statSync(file).mtimeMs);
  const later = code.replace(/(\bfinally\s*\{[^}]*?)await ((?:\(0, \w+\.)?deleteCanvasViaUI\)?\([^;]*\));/g, '$1await globalThis.whenTheTestIsOver(() => $2);');
  return compile.call(this, file.startsWith(E2E) ? later : code, file);
};
(globalThis as any).whenTheTestIsOver = (cleanUp: () => Promise<unknown>) => {
  cleanUps.push(cleanUp);
  return mode === 'leave' ? cleanUpNow() : undefined;
};
async function cleanUpNow(): Promise<void> {
  cleaning = true;
  for (const cleanUp of cleanUps.splice(0)) await cleanUp().catch((e) => console.error(e));
  cleaning = false;
}

const send = Connection.prototype.sendMessageToServer;
Connection.prototype.sendMessageToServer = async function (
  object: any, method: string, params: any, apiName: string, frames: Frame[], wallTime: number,
) {
  // what Playwright notes about a wait is no action, and has to stay in its order: one that comes too early ends the process
  const isNoAction = tool.getStore() || method === 'waitForEventInfo';
  const ofTheTest = !isNoAction && (await beforeCall(object, method, params, apiName, frames ?? []));
  const call = send.call(this, object, method, params, apiName, frames, wallTime);
  const result = await (ofTheTest ? unlessCutOff(call) : call);
  if (method === 'setViewportSize' && object === watched) await tool.run(true, showAllOfIt);
  return result;
};

/** What the test is waiting for right now, so that "leave" does not have to wait for it too. */
const underWay = new Set<(e: Error) => void>();
const STUCK_MS = 3_000;
/** The person wants it to stand still before the next action. */
let pausing = false;
const stopped = (): Error => new Error('Stopped by the person going through this test.');
const cutOff = (): void => underWay.forEach((give) => give(stopped()));

function unlessCutOff(call: Promise<any>): Promise<any> {
  return new Promise((resolve, reject) => {
    underWay.add(reject);
    void call.then(resolve, reject).finally(() => underWay.delete(reject));
  });
}

/** Resolves when the call may go to the browser; true: it is the test's own, not its preparation or its clean-up. */
async function beforeCall(object: any, method: string, params: any, apiName: string, frames: Frame[]): Promise<boolean> {
  const info = currentTestInfo();
  if (info) await isSetUp;
  if (isPreparing() && (!throughPreparation || isLeaving())) {
    if (ON_THE_BENCH) await showPreparation(callOf(object, method, params, frames), object._type).catch(() => {});
    return false;
  }
  frames = withTheLineThatAsked(frames);
  const over = cleaning || (!isPreparing() && info._timeoutManager.currentRunnableType() !== 'test');
  if (!over && (isLeaving() || passing)) throw passing ? passedBy() : stopped(); // the test's own clean-up follows
  if (over) {
    if (apiName && !isLeaving() && !passing) await hold();
    return false;
  }

  const call = callOf(object, method, params, frames);
  if (method === 'mouseMove') mouseAt = { x: params.x, y: params.y };
  if (method === 'mouseClick') mouseAt = { x: params.x, y: params.y };
  if (call.page) await tool.run(true, () => watch(call.page));
  tellAddress(call.page);
  if (!isAction(object._type, method)) {
    const text = waitText(method, params);
    if (text) tell({ t: 'waiting', text });
    return true;
  }

  await isSetUp;
  const before = turn;
  let release: () => void = () => {};
  turn = new Promise((resolve) => (release = resolve));
  await before; // two actions at the same time are shown one after the other
  try {
    const step = stepOf(frames, { by: 'Playwright', code: playwrightCall(apiName, method, params) });
    const goesOn = mode === 'end' || (mode === 'step' && step.key === stepNow);
    stepNow = step.key;
    count++;
    const text = await tool.run(true, () => actionText(call));
    if (goesOn && pace) await rest(call, step, text);
    if (isLeaving() || passing) throw passing ? passedBy() : stopped();
    if (!goesOn || pausing) await pause(call, step, text);
    if (recorded && params.selector === '#btnPublishConfirm') await assertIsFree(); // one may have come since the test began
    used = true;
    tell({ t: 'running', count, text, step, filmed });
  } finally {
    release();
  }
  return true;
}

/** What the file and its fixtures do before the test itself. */
const isPreparing = (): boolean => !currentTestInfo()?._beforeHooksStep?.endWallTime;

/** That goes by itself: seen, but not waited at. */
async function showPreparation(call: Call, type: string): Promise<void> {
  if (!call.page) return;
  await tool.run(true, () => watch(call.page));
  const text = isAction(type, call.method) ? await tool.run(true, () => actionText(call)) : waitText(call.method, call.params);
  if (text) tell({ t: 'preparing', text: `Preparing: ${text}` });
}

/** The addresses the test has been at name the canvases it made. */
function tellAddress(page: any): void {
  const url = page?.url();
  if (url && url !== lastUrl) tell({ t: 'at', url: (lastUrl = url) });
}

const isLeaving = (): boolean => mode === 'leave'; // asked again after a wait: an order came meanwhile

/** Time to look at the screen as the last action left it; then the place of the next one is shown on it. */
async function rest(call: Call, step: Step, text: string): Promise<void> {
  tell({ t: 'next', count, text, step, filmed });
  resting = true;
  let shown = false;
  for (const from = Date.now(); !pausing && !isLeaving() && Date.now() - from < pace; ) {
    if (!shown && Date.now() - from >= pace - Math.min(1_500, pace / 2)) {
      shown = true;
      await tool.run(true, () => show(call)).catch(() => {});
    } else await new Promise((resolve) => setTimeout(resolve, 40));
  }
  resting = false;
}

async function pause(call: Call, step: Step, text: string): Promise<void> {
  pausing = false;
  await new Promise<void>((go, stop) => {
    waiting = { call, go, stop };
    tell({ t: 'paused', count, text, step, filmed });
  });
  waiting = null;
}

/** A test, else the one now running, as the list of the tests names it. */
const named = ([, ...titles]: string[] = currentTestInfo().titlePath): Titled => ({ title: titles[titles.length - 1], suite: titles.slice(0, -1).join(' ') });
/** Another one that the person chose comes after it. */
const hasNext = (): boolean => wanted[wanted.length - 1] !== JSON.stringify(named());
/** How a test skips itself: Playwright cleans up after it, and goes on with the next one. */
function passedBy(): unknown {
  try {
    return modifier.call(currentTestInfo(), 'skip', []);
  } catch (e) {
    return e;
  }
}

/**
 * The test has nothing left to do but clean up. The last chosen one waits with that until the person leaves it; the ones before
 * it only as long as after any other action, unless the person pauses there.
 */
let holding: Promise<void> | null = null;
const hold = (): Promise<void> => (holding ??= standStill());
async function standStill(): Promise<void> {
  await isSetUp;
  const next = hasNext();
  const ended = howItEnded();
  tellAddress(watched);
  const over = (stays: boolean): void => tell({ t: 'over', ...named(), count, next, stays, ...ended });
  let stays = !next;
  over(stays);
  if (!stays && ended.result) { // one that skipped itself has nothing to show
    for (const from = Date.now(); !pausing && !isLeaving() && Date.now() - from < pace; ) await new Promise((resolve) => setTimeout(resolve, 40));
    if (pausing && !isLeaving()) over((stays = true));
  }
  pausing = false;
  if (stays && !isLeaving()) {
    await new Promise<void>((go) => (waiting = { call: null, next, go, stop: () => go() }));
    waiting = null;
  }
  if (next && !isLeaving()) tell({ t: 'onward' });
}

/** Playwright's own result, and the errors as its report prints them: with the lines of code they are about. */
function howItEnded(): { result: string; error: string } {
  const { status, expectedStatus, errors } = currentTestInfo();
  const inWords = (error: any): string => {
    const at = error.stack && prepareErrorStack(error.stack).location;
    const snippet = at && fs.existsSync(at.file) ? `${path.relative(E2E, at.file)}:${at.line}\n\n${codeFrameColumns(fs.readFileSync(at.file, 'utf8'), { start: at })}` : '';
    return plain(formatError({ ...error, snippet }, false).message).split(REPORTING + path.sep).join('');
  };
  return { result: status === 'skipped' ? '' : status === expectedStatus ? 'passed' : 'failed', error: errors.map(inWords).join('\n\n') };
}

/** An Agora that did not start is told by the first step of each test, not by the preparation. */
const agoraFailed = (): boolean => !!require('../helpers/fluent-tester-agora').AgoraFile.readState()?.error;

/** The preparation is done, and the first test comes next. Gone through by the person, it ends here like a test does. */
function prepared(error: unknown): void {
  back = used = anew = thorough = false;
  if (throughPreparation) [throughPreparation, count, stepNow, mode] = [false, 0, '', mode === 'end' ? 'action' : mode];
  tell({ t: 'began', failed: !!error || agoraFailed() });
}

/** The Agora of the open file (AgoraFile), once it is set up. */
let agora: any = null;
/**
 * It stays up for whatever test comes next. Playwright's own way for the tests after a failed one is that the next
 * process takes it over, with a browser of its own. The same is done here when the way goes back; what the tests before
 * have left there is then emptied too, as at the start of the file.
 */
function keepTheAgora(): void {
  const helper = require('../helpers/chat-capture-helper');
  const { AgoraFile, AgoraStart } = require('../helpers/fluent-tester-agora');
  const { isFilesLastTest, prototype: { setUp } } = AgoraFile;
  const { connect } = AgoraStart;
  const { configureAiProvider } = helper;
  /** Its AI accounts and the agents' models. To set them again by hand is most of the time that a take-over needs. */
  const settings = async (page: any): Promise<string> => (await Promise.all(['providers', 'agents', 'auto-compact']
    .map(async (of) => (await page.request.get(`${helper.AGORA_BASE_URL}/api/llm-lc/${of}`)).text()))).join('\n');
  let atTheStart = '';
  helper.configureAiProvider = async (page: any, ...how: unknown[]) => {
    if (!atTheStart || (await settings(page)) !== atTheStart) await configureAiProvider(page, ...how);
  };
  AgoraFile.isFilesLastTest = () => isLeaving() && isFilesLastTest();
  AgoraFile.prototype.setUp = function (browser: unknown) {
    agora = this;
    return setUp.call(this, browser);
  };
  AgoraStart.connect = async (fresh: boolean, needs: unknown) => {
    if (anew) {
      await agora.own.tearDown?.(agora.firstPage);
      await agora.own.setUp?.(agora.firstPage);
    }
    const run = await connect(fresh || anew, needs);
    atTheStart ||= await settings(run.page);
    return run;
  };
}

/** After a test that passed only the browser on the Agora is a new one: the rest of what is prepared is as it was. */
async function takeTheAgoraOver(): Promise<void> {
  const { AgoraStart } = require('../helpers/fluent-tester-agora');
  const { run, book, own } = agora;
  Object.assign(agora, { run: null, failure: null });
  await AgoraStart.leave(run).catch((e: Error) => console.error(e));
  await AgoraStart.takeOver(book, own.needs).then((again: unknown) => (agora.run = again), (e: Error) => (agora.failure = e)); // each test tells it
}

/** A wait that started beside a paused action ("Publish, and the answer that follows") does not run out meanwhile. */
Waiter.prototype.rejectOnTimeout = function (timeout: number, message: string) {
  if (!timeout) return;
  let left = timeout;
  let timer: NodeJS.Timeout;
  let give: (e: Error) => void = () => {};
  const late = new Promise<never>((_, reject) => {
    underWay.add((give = reject));
    timer = setInterval(() => {
      if (!waiting && !resting) left -= 250;
      if (left <= 0) reject(new TimeoutError(message));
    }, 250);
  });
  this._rejectOn(late, () => {
    clearInterval(timer);
    underWay.delete(give);
  });
};

/** So many pixels of the picture, in each direction, are one of the page: a person's screen has more than one too. */
let density = 1.5;
const launch = BrowserType.prototype.launch;
BrowserType.prototype.launch = async function (options: any = {}) {
  await isSetUp;
  beginFilm();
  density = filmed ? 1 : 1.5; // in a sharper browser the letters have other places than on the screenshots of a release
  // no window on a server, the scroll bars a person sees, and letters as sharp as on their screen
  const args = [...(options.args ?? []), ...(filmed ? [] : [`--force-device-scale-factor=${density}`])];
  return launch.call(this, { ...options, args, headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
};

// Checks say how they went, and a test.step says its own name.
const addStep = TestInfoImpl.prototype._addStep;
TestInfoImpl.prototype._addStep = function (data: any, parent: any) {
  const step = addStep.call(this, data, parent);
  const { complete } = step;
  if (data.title === 'Before Hooks') {
    [holding, count, stepNow] = [null, 0, ''];
    stopTheLastTour();
    recorded = '';
    tell({ t: 'test', ...named() });
  }
  if (data.category === 'test.step') namedSteps.push({ id: step.stepId, title: data.title });
  step.complete = (result: any) => {
    const again = !!step.endWallTime; // with its error first, then once more
    complete(result);
    if (again) return;
    if (data.title === 'Before Hooks') prepared(result.error);
    // the end of the test was told before this: a clean-up that fails makes it a failed one
    if (data.title === 'After Hooks' && result.error && mode !== 'leave') tell({ t: 'cleaned', ...named(), ...howItEnded() });
    if (data.category === 'test.step') namedSteps.splice(namedSteps.findIndex((s) => s.id === step.stepId), 1);
    if (data.category === 'expect' && !tool.getStore()) tell({ t: 'check', ok: !result.error, title: plain(data.title), message: plain(result.error?.message) });
  };
  return step;
};

// "Only in the desktop app": a test that skips itself says why.
const modifier = TestInfoImpl.prototype._modifier;
TestInfoImpl.prototype._modifier = function (type: string, args: [unknown?, string?]) {
  if (type === 'skip' && (!args.length || args[0])) tell({ t: 'skipped', reason: args[1] || 'The test skips itself.' });
  return modifier.call(this, type, args);
};

// The end of the test itself, before anything is closed: its last screen stays for the person.
const runAsStep = TestInfoImpl.prototype._runAsStep;
TestInfoImpl.prototype._runAsStep = async function (data: any, does: any) {
  if (data.title !== 'After Hooks') return runAsStep.call(this, data, does);
  // one that skips itself, alone, ends here: the page then says why
  if (!passing && !isLeaving() && (wanted.length > 1 || howItEnded().result)) await hold();
  await cleanUpNow();
  if (thorough) worker._isStopped = true; // how Playwright knows that it has to clean up completely
  const result = await runAsStep.call(this, data, does);
  if (isLeaving() && JSON.stringify(named()) !== process.env.STEP_THROUGH_LAST) {
    tell({ t: 'left' }); // the server ends Playwright now, or it would go on with the tests that are left
    await new Promise(() => {});
  }
  return result;
};

/** What runs the tests of this process. */
let worker: any = null;
const runTest = WorkerMain.prototype._runTest;
const isWanted = (test: any): boolean => wanted.includes(JSON.stringify(named(test.titlePath())));
WorkerMain.prototype._runTest = async function (test: any, retry: number) {
  worker = this;
  await isSetUp;
  const tests = testsWith(test);
  const here = tests.indexOf(test);
  // Playwright goes on to the next one after this; the way back to one before it, and to here again, is made here
  for (let at = here; at <= here; at = back ? tests.findIndex(isWanted) : at + 1) {
    back = false;
    worker._isStopped ||= isLeaving();
    passing = !isWanted(tests[at]);
    const annotations = tests[at]._staticAnnotations;
    if (passing) tests[at]._staticAnnotations = [...annotations, { type: 'skip' }]; // like test.skip(): what it needs is not even prepared
    await runTest.call(this, tests[at], retry, tests[at + 1]);
    tests[at]._staticAnnotations = annotations;
    // cleaned up completely, after one that failed for example: Playwright would go on in another process
    const goesOn = !isLeaving() && !worker._skipRemainingTestsInSuite && !worker._fatalErrors.length;
    if (goesOn && worker._didRunFullCleanup) worker._isStopped = worker._didRunFullCleanup = false;
  }
};
/** What the tests of a group share stays when the way goes back in it. */
const runAfterAll = WorkerMain.prototype._runAfterAllHooksForSuite;
WorkerMain.prototype._runAfterAllHooksForSuite = async function (suite: any, info: any) {
  return back && !thorough ? undefined : runAfterAll.call(this, suite, info);
};
const runBeforeAll = WorkerMain.prototype._runBeforeAllHooksForSuite;
WorkerMain.prototype._runBeforeAllHooksForSuite = async function (suite: any, info: any) {
  if (anew && !thorough && this._activeSuites.has(suite)) await takeTheAgoraOver().finally(() => (anew = false));
  return runBeforeAll.call(this, suite, info);
};

/** All tests of its file, in their order. */
function testsWith(test: any): any[] {
  let suite = test.parent;
  while (suite.parent) suite = suite.parent;
  return suite.allTests();
}

/** From the test that is over, or left midway, or has not begun, to one that the person chose. */
function turnTo(tests: Titled[], leftMidway: boolean): void {
  want(tests);
  const now = (currentTestInfo() as any)._test;
  const all = testsWith(now);
  const next = all.find(isWanted);
  back = all.indexOf(next) <= all.indexOf(now);
  anew = leftMidway || (back && used);
  thorough = leftMidway || (back && next.parent !== now.parent) || (anew && !(agora?.run && howItEnded().result === 'passed'));
}

const plain = (text: unknown): string => String(text ?? '').replace(/\u001b\[[0-9;]*m/g, '').trim();

// ── Which step of the test this is ───────────────────────────────────────────

const sources = new Map<string, string[]>();
function linesOf(file: string): string[] {
  if (!sources.has(file)) sources.set(file, fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n') : []);
  return sources.get(file)!;
}

/**
 * The chained steps of a FluentTester (`.click('#save').waitOnElement…`) are only written down when the test calls them,
 * and done together at its `await`: each one keeps the way from the test's line to it.
 */
const asked = new AsyncLocalStorage<Frame[]>();

function rememberWhoAsks(tester: any): void {
  for (const name of Object.getOwnPropertyNames(tester.prototype)) {
    const { value: does } = Object.getOwnPropertyDescriptor(tester.prototype, name)!;
    if (typeof does !== 'function' || /^(constructor|then|lastError|executeActions|do[A-Z]\w*)$/.test(name)) continue;
    tester.prototype[name] = function (...args: any[]) {
      const known = this.actions.length;
      const result = does.apply(this, args);
      if (this.actions.length > known) {
        const [here, ...callers] = captureLibraryStackTrace().frames as Frame[];
        const way: Frame[] = [{ ...here, function: `${tester.name}.${name}` }, ...callers, ...(asked.getStore() ?? [])];
        for (let i = known; i < this.actions.length; i++) {
          const act = this.actions[i];
          if (act.known) continue;
          this.actions[i] = Object.assign(() => asked.run(way, act), { known: true });
        }
      }
      return result;
    };
  }
}

function withTheLineThatAsked(frames: Frame[]): Frame[] {
  const way = asked.getStore();
  if (!way) return frames;
  const queue = frames.findIndex((f) => /\bexecuteActions$/.test(f.function ?? ''));
  return [...(queue < 0 ? frames : frames.slice(0, queue)), ...way];
}

/** The innermost line of the test itself that led here: not a helper's, not the block around the whole test. */
function lineInTheTest(frames: Frame[]): Frame | undefined {
  const { file, line } = currentTestInfo();
  const to = lastLineOfTest(linesOf(file), line);
  return frames.find((f) => f.file === file && f.line >= line && f.line <= to);
}

/** The line of the preparation: the innermost one that says what to do, not how a FluentTester does it. */
function lineInThePreparation(frames: Frame[]): Frame | undefined {
  return frames.find((f) => f.file.startsWith(E2E + path.sep) && !f.file.startsWith(__dirname + path.sep)
    && !/[\\/]fluent-tester\.ts$/.test(f.file) && !/^(async )?FluentTester/.test(f.function ?? ''));
}

/** The line of the test, then the helpers it went through. */
function placesOf(frames: Frame[], at?: Frame): Place[] {
  const within = (folder: string, file: string): boolean => file.startsWith(folder + path.sep);
  return frames.slice(0, at ? frames.indexOf(at) + 1 : undefined)
    .filter((f) => within(E2E, f.file) && !within(__dirname, f.file))
    .map((f) => ({ file: path.relative(E2E, f.file), line: f.line }))
    .filter((place, index, all) => place.file !== all[index - 1]?.file || place.line !== all[index - 1]?.line)
    .reverse();
}

/** What the line at `at` calls: the outermost function on the way from it to the browser. */
function calledAt(frames: Frame[], at: Frame | undefined, playwright: Called): Called {
  const isKnown = (f: Frame): boolean => !!f.function && !f.function.includes('<') && f.file.startsWith(E2E + path.sep)
    && (!f.file.startsWith(__dirname + path.sep) || /^FluentTester/.test(f.function)); // the ones rememberWhoAsks named
  const called = frames.slice(0, at ? frames.indexOf(at) : undefined).reverse().find(isKnown);
  if (!called) return playwright;
  const names = called.function!.replace(/^(async|new) /, '').split('.');
  const by = /^FluentTester/.test(names[0]) ? `Helper Function (${names[0]})` : 'Helper Function';
  return { by, code: `${names[names.length - 1]}()` };
}

/** What is written at a line: a call that goes on over more lines, as one. */
function codeAt(lines: string[], line: number): string {
  let code = '';
  for (const next of lines.slice(line - 1, line + 40)) {
    code += ` ${next.replace(/(^|\s)\/\/.*$/, '').trim()}`;
    if ((code.match(/[([{]/g) ?? []).length <= (code.match(/[)\]}]/g) ?? []).length) break;
  }
  return cut(code.trim().replace(/^(await |\.)/, '').replace(/([([]) +/g, '$1').replace(/,? +([)\]])/g, '$1').replace(/[;,]$/, ''), 160);
}

function stepOf(frames: Frame[], callsNow: Called): Step {
  const at = isPreparing() ? lineInThePreparation(frames) : lineInTheTest(frames);
  // the preparation is at a line of a helper: how it got there is worth seeing too
  const places = placesOf(frames, isPreparing() ? undefined : at);
  const own = isPreparing() && at ? places.map((p) => `${p.file}:${p.line}`).lastIndexOf(`${path.relative(E2E, at.file)}:${at.line}`) : 0;
  // a recipe's step is done by what the recipe's runner calls for it
  const doStep = recipeNow.steps.length ? frames.find((f) => /\bdoStep$/.test(f.function ?? '')) : undefined;
  const calls = { lineCalls: calledAt(frames, doStep ?? at, callsNow), callsNow };
  const said = (key: string) => ({ key, begun: key === stepNow, code: at ? codeAt(linesOf(at.file), at.line) : '' });
  if (namedSteps.length) return { ...said(namedSteps.map((s) => s.id).join('/')), title: namedSteps.map((s) => s.title).join(' › '), places, own: 0, ...calls };
  if (recipeNow.steps.length && frames.some((f) => /recipe-runner\.ts$/.test(f.file))) {
    // a recipe is what this test is about: its line in the spec is the same for all of it
    const written = recipeNow.places[recipeNow.index];
    if (written) places.splice(1, 0, written);
    return { ...said(`recipe ${recipeNow.index}`), title: recipeText(recipeNow.steps[recipeNow.index]), places, own: written ? 1 : 0, ...calls };
  }
  return { ...said(`${at?.file}:${at?.line}`), title: '', places, own: Math.max(0, own), ...calls };
}

const RECIPE_WORDS: Record<string, (s: any) => string> = {
  filters: () => 'Set up the filters',
  addElement: (s) => `Add a ${s.element}`,
  pickTable: (s) => `Add a widget on ${s.table}`,
  pickCube: (s) => `Add a widget on the cube ${s.cubeId}`,
  visualQuery: () => 'Build its query',
  cubeFields: () => 'Pick its fields',
  viewersPick: () => 'Put the cube itself on the dashboard',
  sql: () => 'Write its SQL',
  script: () => 'Write its script',
  visualizeAs: (s) => `Show it as ${s.widget}`,
  displayConfig: () => 'Set how it looks',
  layout: () => 'Put the widgets in their places',
  publish: () => 'Publish',
};
const recipeText = (step: any): string => (step ? (RECIPE_WORDS[step.kind]?.(step) ?? step.kind) : '');

// ── Saying in words what comes next ──────────────────────────────────────────

const cut = (text: unknown, max = 70): string => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};
const quoted = (text: unknown, max?: number): string => `“${cut(text, max)}”`;

function callOf(object: any, method: string, params: any, frames: Frame[]): Call {
  let owner = object;
  while (owner && owner._type !== 'Page' && owner._type !== 'Frame') owner = owner._parent;
  const frame = owner?._type === 'Frame' ? owner : owner?.mainFrame?.();
  return { page: owner?._type === 'Page' ? owner : frame?._page, frame, handle: object._type === 'ElementHandle' ? object : null, method, params: params ?? {}, frames };
}

async function elementOf(call: Call): Promise<any> {
  if (call.handle) return call.handle;
  if (call.params.selector) return call.frame.$(call.params.selector).catch(() => null);
  return null;
}

/** How a person would name an element: the words on it, or beside it. */
const nameInPage = (el: Element): string => {
  const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const field = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || (el as HTMLElement).isContentEditable;
  const label = (el as HTMLInputElement).labels?.[0]?.innerText;
  const by = el.getAttribute('aria-labelledby');
  const words = field ? '' : ((el as HTMLElement).innerText ?? '').split('\n').find((line) => line.trim());
  return clean(el.getAttribute('aria-label')) || clean(by && document.getElementById(by)?.innerText) || clean(label)
    || clean(words) || clean(el.getAttribute('title'));
};

async function actionText(call: Call): Promise<string> {
  const { method, params } = call;
  const element = await elementOf(call);
  const named = element ? await element.evaluate(nameInPage).catch(() => null) : null;
  const it = named ? quoted(named, 50) : selectorText(params.selector);
  switch (method) {
    case 'click': return `Click ${it}`;
    case 'dblclick': return `Double-click ${it}`;
    case 'tap': return `Tap ${it}`;
    case 'hover': return `Hover over ${it}`;
    case 'focus': return `Go to ${it}`;
    case 'check': return `Tick ${it}`;
    case 'uncheck': return `Untick ${it}`;
    case 'fill': return params.value ? `Type ${quoted(params.value)} in ${it}` : `Empty ${it}`;
    case 'type': return `Type ${quoted(params.text)} in ${it}`;
    case 'press': return `Press ${params.key} in ${it}`;
    case 'selectOption': return `Choose ${quoted(await optionText(element, params))} in ${it}`;
    case 'setInputFiles': return `Pick a file for ${it}`;
    case 'dispatchEvent': return `Send “${params.type}” to ${it}`;
    case 'dragAndDrop': return `Drag ${cut(params.source, 40)} onto ${cut(params.target, 40)}`;
    case 'goto': return `Open ${params.url.replace(/^https?:\/\/localhost:\d+/, '') || '/'}`;
    case 'goBack': return 'Go back';
    case 'goForward': return 'Go forward';
    case 'reload': return 'Reload the page';
    case 'keyboardInsertText':
    case 'keyboardType': return `Type ${quoted(params.text, 110)}`;
    case 'keyboardPress': return `Press ${params.key.replace('Control+', 'Ctrl+').replace(/\+([a-z])$/, (k: string) => k.toUpperCase())}`;
    case 'mouseWheel': return 'Turn the mouse wheel';
    case 'mouseDown': return 'Press the mouse here and drag';
    case 'mouseClick': return 'Click here';
    default: return method;
  }
}

/** The action as it would be written in Playwright: `page.hover('#topMenuBurst')`, `locator('#btnSave').first().click()`. */
function playwrightCall(apiName: string, method: string, params: any): string {
  const [object, name] = apiName.split('.');
  const text = (value: unknown): string => `'${cut(value, 60).replace(/'/g, "\\'")}'`;
  const values: Record<string, unknown[]> = {
    fill: [params.value], type: [params.text], press: [params.key], dispatchEvent: [params.type], goto: [params.url],
    dragAndDrop: [params.source, params.target], keyboardInsertText: [params.text], keyboardType: [params.text], keyboardPress: [params.key],
    selectOption: (params.options ?? []).map((o: any) => o.valueOrLabel ?? o.label ?? o.value ?? o.index),
  };
  const said = method === 'mouseClick' ? [params.x, params.y] : (values[method] ?? []).map(text);
  if (!params.selector) return `${apiName}(${said.join(', ')})`;
  if (object === 'locator') return `${asLocator('javascript', params.selector)}.${name}(${said.join(', ')})`;
  return `${apiName}(${[text(params.selector), ...said].join(', ')})`;
}

/** `[id="btnTable-Orders"]` reads as `#btnTable-Orders`. */
const selectorText = (selector?: string): string => cut(selector ?? 'it', 70).replace(/^\[id="([^"]+)"\]$/, '#$1');

async function optionText(select: any, params: any): Promise<string> {
  const wanted = (params.options ?? []).map((o: any) => o.valueOrLabel ?? o.label ?? o.value ?? `number ${o.index + 1}`);
  const shown = select ? await select.evaluate((el: HTMLSelectElement, values: string[]) =>
    values.map((v) => Array.from(el.options ?? []).find((o) => o.value === v || o.label === v)?.label ?? v), wanted).catch(() => wanted) : wanted;
  return shown.join(', ');
}

function waitText(method: string, params: any): string {
  if (method === 'waitForTimeout') return params.timeout >= 1000 ? `The test waits ${Math.round(params.timeout / 100) / 10} s` : '';
  if (method === 'waitForSelector') return `The test waits for ${selectorText(params.selector)}`;
  if (method === 'expect') return `The test checks ${selectorText(params.selector)}`;
  if (method === 'waitForFunction') return 'The test waits for the page';
  return '';
}

// ── The camera ───────────────────────────────────────────────────────────────

/** Where the recorder of the website's tours (tour-shots.ts) is to put them; '': the camera is off. It counts from the next browser that is started. */
let filmTo = '';
function beginFilm(): void {
  filmed = !!filmTo;
  if (filmed) process.env.E2E_JSON_REPORT = filmTo;
  else delete process.env.E2E_JSON_REPORT;
}
let stopTheLastTour: () => void = () => {};
/** The title of the dashboard that is being recorded, until it is published and checked. */
let recorded = '';

/** With the camera on a test is recorded as in a release, by the same recorder. The page hears when it begins, and of every stop that has its pictures. */
function tellTours(): void {
  const recorder = require('../helpers/dashboard-demos/tour-shots');
  const { createTourShots } = recorder;
  stopTheLastTour = recorder.stopListening;
  recorder.createTourShots = async (page: any, recipe: any, toured: { name: string; title: string }) => {
    const folder = path.join(path.dirname(process.env.E2E_JSON_REPORT!), 'tours', toured.name);
    const tellIt = (): void => tell({ t: 'tour', name: toured.name, dashboard: toured.title, isReady: fs.existsSync(folder) });
    fs.rmSync(folder, { recursive: true, force: true });
    tellIt();
    recorded = toured.title;
    await assertIsFree();
    const shots = await createTourShots(page, recipe, toured, tellIt);
    const finish = async (published: unknown): Promise<void> => {
      try {
        await shots.finish(published);
      } finally {
        recorded = '';
        tellIt();
      }
    };
    return { ...shots, finish };
  };
}

/** Recorded, a test publishes under the name of the real dashboard: one that a person has published under it here would be replaced, and then deleted. */
async function assertIsFree(): Promise<void> {
  const reports = (await (await fetch('http://localhost:9090/api/reports')).json()) as Array<{ folderName: string }>;
  const address = recorded.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); // as CanvasExportService makes it
  if (!reports.some(({ folderName }) => folderName === address)) return;
  throw new Error(`There is a published dashboard “${recorded}” on this DataPallas already. With Take Screenshots on, this test publishes its own under the same name and deletes it at the end: the one that is there would be lost. It was left as it is. Give that one another name, or switch Take Screenshots off.`);
}

// ── The live picture ─────────────────────────────────────────────────────────

let watched: any = null;
let cdp: any = null;

async function watch(page: any): Promise<void> {
  if (page === watched || page.isClosed()) return;
  watched = page;
  hand = Promise.resolve(); // what it was doing on the last page may never end
  await cdp?.detach().catch(() => {});
  const session = (cdp = await page.context().newCDPSession(page));
  session.on('Page.screencastFrame', (frame: any) => tool.run(true, () => {
    const picture = Buffer.from(frame.data, 'base64');
    picture[13] = 1; // where a JPEG says how dense it is, in dots per inch: the page that shows it reads it there
    for (const at of [14, 16]) picture.writeUInt16BE(96 * density, at);
    tell({ t: 'frame', data: picture.toString('base64') });
    setTimeout(() => session.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {}), 40);
  }));
  await showAllOfIt();
  await session.send('Page.startScreencast', { format: 'jpeg', quality: 80 });
}

/** The screen, one pixel for each of the page's. */
async function screen(): Promise<string> {
  const size = watched.viewportSize();
  const { cssVisualViewport: { pageX: x, pageY: y } } = await cdp.send('Page.getLayoutMetrics');
  return (await cdp.send('Page.captureScreenshot', { format: 'png', ...(size && { clip: { x, y, ...size, scale: 1 / density } }) })).data;
}

/** The browser counts its own bar into the height of its window, and the page's last pixels were cut: make up for it. */
async function showAllOfIt(): Promise<void> {
  const page = watched.viewportSize();
  if (!page) return;
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const missing = page.height - Math.round(Buffer.from(data, 'base64').readUInt32BE(20) / density); // a PNG says its height there
  if (!missing) return;
  const { windowId, bounds } = await cdp.send('Browser.getWindowForTarget');
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: page.width, height: bounds.height + missing } });
}

// ── What the person asks for ─────────────────────────────────────────────────

/** What the person's own mouse and keys do on the page, strictly one after another: a release never overtakes its press. */
let hand: Promise<unknown> = Promise.resolve();
const byHand = (act: () => Promise<unknown> | undefined): Promise<unknown> => (hand = hand.catch(() => {}).then(act));

async function onOrder(order: any): Promise<void> {
  try {
    if (order.t === 'setUp') {
      [pace, throughPreparation, filmTo] = [order.pace, order.preparation, order.film];
      want(order.tests);
      if (mode !== 'leave') mode = order.mode;
      setUp();
    }
    if (order.t === 'leave' || order.mode === 'leave') {
      mode = 'leave';
      if (worker) worker._isStopped = true; // everything of the file is cleaned up with this test, not with its last one
      waiting?.stop(stopped());
      setTimeout(cutOff, STUCK_MS);
    }
    if (order.t === 'setUp' || order.t === 'leave') return;
    if (order.t === 'pause') return void (pausing = !waiting && !isLeaving());
    if (order.t === 'pace') return void (pace = order.ms);
    if (order.t === 'film') return void (filmTo = order.to);
    if (!waiting) return; // the test is at work: only a paused test is touched
    if (order.t === 'choose') want(order.tests);
    if (order.t === 'goTo') {
      if (isEdited()) return tell({ t: 'edited' });
      const { call, go, stop } = waiting;
      // the camera has changed the window already, or needs another browser
      turnTo(order.tests, (!!call && (count > 1 || filmed)) || filmed !== !!filmTo);
      mode = order.mode;
      waiting = null;
      passing = !!call; // what is left of it is not done any more
      return void (call ? stop(passedBy() as Error) : go());
    }
    if (['shot', 'probe', 'mouse', 'key', 'option'].includes(order.t) && (!watched || watched.isClosed())) return;
    if (order.t === 'next' || order.t === 'step' || order.t === 'run') {
      await hand.catch(() => {});
      if (!waiting?.call && !waiting?.next) return;
      mode = order.t === 'step' ? 'step' : order.t === 'run' ? 'end' : 'action';
      waiting.go();
    } else if (order.t === 'shot') tell({ ...order, data: await screen() });
    else if (order.t === 'probe') tell({ ...order, ...(await watched.evaluate(elementsAt, { x: order.x, y: order.y })) });
    else if (order.t === 'mouse') await byHand(() => mouse(order));
    else if (order.t === 'key') await byHand(() => watched.keyboard[order.down ? 'down' : 'up'](order.key));
    else if (order.t === 'option') await byHand(() => openList?.selectOption({ index: order.index }, { timeout: 5_000 }));
  } catch (e) {
    tell({ t: 'note', text: cut((e as Error).message, 160) });
  }
}

/** Show, without doing it, where the next action happens, if it has a place on the screen. */
async function show(call: Call): Promise<void> {
  const element = (await elementOf(call))
    ?? (/^keyboard/.test(call.method) ? (await call.page.evaluateHandle(focusedInPage)).asElement() : null);
  if (element) {
    await element.scrollIntoViewIfNeeded({ timeout: 3_000 }).catch(() => {});
    const box = await element.boundingBox();
    if (box) return tell({ t: 'show', rect: { x: box.x, y: box.y, w: box.width, h: box.height } });
  }
  if (/^mouse/.test(call.method)) {
    const at = call.method === 'mouseClick' ? call.params : mouseAt;
    tell({ t: 'show', rect: { x: at.x - 14, y: at.y - 14, w: 28, h: 28 }, round: true });
  }
}

const focusedInPage = (): Element | null => {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
};

/**
 * The elements under a point, from the smallest to the largest, each as far as it can be seen. One without an id has an
 * empty one: the thing that is pointed at itself (a button, a text, a box, not the blocks that only lay it out), and a
 * card drawn around an element that has one (the tile of a published dashboard). `name` is what its picture is called.
 */
const elementsAt = ({ x, y }: { x: number; y: number }) => {
  const seen: Array<{ id: string; name: string; rect: { x: number; y: number; w: number; h: number } }> = [];
  let el: Element | null = document.elementFromPoint(x, y);
  while (el?.shadowRoot) {
    const deeper: Element | null = el.shadowRoot.elementFromPoint(x, y);
    if (!deeper || deeper === el) break;
    el = deeper;
  }
  const cursor = el ? getComputedStyle(el).cursor : 'auto';
  const up = (e: Element): Element | null => e.parentElement ?? ((e.getRootNode() as ShadowRoot).host ?? null);
  const drawn = (e: Element): boolean => {
    const look = getComputedStyle(e);
    return look.boxShadow !== 'none' || parseFloat(look.borderTopWidth) > 0 || !/^(transparent|rgba\(.*, 0\))$/.test(look.backgroundColor);
  };
  const isControl = (e: Element): boolean => e.matches('button, a, input, select, textarea, label, summary, [role=button], [role=tab], [role=menuitem], [role=option], [role=switch], [role=checkbox]');
  const isThing = (e: Element): boolean => isControl(e) || drawn(e) || /^(img|svg|canvas|video|iframe|td|th)$/i.test(e.tagName)
    || Array.from(e.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && !!n.textContent!.trim());

  // the words and the icon inside a button are the button; a word in bold is the text it stands in
  let first = el;
  for (let e = el; e && !e.id; e = up(e)) if (isControl(e)) { first = e; break; }
  while (first && !first.id && !isControl(first) && up(first) && (first instanceof SVGElement ? first.tagName !== 'svg' : getComputedStyle(first).display === 'inline')) first = up(first);

  let inside = '';
  for (let e = first; e && e !== document.body && e !== document.documentElement; e = up(e)) {
    const child = e.id ? '' : e.querySelector('[id]')?.id;
    if (!e.id && !(e === first ? isThing(e) : drawn(e) && child)) continue;
    const box = e.getBoundingClientRect();
    let [left, top, right, bottom] = [Math.max(0, box.left), Math.max(0, box.top), Math.min(innerWidth, box.right), Math.min(innerHeight, box.bottom)];
    for (let p = up(e); p && p !== document.documentElement; p = up(p)) {
      const style = getComputedStyle(p);
      const clip = p.getBoundingClientRect();
      if (style.overflowX !== 'visible') [left, right] = [Math.max(left, clip.left), Math.min(right, clip.right)];
      if (style.overflowY !== 'visible') [top, bottom] = [Math.max(top, clip.top), Math.min(bottom, clip.bottom)];
      inside ||= p.id;
    }
    const rect = { x: Math.floor(left), y: Math.floor(top), w: Math.ceil(right) - Math.floor(left), h: Math.ceil(bottom) - Math.floor(top) };
    if (rect.w < 4 || rect.h < 4) continue;
    const last = seen[seen.length - 1];
    if (last && last.rect.x === rect.x && last.rect.y === rect.y && last.rect.w === rect.w && last.rect.h === rect.h) {
      if (last.id || !e.id) continue;
      seen.pop(); // the same place on the screen, and this one has an id
    }
    seen.push({ id: e.id, name: e.id || (child ? `around-${child}` : `in-${inside || 'the-page'}`), rect });
  }
  return { cursor, seen };
};

/** The list the person clicked open. A browser without a window shows no list of its own: the viewer shows it. */
let openList: any = null;

async function mouse(order: any): Promise<void> {
  const at = { x: order.x, y: order.y, modifiers: order.modifiers ?? 0 };
  if (order.kind === 'move') return cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at, buttons: order.buttons ?? 0, button: order.buttons ? 'left' : 'none' });
  if (order.kind === 'wheel') return cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX: order.dx, deltaY: order.dy });
  if (order.kind === 'down') {
    const under = (await watched.evaluateHandle(({ x, y }: { x: number; y: number }) => {
      let el = document.elementFromPoint(x, y);
      while (el?.shadowRoot?.elementFromPoint(x, y) && el.shadowRoot.elementFromPoint(x, y) !== el) el = el.shadowRoot.elementFromPoint(x, y);
      return el;
    }, { x: order.x, y: order.y })).asElement();
    openList = under && (await under.evaluate((el: Element) => el.tagName === 'SELECT' && !(el as HTMLSelectElement).disabled)) ? under : null;
    if (openList) {
      const box = await openList.boundingBox();
      const options = await openList.evaluate((el: HTMLSelectElement) => Array.from(el.options).map((o) => ({ label: o.label, chosen: o.selected, off: o.disabled })));
      return tell({ t: 'options', rect: { x: box.x, y: box.y, w: box.width, h: box.height }, options });
    }
  }
  await cdp.send('Input.dispatchMouseEvent', { type: order.kind === 'down' ? 'mousePressed' : 'mouseReleased', ...at, button: order.button ?? 'left', buttons: order.kind === 'down' ? 1 : 0, clickCount: order.clicks ?? 1 });
  if (order.kind === 'up') {
    const typing = await watched.evaluate(() => {
      let el = document.activeElement;
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
      return !!el && ((/^(INPUT|TEXTAREA)$/.test(el.tagName) && !/^(checkbox|radio|button|range)$/.test((el as HTMLInputElement).type)) || (el as HTMLElement).isContentEditable);
    });
    tell({ t: 'typing', on: typing });
  }
}

if (ON_THE_BENCH) keepTheAgora();
else {
  skipPreparation();
  tellTours();
}
rememberWhoAsks(require('../helpers/fluent-tester').FluentTester);
rememberWhoAsks(require('../helpers/fluent-tester-agora').FluentTesterAgora);
