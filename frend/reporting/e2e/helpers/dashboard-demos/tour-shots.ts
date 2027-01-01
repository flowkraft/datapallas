// ═══════════════════════════════════════════════════════════════════════════════
// tour-shots.ts
// The "Show Me How It's Done" tour of a dashboard: every click of the rebuild, told and photographed while it is done.
//
// `canvas-dashboard-demos.spec.ts` rebuilds a demo in the Canvas and proves it the same as the one that ships. This module listens to that same
// run, where Playwright hands each action to the browser: no helper can go round it, and none has to think of it. Nobody writes the steps of a tour:
// what the test does in the browser is the tour. Whoever follows it gets the same dashboard, and does nothing in vain:
//
//   - each click, choice and text is told in the words that stand on the screen (`tour-words.ts`), and they fit one control only. What has none, or is
//     done in a way this module does not know, stops the run: a tour never leaves out a step;
//   - after each stop it is read what the Canvas keeps of the dashboard now. A stop that changed nothing, or only what a later one changes again,
//     stops the run: a tour has no step that is not needed;
//   - what belongs together (a row of the filter: plus, column, comparison, value) is one stop, told in one line;
//   - a stop is seen in views. A click is shown before it is done, with a ring around what is clicked: so one sees where every menu, list and window
//     comes from. What is typed, chosen or ticked is shown after it is done, with a ring around it: so one sees every value;
//   - a value that is not to be seen on its view stops the run;
//   - what only helps to understand is said in `dashboard-demos/tours/`: a short note that names the stop it belongs to, or the run stops;
//   - the files are written by `finish`, after the checks of the spec: a rebuild that differs from the shipped dashboard leaves no tour;
//   - the steps are the ones in `dashboard-demos/tours/steps/`, or the run stops.
//
// Every e2e run leaves its tours beside its results, in `<its log>-tours/`, the ones of a release too. The docs site takes them from there
// (its scripts/dashboard-tours/make.sh).
//
//   <name>/tour.json          the chapters, their stops and views, and which files make each picture; drawn by the docs site's build-tour.tsx
//   pictures/<hash>.webp      of all tours together, each once: what is new in a picture, not the whole of it, for of one click to the next most
//                             of the window stays as it is
//
// On the step-through page a test is played, not recorded: there nothing here runs and nothing of Playwright is touched, unless the person switches
// "Take Screenshots" on. Then the tour is for that page alone (step-through/screenshots.ts): no docs site takes it from there.
// ═══════════════════════════════════════════════════════════════════════════════
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createHash } from 'crypto';
import * as path from 'path';
import { isDeepStrictEqual } from 'util';

import * as jetpack from 'fs-jetpack';
import { expect, type CDPSession, type Locator, type Page } from '@playwright/test';

import { waitForRbChartsRendered } from '../../utils/docs-screenshot-helper';
import { ALWAYS, TOURS, type InBrief, type Note } from '../../dashboard-demos/tours';
import { notOfTheTest } from '../calls-not-of-the-test';
import { getLastWidgetId, waitForAnswer } from '../explore-data-test-helper';
import { hideCanvasToasts, SHOT_VIEWPORT, type BuildShots } from './build-shots';
import { pad, writesCanvases, type Demo } from './demo-catalog';
import { openPublished, reloadDashboard, waitForChartsIn, watchForErrors } from './published-dashboard-checks';
import type { Recipe, Step } from './recipe';
import { shotsEnabled } from './recipe-runner';
import { begins, factsInPage, fits, isInItsRow, isLeftAlone, isOnOffer, openedInVain, opensAList, placeInWords, saysItself, saysNothing, setsAgain, standsAlready, wordsOf, type Action } from './tour-words';

export interface Box { x: number; y: number; w: number; h: number }

/** One look at the window. */
export interface View {
  /** Its place in `pictures`. */
  picture: number;
  /** What it is about, in the pixels of a window of `SHOT_VIEWPORT`. */
  spot?: Box;
  /** The parts of the spot that stand apart, as the fields ticked in a cube: a ring around each, not one around all. */
  rings?: Box[];
  /** The tab the spot belongs to: the ring is around all of the spot first, then around the tab. */
  tab?: Box;
  /** What goes with it: the widget it changed, or what was clicked to get it. */
  also?: Box;
  /** What the spot is a small part of, to be seen with it. */
  around?: Box;
  /** The mouse goes there, and only then the window is as in the picture; `before`: the picture until then. */
  hover?: Box & { before: number };
  /** Which of the stop's clicks it shows, the last one not included. Without them, it shows what came of the stop. */
  shows?: [number, number];
  /** The spot is to be clicked; without it, what stands there is the result. */
  isClick?: true;
  /** What is clicked or ticked says it itself: "Click **Duplicate**" beside a button Duplicate is one word too many. */
  saysItself?: true;
  /** Why, or what it is, in a few words. */
  note?: string;
}

/** One stop of the tour, as `tour.json` has it. */
export interface Stop {
  /** It explains, and nothing is done: only the tour in brief of the home page has it. */
  isForBrief?: true;
  /** What to do, in the words of the screen: `**Filter +**`, `**status**`, `**is not**`, `**cancelled**`. */
  clicks?: string[];
  /** What to paste. */
  copy?: string;
  views: View[];
}

/** A picture to follow without the tour, for "Step by Step Instructions": everything that is used in it has its ring, on the left, in the middle and on the right. */
export interface Shot {
  note?: string;
  /** In the order they are done. */
  clicks: string[];
  copy?: string;
  picture: number;
  /** `n`: which of the clicks, counted from 1. Without it: what opened the list that one was picked from. */
  rings: Array<Box & { n?: number }>;
}

interface Chapter { title: string; stops: Stop[]; shots?: Shot[] }

/** A control the test has used, and what it was used for. */
interface Use {
  /** Finds it again, for as long as it is there. */
  selector: string;
  chapter: string;
  stop?: Stop;
  /** Which of the stop's clicks. */
  click: number;
  /** It only opens the list the click is made in. */
  isOpener: boolean;
}

/** A file, and where in the window it goes. */
type Part = Box & { src: string };

const PICTURE = { density: 1.5, quality: 80 };
const PUBLIC_ROOT = '/images/docs/dashboard-demos';
const WHOLE: Box = { x: 0, y: 0, w: SHOT_VIEWPORT.width, h: SHOT_VIEWPORT.height };
/** A picture is taken whole again when this much of it is new, or after so many that were not: who jumps into a tour waits for few files. */
const WHOLE_AGAIN = { from: 0.6, after: 25 };
/** Values that stand no farther apart than this are seen together, near enough to read. */
const SEEN_TOGETHER = { w: 560, h: 330 };

interface Edges { left: number; top: number; right: number; bottom: number }

/** Runs in the page: where an element is seen, with its label, and without what is scrolled out of sight. */
const seenInPage = (el: Element): Edges | null => {
  const label = (el as HTMLInputElement).labels?.[0]?.getBoundingClientRect();
  const own = el.getBoundingClientRect();
  const seen = {
    left: Math.min(own.left, label?.left ?? own.left), top: Math.min(own.top, label?.top ?? own.top),
    right: Math.max(own.right, label?.right ?? own.right), bottom: Math.max(own.bottom, label?.bottom ?? own.bottom),
  };
  const within = (box: Edges) => {
    seen.left = Math.max(seen.left, box.left);
    seen.top = Math.max(seen.top, box.top);
    seen.right = Math.min(seen.right, box.right);
    seen.bottom = Math.min(seen.bottom, box.bottom);
  };
  within({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });
  for (let up = el.parentElement; up; up = up.parentElement) {
    if (/auto|scroll|hidden/.test(getComputedStyle(up).overflowY)) within(up.getBoundingClientRect());
  }
  return seen.right > seen.left && seen.bottom > seen.top ? seen : null;
};

/** The room of all of them together, in whole pixels. */
const asBox = (boxes: Edges[]): Box => {
  const [left, top] = [Math.min(...boxes.map((b) => b.left)), Math.min(...boxes.map((b) => b.top))].map(Math.round);
  const [right, bottom] = [Math.max(...boxes.map((b) => b.right)), Math.max(...boxes.map((b) => b.bottom))].map(Math.round);
  return { x: left, y: top, w: right - left, h: bottom - top };
};

/** Runs in the page: where a control is, if a reader sees it: nothing lies over it but the shade of an open window that lets it be read, and it shows. */
const inSightInPage = (selector: string, seenOf: (el: Element) => Edges | null): Edges | null => {
  const el = document.querySelector(selector);
  const seen = el && seenOf(el);
  if (!seen) return null;
  for (let up: Element | null = el; up; up = up.parentElement) if (getComputedStyle(up).opacity === '0') return null;
  const isShade = (one: Element): boolean => {
    const { position, backdropFilter } = getComputedStyle(one);
    return position === 'fixed' && /^(none|blur\(1px\))$/.test(backdropFilter) && one.childElementCount === 0 && one.clientWidth === window.innerWidth && one.clientHeight === window.innerHeight;
  };
  const there = document.elementsFromPoint((seen.left + seen.right) / 2, (seen.top + seen.bottom) / 2).find((one) => !isShade(one));
  if (!there) return null;
  // The corner of a widget is drawn in one element and taken by another, which lies over it.
  const tileOf = (one: Element) => one.closest('[id^="widgetDragHandle-"]');
  const parts = [el, ...Array.from((el as HTMLInputElement).labels ?? [])];
  return parts.some((part) => part.contains(there) || there.contains(part)) || (tileOf(el) && tileOf(el) === tileOf(there)) ? seen : null;
};

/** Runs in the page: an element at the edge of a list that scrolls goes to its middle, where nothing covers it. */
const bringIntoSight = (el: Element): void => {
  const [box, edge] = [el.getBoundingClientRect(), 40];
  for (let up = el.parentElement; up; up = up.parentElement) {
    if (up.scrollHeight <= up.clientHeight || !/auto|scroll/.test(getComputedStyle(up).overflowY)) continue;
    const list = up.getBoundingClientRect();
    if (box.top < list.top + edge || box.bottom > list.bottom - edge) el.scrollIntoView({ block: 'center', inline: 'nearest' });
    return;
  }
};

/** Runs in the page: a long text is seen from its beginning, not from where the typing ended. */
const fromItsStart = (el: Element): void => {
  const text = el.closest('.cm-editor')?.querySelector('.cm-scroller') ?? el;
  text.scrollTop = text.scrollLeft = 0;
};

/** Runs in the page: as much of it as fits into its list or its grid. true: it was not there yet. */
const bringAllOfIt = (el: Element): boolean => {
  const { top } = el.getBoundingClientRect();
  el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  return Math.abs(el.getBoundingClientRect().top - top) > 2;
};

/** Runs in the page: where a field to tick in a cube is, and how much its list shows at a time. null: something else. */
const tickInPage = (el: Element): { top: number; bottom: number; room: number } | null => {
  if (!/^chk-(dim|meas|seg)-/.test(el.id)) return null;
  for (let up = el.parentElement; up; up = up.parentElement) {
    if (up.scrollHeight <= up.clientHeight || !/auto|scroll/.test(getComputedStyle(up).overflowY)) continue;
    const { top, bottom } = el.getBoundingClientRect();
    return { top, bottom, room: up.clientHeight - 60 };
  }
  return null;
};

/** Runs in the page: what is at this height of the window goes to the middle of the list. */
const bringToTheMiddle = (el: Element, height: number): void => {
  for (let up = el.parentElement; up; up = up.parentElement) {
    if (up.scrollHeight <= up.clientHeight || !/auto|scroll/.test(getComputedStyle(up).overflowY)) continue;
    const list = up.getBoundingClientRect();
    up.scrollTop += height - (list.top + list.bottom) / 2;
    return;
  }
};

/** Runs in the page: what comes into sight only when one hovers over it does so too when it has the focus, and a picture may move the mouse off. */
const letItShow = (el: Element): void => {
  if (getComputedStyle(el).opacity === '0') (el as HTMLElement).focus();
};

/** The calls of this file itself are not part of the tour. */
const quietly = <T>(does: () => Promise<T>): Promise<T> => notOfTheTest.run(true, does);
let listening: ((object: any, method: string, params: any) => Promise<void>) | null = null;
/** For the step-through page: the last test was left midway, and the next one goes on in the same process. */
export const stopListening = (): void => void (listening = null);

/** Where Playwright hands a call to the browser every action comes by, however a helper is written. */
function listen(): void {
  const lib = path.join(path.dirname(require.resolve('playwright-core/package.json')), 'lib');
  const { Connection } = require(path.join(lib, 'client/connection.js'));
  if (Connection.prototype.isListenedTo) return;
  const send = Connection.prototype.sendMessageToServer;
  Connection.prototype.isListenedTo = true;
  Connection.prototype.sendMessageToServer = async function (object: any, method: string, params: any, ...rest: any[]) {
    if (listening && !notOfTheTest.getStore()) await quietly(() => listening!(object, method, params));
    return send.call(this, object, method, params, ...rest);
  };
}

/** Runs in the page: nothing blinks. */
const holdStill = () => {
  if (document.getElementById('__still')) return;
  const style = document.createElement('style');
  style.id = '__still';
  style.textContent = '* { caret-color: transparent !important; } .cm-cursor { visibility: hidden !important; }';
  document.head.appendChild(style);
};

const VALUES = new Set(['check', 'fill', 'keyboardInsertText', 'keyboardType', 'selectOption', 'type', 'uncheck']);
const ON_AN_ELEMENT = new Set(['check', 'click', 'dblclick', 'dispatchEvent', 'dragAndDrop', 'fill', 'hover', 'press', 'selectOption', 'setInputFiles', 'tap', 'type', 'uncheck']);
const ON_THE_PAGE = new Set(['keyboardInsertText', 'keyboardPress', 'keyboardType', 'mouseClick', 'mouseDown', 'mouseMove']);
/** These only look, wait or scroll, open a page, or end what `mouseDown` began. */
const ONLY_LOOKS = /^(goto$|waitFor|is[A-Z]|query|expect|evalOn|evaluate|inner|(textC|c)ontent$|title$|get[A-Z]|input|boundingBox|scroll|screenshot|jsonValue|dispose|mouse(Up|Wheel)$|set(Default|Network)|updateSubscription$)/;
/** An `evaluate` that does more than look. */
const DOES_MORE = /\.(click|submit|dispatchEvent|requestSubmit|setItem)\(|\.(value|checked)\s*=[^=]|\bmethod:/;

/** The folder the tours of this run go to. A test that is only played has no results to put them beside. */
const toursDir = (): string | undefined => process.env.E2E_JSON_REPORT?.replace(/playwright\.json$/, 'tours');

/** The dashboard a tour is of. */
export interface Toured {
  /** Its folder, and its notes in `dashboard-demos/tours/`. */
  name: string;
  title: string;
}
export const touredDemo = (demo: Demo, id = demo.id): Toured => ({ name: `${pad(demo.nn)}-${id}`, title: demo.title });

/** Every run records, except the ones that take the still pictures of a docs page. */
export const recordsTours = (): boolean => toursDir() !== undefined && !shotsEnabled();

/** To be made before the canvas is: the tour begins with its first click. With `onStop` it is there after each stop as far as it goes. */
export async function createTourShots(page: Page, recipe: Recipe, { name: folder, title: dashboard }: Toured, onStop?: () => void): Promise<BuildShots> {
  const notes = TOURS[folder];
  const chapterOf = chaptersOf(recipe);
  const chapters: Chapter[] = [];
  const files = new Map<string, Buffer>();
  const pictures: Part[][] = [];
  const pasted: string[] = [];
  /** What the screen has no words for, what is not to be seen, and what was done in vain: told all together at the end, and then there is no tour. */
  const missing: string[] = [];
  /** What each stop has set, value by value, to be looked at again when all is done. */
  const set: Array<{ name: string; values: Map<string, string> }> = [];
  let before: Kept = { values: new Map(), dialog: '' };

  /** What is being done now, told once it is done. */
  let now: { chapter: string; actions: Action[]; clicks: string[]; clicked?: Locator; views: View[]; uses: Use[]; values: { from: number; at: Locator[] } | null; dragged: Set<string> } | null = null;
  /** The recipe step that is on; -1: the canvas is being made. */
  let at = -1;
  let mouse = { x: 0, y: 0 };
  /** How many elements were marked. */
  let told = 0;
  /** The window as it was in the last picture. */
  let last: { png: string; pixels: Uint32Array } | null = null;
  let sinceWhole = 0;
  /** Every control that was used, and of each picture where those of its chapter are, for the ones used until then. */
  const uses: Use[] = [];
  const looks: Array<{ picture: number; until: number; at: Map<Use, Box> }> = [];

  listen();
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const windowBefore = page.viewportSize()!;
  await size();

  /** The window every picture shows, sharper than the screen of the test. */
  async function size(height = SHOT_VIEWPORT.height): Promise<void> {
    await page.setViewportSize({ ...SHOT_VIEWPORT, height });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: SHOT_VIEWPORT.width, height, deviceScaleFactor: PICTURE.density, mobile: false });
  }

  /** A part of the window, where it is on a page that is scrolled. */
  const onPage = async ({ x, y, w, h }: Box, scale: number) => {
    const [left, top] = await page.evaluate(() => [window.scrollX, window.scrollY]);
    return { x: x + left, y: y + top, width: w, height: h, scale };
  };

  /** A part of the window as a file of the tour, by its address on the docs site. */
  async function photograph(box: Box): Promise<string> {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: PICTURE.quality, clip: await onPage(box, 1) });
    const bytes = Buffer.from(data, 'base64');
    // The name goes with the picture: the same one is kept once, and a browser that has the old one asks for the new one.
    const file = `${createHash('sha1').update(bytes).digest('hex').slice(0, 12)}.webp`;
    files.set(file, bytes);
    return `${PUBLIC_ROOT}/pictures/${file}`;
  }

  /** The window at the size it has on the screen, once two looks at it are the same: nothing loads, moves or fades any more. */
  async function still(): Promise<string> {
    await hideCanvasToasts(page);
    await page.evaluate(holdStill);
    const look = async () => (await cdp.send('Page.captureScreenshot', {
      format: 'png', optimizeForSpeed: true, clip: await onPage(WHOLE, 1 / PICTURE.density),
    } as any)).data;
    let seen = await look();
    await expect.poll(async () => { const before = seen; seen = await look(); return seen === before; }, { message: `${recipe.id}: the window never comes to rest`, intervals: [120], timeout: 30_000 }).toBe(true);
    return seen;
  }

  /** The window as it is now, by its place in `pictures`: of what was seen already only what is new is kept. */
  async function picture(isWhole = false): Promise<number> {
    const png = await still();
    if (png === last?.png && !isWhole) return pictures.length - 1;
    const pixels = pixelsOf(png);
    let boxes = last && !isWhole && sinceWhole < WHOLE_AGAIN.after ? whatIsNew(last.pixels, pixels) : [WHOLE];
    if (boxes.reduce((sum, { w, h }) => sum + w * h, 0) > WHOLE_AGAIN.from * WHOLE.w * WHOLE.h) boxes = [WHOLE];
    sinceWhole = boxes[0] === WHOLE ? 0 : sinceWhole + 1;
    last = { png, pixels };
    const parts: Part[] = [];
    for (const box of boxes) parts.push({ ...box, src: await photograph(box) });
    return pictures.push(parts) - 1;
  }

  /** Nothing loads, every chart is painted, and nothing is an error. */
  async function settled(): Promise<void> {
    await page.locator('[id^="widgetLoading-"]').first().waitFor({ state: 'detached', timeout: 60_000 });
    await waitForRbChartsRendered(page, { settleMs: 0 });
    const errors = await page.locator('[id^="widgetError-"]').allTextContents();
    if (errors.length > 0) throw new Error(`${recipe.id}: a widget shows an error: ${errors[0].trim().slice(0, 200)}`);
  }

  async function view(elements: Locator[], more: Partial<View> = {}, besides: Locator[] = [], whole: Locator[] = []): Promise<View> {
    await settled();
    for (const element of await each(elements)) await element.evaluate(letItShow);
    const seen = await picture();
    // Where it is comes last: widgets glide to their place, and after the picture nothing moves any more.
    const [spot, also, around] = [await boxOf(elements), await boxOf(besides), await boxOf(whole)];
    await lookAtUses(seen);
    return { picture: seen, ...(spot ? { spot } : {}), ...(also ? { also } : {}), ...(around ? { around } : {}), ...more };
  }

  /** Where all that was used in this chapter is now. */
  async function lookAtUses(seen: number): Promise<void> {
    const its = uses.filter(({ chapter }) => chapter === uses[uses.length - 1].chapter);
    const boxes: Array<Edges | null> = await page.evaluate(`${JSON.stringify(its.map(({ selector }) => selector))}.map((selector) => (${inSightInPage})(selector, ${seenInPage}))`);
    const at = new Map(its.flatMap((use, i) => (boxes[i] ? [[use, asBox([boxes[i]!])] as const] : [])));
    looks.push({ picture: seen, until: uses.length, at });
  }

  /** Kept with the stop that is on. */
  async function use(element: Locator, chapter: string, click: number, isOpener = false): Promise<void> {
    const { mark, id } = await element.evaluate((el: Element, next: string) => ({ id: el.id, mark: ((el as HTMLElement).dataset.told ??= next) }), String(++told));
    const one: Use = { selector: `[data-told="${mark}"]${id ? `, [id="${id}"]` : ''}`, chapter, click, isOpener };
    uses.push(one);
    now!.uses.push(one);
  }

  function add(chapter: string, stop: Stop): void {
    if (chapters[chapters.length - 1]?.title !== chapter) chapters.push({ title: chapter, stops: [] });
    chapters[chapters.length - 1].stops.push(stop);
    console.log(`[tour] ${chapter}: ${stop.clicks?.join(' → ') ?? stop.views[0].note} (${stop.views.length})`);
    if (onStop) {
      chapters[chapters.length - 1].shots = shotsOf(chapters[chapters.length - 1]);
      write();
      onStop();
    }
  }

  /** The finished dashboard is its `cover`. */
  function write(cover?: { image: string; width: number; height: number }): void {
    for (const [file, bytes] of files) {
      const to = path.join(toursDir()!, 'pictures', file);
      if (!jetpack.exists(to)) jetpack.write(to, bytes);
    }
    const tour = { title: dashboard, window: SHOT_VIEWPORT, cover, pictures, chapters };
    jetpack.write(path.join(toursDir()!, folder, 'tour.json'), JSON.stringify(tour, null, 1) + '\n', { atomic: true });
  }

  function said(action: Action): string {
    try {
      return wordsOf(action);
    } catch (e) {
      missing.push((e as Error).message);
      return '?';
    }
  }

  /** What was typed, chosen or ticked last, as it stands there now. */
  async function showValues(): Promise<void> {
    if (!now?.values) return;
    const { from, at: elements } = now.values;
    now.values = null;
    const newest = elements[elements.length - 1];
    if (await newest.isVisible()) await newest.evaluate(bringIntoSight);
    for (const element of await each(elements)) await element.evaluate(fromItsStart);
    const ticks = elements.length > 1 ? await ticksOf(elements) : undefined;
    if (ticks) await newest.evaluate(bringToTheMiddle, (ticks.top + ticks.bottom) / 2);
    for (const [i, element] of elements.entries()) {
      if (!(await boxOf([element]))) missing.push(`'${now.clicks[from + i] ?? now.clicks[from]}' in '${now.chapter}' is not to be seen once it is done`);
    }
    // Of several ticks the words tell the order; one, with its name beside it, needs none.
    const isPlain = now.clicks.length - from === 1 && now.clicks[from].startsWith('tick ');
    const seen = await view(elements, { shows: [from, now.clicks.length], ...(isPlain ? { saysItself: true } : {}) }, (await openDialog()) ? [] : await newestWidget());
    if (ticks) seen.rings = (await Promise.all(elements.map((one) => boxOf([one])))).filter((box) => box !== undefined);
    now.views.push(seen);
  }

  /** What the Canvas keeps of the dashboard now, and what stands in the window that is open over it. Ctrl+S has it saved at once. */
  async function keptNow(): Promise<Kept> {
    const [asked] = await Promise.all([page.waitForRequest((one) => one.method() === 'PUT' && /\/canvases\/[^/]+$/.test(one.url())), page.keyboard.press('Control+s')]);
    const { name, connectionId, state } = asked.postDataJSON();
    const dialog = await openDialog();
    return { values: valuesOf({ name, connectionId, ...JSON.parse(state) }), dialog: (await dialog?.evaluate(textInPage)) ?? '' };
  }

  async function assertNothingChanged(name: string): Promise<void> {
    const { values } = await keptNow();
    if (!isDeepStrictEqual(values, before.values)) missing.push(`${name} changes the dashboard, and no stop tells it`);
  }

  /** A stop is there because it changes something: what the Canvas keeps, or the window over it, which it opens, fills or closes. */
  async function assertItWasNeeded(name: string): Promise<void> {
    const kept = await keptNow();
    const changed = [...kept.values].filter(([way, value]) => before.values.get(way) !== value);
    const isGone = [...before.values.keys()].some((way) => !kept.values.has(way));
    if (changed.length === 0 && !isGone && kept.dialog === before.dialog) missing.push(`${name} changes nothing`);
    if (!isGone) set.push({ name, values: new Map(changed) });
    before = kept;
  }

  /** The stop that is on is over: its words and its views. */
  async function close(): Promise<void> {
    if (!now) return;
    const { chapter, actions, clicks, clicked, views, dragged, uses: used } = now;
    const done = async (stop: Stop): Promise<void> => {
      await assertItWasNeeded(`'${stop.clicks!.join(' → ')}' in '${chapter}'`);
      for (const one of used) one.stop = stop;
      add(chapter, stop);
    };
    const step = recipe.steps[at];
    if (step?.kind === 'place') {
      now = null;
      if (dragged.size === 0) return; // it came to its place by itself
      const tile = page.locator(`[id="widget-${await getLastWidgetId(page)}"]`);
      return done({ clicks: placeInWords(step.grid, dragged), views: [...views, await view([tile])] });
    }
    await showValues();
    now = null;
    if (clicks.length === 0) return;
    if (openedInVain(actions)) missing.push(`'${clicks[clicks.length - 1]}' in '${chapter}' is opened, and nothing is done there`);
    // After a click one looks at what came of it, where something did: an empty canvas has nothing to show.
    const came = views[views.length - 1]?.isClick ? await whatCameOf(actions) : [];
    if (came.length > 0) {
      const look = () => view(came, {}, clicked ? [clicked] : []);
      const seen = await look();
      // A widget that took another place may have gone out of sight.
      const all = await each(came);
      const isMoved = (await Promise.all(all.map((one) => one.evaluate(bringAllOfIt)))).includes(true);
      // Under the mouse is something else now, which would tell about itself.
      if (isMoved) await page.mouse.move(SHOT_VIEWPORT.width / 2, 1);
      views.push(isMoved ? await look() : seen);
    }
    const [copy, ...more] = actions.flatMap(({ pasted: text }) => text ?? []);
    if (copy) pasted.push(copy);
    if (more.length > 0) missing.push(`'${clicks.join(' → ')}' in '${chapter}' pastes more than one text, and a stop has one to copy`);
    await done({ clicks, ...(copy ? { copy } : {}), views });
  }

  /** What the last click opened or changed. */
  async function whatCameOf(actions: Action[]): Promise<Locator[]> {
    const dialog = await openDialog();
    if (dialog) return [dialog];
    if (actions.some(({ id }) => id === 'btnDoneFilters')) return [filtersOf(page)];
    return newestWidget();
  }

  async function openDialog(): Promise<Locator | undefined> {
    const dialog = page.locator('[role="dialog"]').last();
    return (await dialog.isVisible()) ? dialog : undefined;
  }

  async function newestWidget(): Promise<Locator[]> {
    const newest = await page.locator('#canvasGrid').getAttribute('data-newest-widget-id', { timeout: 1_000 }).catch(() => null);
    return newest ? [page.locator(`[id="widget-${newest}"]`)] : [];
  }

  /** One by one: a locator may stand for many. */
  async function each(elements: Locator[]): Promise<Locator[]> {
    return (await Promise.all(elements.map((some) => some.all()))).flat();
  }

  /** The room some elements take in the window, together. */
  async function boxOf(elements: Locator[]): Promise<Box | undefined> {
    const boxes: Edges[] = [];
    for (const element of await each(elements)) {
      const box = (await element.isVisible()) ? await element.evaluate(seenInPage) : null;
      if (box) boxes.push(box);
    }
    return boxes.length === 0 ? undefined : asBox(boxes);
  }

  async function onCall(object: any, method: string, params: any): Promise<void> {
    // Off the canvas before the end: a step failed, and the test takes its canvas back.
    if (at >= 0 && !/\/explore-data\/[^/]+/.test(page.url())) return;
    if (object._type === 'Page' && ON_THE_PAGE.has(method)) {
      if (method === 'mouseMove') { mouse = params; return; }
      if (method === 'mouseDown') return grabbed();
      return onAction({ do: method, id: '', words: '', label: '', name: '', group: '', value: params.text ?? params.key }, page.locator(':focus').first());
    }
    if (object._type !== 'Frame' || !ON_AN_ELEMENT.has(method)) return assertItOnlyLooks(object._type, method, params);
    const element = page.locator(params.selector).first();
    await element.waitFor({ state: 'attached', timeout: 60_000 });
    const chosen = (params.options ?? []).map((o: any) => o.valueOrLabel ?? o.label ?? o.value);
    // A list that is still being filled: the call itself waits for its option too.
    if (chosen.length > 0) await expect.poll(() => element.evaluate(isOnOffer, chosen), { timeout: 60_000 }).toBe(true);
    const facts = await element.evaluate(factsInPage, chosen);
    // It is found again by a mark, whatever the test looked for it by: the box a filter is named in has another id once the name is typed. An
    // element that was drawn anew since has lost the mark, and has its id.
    const mark = await element.evaluate((el: Element, next: string) => ((el as HTMLElement).dataset.told ??= next), String(++told));
    await onAction({ do: method, ...facts, value: params.value ?? params.text ?? params.key ?? facts.chosen },
      facts.id ? page.locator(`[data-told="${mark}"], [id="${facts.id}"]`).first() : element);
  }

  /** What is not told changes nothing. */
  function assertItOnlyLooks(on: string, method: string, params: any): void {
    const isAsking = on === 'APIRequestContext';
    if (!isAsking && !/^(Page|Frame|ElementHandle|JSHandle)$/.test(on)) return;
    const onlyLooks = isAsking ? method !== 'fetch' || /^(get|head)$/i.test(params?.method ?? 'get')
      : ONLY_LOOKS.test(method) && !DOES_MORE.test(params?.expression ?? '');
    if (!onlyLooks) throw new Error(`${recipe.id}, step ${at + 1}: the tour cannot tell what '${method}' on a ${on} does: ${JSON.stringify(params ?? '').slice(0, 200)}`);
  }

  async function onAction(action: Action, element: Locator): Promise<void> {
    if (isLeftAlone(action)) return;
    const step = recipe.steps[at];
    // The title bar says what a widget is drawn as; which one is meant, its title says.
    if (step?.kind === 'duplicate' && action.id.startsWith('widgetHeader-')) action.words = step.of;
    // A folder of a cube that was opened and shut again did not have the field.
    if (action.id.startsWith('grp-join-') && now?.actions[now.actions.length - 1]?.id === action.id) {
      for (const list of [now.actions, now.clicks, now.views, now.uses, uses]) list.pop();
      return;
    }
    if (now && begins(action, now.actions)) await close();
    now ??= { chapter: at < 0 ? 'A new canvas' : chapterOf[at], actions: [], clicks: [], views: [], uses: [], values: null, dragged: new Set() };
    action.isInItsRow = isInItsRow(action, now.actions);
    // A question that goes away with its answer is seen before it is answered.
    const isValue = VALUES.has(action.do) && !action.isGoneOnceDone && !saysNothing(action);
    if (now.values && !(isValue && (await areSeenTogether([...now.values.at, element])))) await showValues();
    const words = said(action);
    const many = words ? fits(action, words, now.clicks.length === 0) : 1;
    if (many > 1) missing.push(`'${words}' in '${now.chapter}' fits ${many} controls`);
    if (words && standsAlready(action, now.actions)) missing.push(`'${words}' in '${now.chapter}' stands there already`);
    if (words && setsAgain(action, words, now.actions, now.clicks)) missing.push(`'${words}' in '${now.chapter}' sets again what '${now.clicks.join(' → ')}' has set already`);
    if (openedInVain(now.actions, action)) missing.push(`'${now.clicks[now.clicks.length - 1]}' in '${now.chapter}' is opened, and '${words}' comes next`);
    if (words || opensAList(action)) await use(element, now.chapter, now.clicks.length, !words);
    if (isValue) {
      now.values ??= { from: now.clicks.length, at: [] };
      now.values.at.push(element);
    } else if (action.isGoneOnceDone || (/click|tap/i.test(action.do) && (words !== '' || opensAList(action)))) {
      await element.evaluate(bringIntoSight);
      // Where a list is opened, the words are the ones of what is picked in it.
      now.views.push(await view([element], { shows: [now.clicks.length, now.clicks.length + 1], isClick: true, ...(saysItself(action, words) ? { saysItself: true } : {}) }));
      now.clicked = element;
    } else if (!saysNothing(action)) throw new Error(`${recipe.id}: the tour cannot show a '${action.do}' on '${action.id}'`);
    if (words) now.clicks.push(words);
    now.actions.push(action);
  }

  /** From the first to the last of the fields ticked in a cube, and how much of it is seen at a time; undefined: they are not all such. */
  async function ticksOf(elements: Locator[]): Promise<{ top: number; bottom: number; room: number } | undefined> {
    const all = (await Promise.all(elements.map((one) => one.evaluate(tickInPage)))).filter((one) => one !== null);
    if (all.length < elements.length) return undefined;
    return { top: Math.min(...all.map(({ top }) => top)), bottom: Math.max(...all.map(({ bottom }) => bottom)), room: all[0].room };
  }

  async function areSeenTogether(elements: Locator[]): Promise<boolean> {
    // What is counted and what it is split by: together they are the question.
    const ticks = await ticksOf(elements);
    if (ticks) return ticks.bottom - ticks.top <= ticks.room;
    for (const element of elements) if (!(await boxOf([element]))) return false;
    const { w, h } = (await boxOf(elements))!;
    return w <= SEEN_TOGETHER.w && h <= SEEN_TOGETHER.h;
  }

  /** The mouse takes something: the corner of a widget, or its title bar. */
  async function grabbed(): Promise<void> {
    if (recipe.steps[at]?.kind !== 'place') throw new Error(`${recipe.id}, step ${at + 1}: something is dragged that the tour has no words for`);
    now ??= { chapter: chapterOf[at], actions: [], clicks: [], views: [], uses: [], values: null, dragged: new Set() };
    const id = await getLastWidgetId(page);
    const grip = page.locator(`[id="widgetResizeGrip-${id}"]`);
    const box = await grip.boundingBox();
    const isOnIt = box && Math.abs(box.x + box.width / 2 - mouse.x) <= box.width && Math.abs(box.y + box.height / 2 - mouse.y) <= box.height;
    const by = isOnIt ? 'corner' : 'title bar';
    const which = [...now.dragged.add(by)].indexOf(by);
    // On its way here the mouse may have come over a chart, which tells about itself.
    const { x, y } = mouse;
    await page.mouse.move(SHOT_VIEWPORT.width / 2, 1);
    const taken = isOnIt ? grip : page.locator(`[id="widgetHeader-${id}"]`);
    await use(taken, now.chapter, which);
    now.views.push(await view([taken], { shows: [which, which + 1], isClick: true }));
    await page.mouse.move(x, y);
  }

  /**
   * The pictures of a chapter for who builds along: as few as show all of it, and none of the clicks without its ring. Each has as much of what comes
   * next as is seen at once, and what came of it: no picture is there twice, each time with another ring. A click that only opens what the next one is
   * made in is said with that one.
   */
  function shotsOf({ title, stops }: Chapter): Shot[] {
    const its = uses.filter(({ stop }) => stop && stops.includes(stop));
    const until = uses.indexOf(its[its.length - 1]) + 1;
    const wordsOf = ({ stop, click }: Use): string => stop!.clicks![click];
    const isWay = (one: Use): boolean => one.isOpener || IS_WAY.test(wordsOf(one));
    const pastes = (one: Use): boolean => !!one.stop!.copy && /paste/.test(wordsOf(one));
    const noted = new Set<string>();
    const all: Use[] = [];
    const shots: Shot[] = [];
    for (let from = 0; from < its.length;) {
      // The picture with the most of what comes next, and of those the last: it shows what came of it too. One with what is done after that
      // in it is of a later moment: only where there is no other, and then the nearest.
      let best: { look: typeof looks[number]; to: number; isLater: boolean } | undefined;
      for (const look of looks.filter((one) => one.until <= until)) {
        let to = from;
        // One text to copy stands beside a picture, not two.
        const isOneTooMany = (one: Use) => pastes(one) && its.slice(from, to).some((other) => other.stop !== one.stop && pastes(other));
        while (to < its.length && (look.at.has(its[to]) || (isWay(its[to]) && to + 1 < its.length)) && !isOneTooMany(its[to])) to++;
        // What opens a list goes with what is picked in it.
        while (to > from && isWay(its[to - 1]) && (to < its.length || !look.at.has(its[to - 1]))) to--;
        const isLater = to < its.length && look.until > uses.indexOf(its[to]);
        if (to > from && (!best || (!isLater && (best.isLater || to >= best.to)))) best = { look, to, isLater };
      }
      if (!best) throw new Error(`${recipe.id}: '${wordsOf(its[from])}' in '${title}' is on no picture`);
      const { look, to } = best;
      const clicks: string[] = [];
      const rings: Shot['rings'] = [];
      let way = '';
      let note: string | undefined;
      let copy: string | undefined;
      for (const one of its.slice(from, to)) {
        const words = wordsOf(one);
        if (!one.isOpener && !all.some(({ stop, click }) => stop === one.stop && click === one.click)) {
          all.push(one);
          if (IS_WAY.test(words)) way = `${words} → `;
          else {
            clicks.push(way + words);
            way = '';
            note ??= one.stop!.views.find(({ shows, note: said }) => said && !noted.has(said) && shows && shows[0] <= one.click && one.click < shows[1])?.note;
            if (pastes(one)) copy = one.stop!.copy;
          }
        }
        const box = look.at.get(one);
        if (box && !IS_WAY.test(words)) rings.push({ ...box, ...(one.isOpener ? {} : { n: clicks.length }) });
      }
      if (note) noted.add(note);
      shots.push({ ...(note ? { note } : {}), clicks, ...(copy ? { copy } : {}), picture: look.picture, rings });
      from = to;
    }
    const [told, asked] = [all.map(wordsOf).join('\n'), stops.flatMap(({ clicks }) => clicks ?? []).join('\n')];
    if (told !== asked) throw new Error(`${recipe.id}: the pictures of '${title}' tell\n${told}\nand the tour\n${asked}`);
    return shots;
  }

  /** What there is to see, where nothing is done. */
  async function show(chapter: string, note: string, elements: Locator[], { whole = [], tab, hover, isForBrief }: Around = {}): Promise<void> {
    const before = pictures.length - 1;
    const seen = await view(elements, {}, [], whole);
    if (hover) seen.hover = { ...(await boxOf([hover]))!, before };
    if (tab) seen.tab = await boxOf([tab]);
    seen.note = note;
    add(chapter, { ...(isForBrief ? { isForBrief } : {}), views: [seen] });
  }

  const begin = (index: number): void => {
    at = index;
    // A look at the other side of a question is a check of the test and changes nothing; so are the checks after the last step.
    listening = index === recipe.steps.length || recipe.steps[index]?.kind === 'look' ? null : onCall;
  };

  begin(-1);
  const explain = (chapter: string): Tell => (note, elements, around) => show(chapter, note, elements, { ...around, isForBrief: true });

  return {
    enabled: true,
    entries: [],

    async start() {
      await quietly(async () => {
        await page.mouse.move(SHOT_VIEWPORT.width / 2, SHOT_VIEWPORT.height / 2);
        await close();
        if (notes?.inBrief) await whatIsOnTheCanvas(page, explain('A new canvas'));
      });
      begin(0);
    },

    async capture(step: Step, index: number) {
      listening = null;
      await quietly(async () => {
        await close();
        if (step.kind === 'look') await assertNothingChanged(`a look at the other side in '${chapterOf[index]}'`);
        if (step.kind === 'place' && chapterOf[index] === notes?.inBrief?.lookAt) await whatIsOnTheRight(page, notes.inBrief, explain(RIGHT_PANEL));
      });
      begin(index + 1);
    },

    async finish(published) {
      listening = null;
      const watch = watchForErrors(page);
      const cover = await quietly(async () => {
        const body = await openPublished(page, published.reportId);
        await waitForChartsIn(body);
        const height = await page.evaluate(() => document.scrollingElement!.scrollHeight);
        await size(height);
        await waitForRbChartsRendered(page);
        await page.waitForTimeout(500);
        const whole = { image: await photograph({ ...WHOLE, h: height }), width: SHOT_VIEWPORT.width, height };
        await size();
        await show(SEEN_BY_READERS, 'This is what your readers see', []);

        if (notes?.inBrief) await whatReadersDo(body, notes.inBrief, chapterOf, explain(SEEN_BY_READERS));
        await cdp.detach();
        await page.setViewportSize(windowBefore);
        return whole;
      });
      watch.assertNone(`${recipe.id}, published, for its tour`);

      for (const { name, values } of set) {
        const wanted = [...values].filter(([way]) => !/\.generatedSql$/.test(way));
        if (wanted.length > 0 && !wanted.some(([way, value]) => before.values.get(way) === value)) missing.push(`${name} is changed again later: nothing of it is left`);
      }
      if (missing.length > 0) throw new Error(`${recipe.id}: whoever follows the tour is lost, or does something in vain:\n  ${missing.join('\n  ')}`);
      const lost = scriptsOf(recipe).find(({ code }) => !pasted.includes(code));
      if (lost) throw new Error(`${recipe.id}: no stop of the tour pastes the script of '${lost.widget}'`);
      if (notes?.inBrief && !chapters.some(({ title }) => title === RIGHT_PANEL)) throw new Error(`${recipe.id} has no widget '${notes.inBrief.lookAt}' to explain the panel on`);
      annotate(chapters, notes?.says ?? []);
      assertAllIsShown(chapters);
      for (const chapter of chapters) chapter.shots = shotsOf(chapter);

      write(cover);
      const stops = chapters.flatMap((chapter) => chapter.stops);
      const kilobytes = Math.round([...files.values()].reduce((sum, { length }) => sum + length, 0) / 1024);
      console.log(`[tour] ${folder}: ${chapters.length} chapters, ${stops.length} stops, ${stops.flatMap(({ views }) => views).length} views, ${files.size} files, ${kilobytes} KB`);
      assertStepsAreTheSavedOnes(folder, dashboard, chapters);
    },
  };
}

// ── What is where ─────────────────────────────────────────────────────────────

const RIGHT_PANEL = 'The panel on the right';
/** What only opens the thing that comes next. */
const IS_WAY = /^\*\*(New|Untitled) Canvas\*\*/;
const SEEN_BY_READERS = 'What your readers see';

/** The filters above a dashboard, without the empty room beside them. */
const filtersOf = (root: Page | Locator): Locator => root.locator('#parameterBarContainer rb-parameters').locator('label, select, input, button');

interface Around { whole?: Locator[]; tab?: Locator; hover?: Locator; isForBrief?: true }
type Tell = (note: string, elements: Locator[], more?: Around) => Promise<void>;

/** The canvas while there is nothing on it. */
async function whatIsOnTheCanvas(page: Page, tell: Tell): Promise<void> {
  // Where the cubes end and the tables begin.
  await page.locator('#btnToggleTablesGroup').evaluate((heading) => heading.scrollIntoView({ block: 'center' }));
  await tell('On the left, your data: tables, and cubes made from them', [page.locator('#btnLeftTabData').locator('xpath=ancestor::*[.//*[@id="btnAddFromQuery"]][1]')]);
  await tell('In the middle, your dashboard. Still empty', [page.locator('#canvasGridArea')]);
}

/** What a widget can be drawn as and what its two tabs hold, on the widget that was just made. All stays as it is. */
async function whatIsOnTheRight(page: Page, { lookAt, tooMuchFor }: InBrief, tell: Tell): Promise<void> {
  const by = (id: string) => page.locator(`[id="${id}"]`);
  const wasOnDisplay = (await by('btnDisplayTab').getAttribute('aria-pressed')) === 'true';
  await by('btnDataTab').click();
  await waitForAnswer(page);

  const types = by('visualizeAsSection');
  await types.scrollIntoViewIfNeeded();
  await tell('On the right, how to draw it', [types]);
  await tell('The orange dot is the Smart Default: what fits your data best', [types.locator('button > span[aria-hidden="true"]')], { whole: [types] });
  await by(`btnVisualizeAs-${tooMuchFor}`).focus();
  const why = (await types.innerText()).split('\n').map((line) => line.trim()).find((line) => / needs /.test(line) && !line.startsWith('needs'));
  if (!why) throw new Error(`the Canvas gives no reason why '${tooMuchFor}' does not fit '${lookAt}'`);
  await tell(`The greyed out ones do not fit. Hover over them to see why: “${why}”`, [types], { hover: by(`btnVisualizeAs-${tooMuchFor}`) });
  await by(`btnVisualizeAs-${tooMuchFor}`).blur();
  await tell('Want another one? Click it', [types]);

  const question = by('widgetQuestion');
  await tell('Data: what the widget shows', [by('btnDataTab'), question], { tab: by('btnDataTab') });
  await tell('Measures are the numbers', [by('grp-measures'), question.locator('[id^="meas-"]')]);
  await by('grp-main').evaluate((folder) => folder.scrollIntoView({ block: 'center' }));
  await tell('Group by splits them: per channel, per country…', [by('grp-main'), question.locator('[id^="dim-"], [id^="grp-join-"]')]);
  await tell('▽ beside a field keeps only what you want of it', [question.locator('[id^="btnFilter-"]').first()]);
  const sorts = question.locator('[id^="btnOrder-"]').first();
  await sorts.scrollIntoViewIfNeeded();
  await tell('⇅ beside what you ticked sorts by it', [sorts]);
  const finetune = by('btnQueryTab-finetune');
  await finetune.scrollIntoViewIfNeeded();
  await tell('Finetune: the same in SQL, when clicks are not enough', [finetune]);

  await by('btnDisplayTab').click();
  await settle(page);
  await tell('Display: how it looks. Its title, how its numbers are written, and more', [by('btnDisplayTab'), by('widgetSettings')], { tab: by('btnDisplayTab') });
  if (!wasOnDisplay) await by('btnDataTab').click();
}

/** The published dashboard in the hands of its readers. */
async function whatReadersDo(body: Locator, { reader: { country, at, says, looks, then } }: InBrief, chapterOf: string[], tell: Tell): Promise<void> {
  const page = body.page();
  const tileOf = (widget: string) => body.locator('.dashboard-grid > *').nth(widgetsOf(chapterOf).indexOf(widget));
  await body.locator('#country').selectOption(country);
  await tell(says[0], [filtersOf(body)]);
  await reloadDashboard(body);
  await waitForChartsIn(body);
  await tileOf(at).scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await tell(says[1], [tileOf(at)]);
  for (const { at: widget, part, say } of looks) {
    await tileOf(widget).evaluate((el) => el.scrollIntoView({ block: 'start' }));
    const what = part ? tileOf(widget).locator(part) : tileOf(widget);
    await what.waitFor({ timeout: 30_000 });
    await tell(say, [what]);
  }
  await page.evaluate(() => document.scrollingElement!.scrollTo(0, 0));
  await tell(then, []);
}

const settle = (page: Page): Promise<void> => page.waitForTimeout(400);

// ── Chapters, notes and scripts ───────────────────────────────────────────────

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** The chapter each step of a recipe belongs to: what all widgets share, then one per widget, by its title. */
function chaptersOf(recipe: Recipe): string[] {
  const { steps } = recipe;
  const isNew = ({ kind }: Step) => ['addElement', 'pickTable', 'pickCube', 'startQuery', 'duplicate'].includes(kind);
  /** `NetSales`, `Category`: Net Sales by Category. */
  const inWords = ({ measures, dimensions }: { measures: string[]; dimensions: string[] }): string =>
    [measures, dimensions].filter((names) => names.length > 0).map((names) => names.join(', ').replace(/([a-z])([A-Z])/g, '$1 $2')).join(' by ');
  const titleFrom = (from: number): string => {
    const first = steps[from];
    if (first.kind === 'addElement') return first.element === 'divider' ? 'A line between them' : 'The heading';
    let fields = '';
    for (let i = from; i < steps.length && (i === from || !isNew(steps[i])); i++) {
      const step = steps[i];
      if (step.kind === 'displayConfig' && step.config.title) return step.config.title;
      if (step.kind === 'cubeFields') fields = inWords(step.cube);
    }
    // Titled by its data: `w-dd01-kpi-headcount` is Headcount.
    return fields || capital((first as { key: string }).key.replace(/^w-dd\d+-(kpi|gauge|map|chart|table)-(boxplot-)?/, '').replace(/-/g, ' ').replace(/\bsla\b/, 'SLA'));
  };
  let chapter = '';
  return steps.map((step, i) => {
    if (step.kind === 'settings') chapter = 'Settings of the dashboard';
    else if (step.kind === 'filters') chapter = 'Filters for the readers';
    else if (step.kind === 'publish') chapter = 'Publish';
    else if (isNew(step)) chapter = titleFrom(i);
    return chapter;
  });
}

/** The chapters that are a widget, in their order, which is the order of the tiles on the published page. */
const widgetsOf = (chapterOf: string[]): string[] =>
  [...new Set(chapterOf)].filter((title) => !['Settings of the dashboard', 'Filters for the readers', 'Publish'].includes(title));

/** Every SQL query and script of the build. */
function scriptsOf(recipe: Recipe): Array<{ widget: string; code: string }> {
  const chapterOf = chaptersOf(recipe);
  return recipe.steps.flatMap((step, i) => {
    const widget = chapterOf[i];
    if (step.kind === 'sql') return [{ widget, code: step.sql }];
    if (step.kind === 'script') return [{ widget, code: step.script }];
    return step.kind === 'displayConfig' && step.code ? [{ widget, code: step.code }] : [];
  });
}

/** Puts each note beside the click it is about. One of a dashboard's own that finds no such click is out of date. */
function annotate(chapters: Chapter[], says: Note[]): void {
  const isNoted = ({ views }: Stop) => views.some(({ note }) => note);
  const placeOf = (note: Note, isFree: (stop: Stop) => boolean) => {
    for (const stop of chapters.filter(({ title }) => title === (note.in ?? title)).flatMap(({ stops }) => stops).filter(isFree)) {
      const click = stop.views.find(({ shows }) => shows && stop.clicks!.slice(...shows).join(' → ').includes(note.does));
      if (click) return { stop, view: note.came ? stop.views[stop.views.length - 1] : click };
    }
  };
  const lost: string[] = [];
  for (const note of says) {
    const place = placeOf(note, (stop) => !isNoted(stop));
    if (place) place.view.note = note.say;
    else lost.push(`'${note.say}' belongs to a click on '${note.does}' in '${note.in}'`);
  }
  if (lost.length > 0) throw new Error(`notes of the tour whose click is not there:\n  ${lost.join('\n  ')}`);
  // The first stop of a kind has its note once, here or in the dashboard's own.
  const own = new Set(chapters.flatMap(({ stops }) => stops).filter(isNoted));
  for (const note of ALWAYS.filter(({ without }) => !chapters.some(({ title }) => title === without))) {
    const place = placeOf(note, () => true);
    if (place && !own.has(place.stop)) place.view.note ??= note.say;
  }
  // What came of a stop is looked at where there is something to say about it, and each time a widget lands on the canvas. Otherwise the next one
  // shows it as well.
  const lands = (clicks: string[]) => clicks.some((words) => /^(Cubes|Tables): |^(Pull|Drag) its /.test(words));
  for (const { stops } of chapters) for (const stop of stops) if (!isNoted(stop) && stop.clicks && !lands(stop.clicks) && !stop.views[stop.views.length - 1].shows) stop.views.pop();
}

/** Every click and every value of a stop has a view that shows it. */
function assertAllIsShown(chapters: Chapter[]): void {
  const hidden = chapters.flatMap(({ title, stops }) => stops.flatMap(({ clicks = [], views }) =>
    clicks.filter((_, i) => !views.some(({ shows, spot }) => spot && shows && shows[0] <= i && i < shows[1])).map((click) => `'${click}' in '${title}'`)));
  if (hidden.length > 0) throw new Error(`steps of the tour that no view shows:\n  ${hidden.join('\n  ')}`);
}

// ── What a stop does ──────────────────────────────────────────────────────────

/** What the Canvas keeps of a dashboard, each value by its way there, and what stands in the window that is open over it. */
interface Kept { values: Map<string, string>; dialog: string }

/** The values of a saved canvas. What the Canvas marks as its own choice (`_auto_type`) is nothing a person sees or sets. */
function valuesOf(saved: unknown, way = '', values = new Map<string, string>()): Map<string, string> {
  if (typeof saved !== 'object' || saved === null) return values.set(way, JSON.stringify(saved));
  for (const [key, value] of Object.entries(saved)) if (!key.startsWith('_auto_')) valuesOf(value, `${way}.${Array.isArray(saved) ? value?.id ?? key : key}`, values);
  return values;
}

/** Runs in the page: all that a window says, and what is typed, chosen and ticked in it. */
const textInPage = (el: Element): string =>
  JSON.stringify([(el as HTMLElement).innerText, ...Array.from(el.querySelectorAll('input, select, textarea')).map((one) => [(one as HTMLInputElement).value, (one as HTMLInputElement).checked])]);

/** The steps of a tour to read, and to compare. */
const stepsOf = (dashboard: string, chapters: Chapter[]): string => [`# ${dashboard}`, ...chapters.flatMap(({ title, stops }) => [`## ${title}`, ...stops.flatMap(({ clicks, copy, isForBrief, views }) => [
  clicks ? `- ${clicks.join(' → ')}` : isForBrief ? '- (in brief only)' : '-',
  ...(copy ? [`  paste ${createHash('sha1').update(copy).digest('hex').slice(0, 12)}`] : []),
  ...views.flatMap(({ note }) => (note ? [`  says ${note}`] : [])),
])])].join('\n') + '\n';

/** The steps are the ones saved in this file: they change only when it is meant. */
function assertStepsAreTheSavedOnes(folder: string, dashboard: string, chapters: Chapter[]): void {
  const file = path.join(__dirname, '../../dashboard-demos/tours/steps', `${folder}.txt`);
  const now = stepsOf(dashboard, chapters);
  if (writesCanvases) return jetpack.write(file, now);
  const was = jetpack.read(file) ?? '';
  if (was === now) return;
  const not = (some: string, others: string, sign: string) => some.split('\n').filter((line) => !others.split('\n').includes(line)).map((line) => `${sign} ${line}`);
  throw new Error(`the tour of '${dashboard}' does not have the steps of ${path.basename(file)}:\n  ${[...not(was, now, '-'), ...not(now, was, '+')].join('\n  ') || 'the same steps in another order'}
When it is meant to be: E2E_DD_WRITE_CANVASES=1 writes the file anew. The docs site gets the new tour when the next release is public (asbl/ci/website-tours.sh).`);
}

// ── Pictures ──────────────────────────────────────────────────────────────────

/** Each number is one pixel. */
function pixelsOf(png: string): Uint32Array {
  const { PNG } = require(path.join(path.dirname(require.resolve('playwright-core/package.json')), 'lib/utilsBundle.js'));
  const { data } = PNG.sync.read(Buffer.from(png, 'base64'));
  return new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
}

/** The boxes that hold all that differs, on a grid of small squares; squares close to each other are in one box. */
function whatIsNew(was: Uint32Array, is: Uint32Array): Box[] {
  const [square, near] = [20, 5];
  const [across, down] = [WHOLE.w / square, WHOLE.h / square];
  const differs = new Set<number>();
  for (let i = 0; i < is.length; i++) {
    if (is[i] !== was[i]) differs.add(Math.floor(i / WHOLE.w / square) * across + Math.floor((i % WHOLE.w) / square));
  }
  const boxes: Box[] = [];
  while (differs.size > 0) {
    const [first] = differs;
    differs.delete(first);
    const group = [first];
    for (const one of group) {
      const [x, y] = [one % across, Math.floor(one / across)];
      for (let ny = Math.max(0, y - near); ny <= Math.min(down - 1, y + near); ny++) {
        for (let nx = Math.max(0, x - near); nx <= Math.min(across - 1, x + near); nx++) {
          if (differs.delete(ny * across + nx)) group.push(ny * across + nx);
        }
      }
    }
    const [xs, ys] = [group.map((one) => one % across), group.map((one) => Math.floor(one / across))];
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    boxes.push({ x: x * square, y: y * square, w: (Math.max(...xs) - x + 1) * square, h: (Math.max(...ys) - y + 1) * square });
  }
  return boxes;
}
