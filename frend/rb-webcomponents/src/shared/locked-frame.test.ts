//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/locked-frame.test.ts

import { test, describe, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { frameDocument, inWords, lineAsWritten, lockedFrame, SANDBOX, type FrameNews, type FrameOptions } from './locked-frame.ts';

/** A page as far as a locked frame needs one: a box, frames that can be spoken for, a clock and what the browser keeps. */
class Frame {
  attributes: Record<string, string> = {};
  style = { cssText: '' };
  srcdoc = '';
  asked: unknown[] = [];
  contentWindow = { postMessage: (said: unknown) => this.asked.push(said) };
  private listeners: Record<string, () => void> = {};
  private readonly box: Frame[];
  constructor(box: Frame[]) { this.box = box; }
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  addEventListener(name: string, then: () => void) { this.listeners[name] = then; }
  remove() { if (this.box.includes(this)) this.box.splice(this.box.indexOf(this), 1); }
  /** The browser has loaded it. */
  loads() { this.listeners.load(); }
  /** What the script in it tells the page. */
  says(frame: string, more: object = {}) { happens('message', { source: this.contentWindow, data: { frame, ...more } }); }
  get isSeen() { return !this.style.cssText.includes('opacity:0'); }
}

let listeners: Record<string, Set<(event: object) => void>>;
/** Something happens to the page: everybody who listens hears it. */
const happens = (name: string, event: object = {}) => listeners[name]?.forEach((then) => then(event));
let frames: Frame[];
let kept: Map<string, string>;
let opened: unknown[][];
let page: { hidden: boolean };
const saved: Record<string, PropertyDescriptor | undefined> = {};
const PUT = ['document', 'window', 'localStorage', 'navigator'];

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  [listeners, frames, kept, opened, page] = [{}, [], new Map(), [], { hidden: false }];
  const stands: Record<string, unknown> = {
    document: Object.assign(page, { createElement: () => new Frame(frames) }),
    window: {
      addEventListener: (name: string, then: (event: object) => void) => { (listeners[name] ??= new Set()).add(then); },
      removeEventListener: (name: string, then: (event: object) => void) => { listeners[name].delete(then); },
      open: (...how: unknown[]) => opened.push(how),
    },
    localStorage: new Proxy({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) }, {
      ownKeys: () => [...kept.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
    }),
    navigator: { userActivation: { isActive: true } },
  };
  for (const name of PUT) {
    saved[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value: stands[name], configurable: true, writable: true });
  }
});
afterEach(() => {
  open.splice(0).forEach((frame) => frame.end());
  mock.timers.tick(1000); // nobody of this page is asked any more
  mock.timers.reset();
  for (const name of PUT) {
    if (saved[name]) Object.defineProperty(globalThis, name, saved[name]!);
    else delete (globalThis as Record<string, unknown>)[name];
  }
});

const ROWS = [{ customer: 'Alfki', total: 12 }];
/** The frames of one page know of each other: what a test puts on it is taken away after it. */
const open: { end(): void }[] = [];
function put(options: Partial<FrameOptions> = {}) {
  const news: FrameNews[] = [];
  const box = { appendChild: (frame: Frame) => frames.push(frame) } as unknown as HTMLElement;
  const frame = lockedFrame(box, { tell: (one) => news.push(one), keepsGoodOne: true, ...options });
  open.push(frame);
  return { news, frame };
}
/** Time goes by, half a second at a time: a clock set forward in one step does not run what is set within it. */
const wait = (ms: number) => { for (let gone = 0; gone < ms; gone += 500) mock.timers.tick(500); };
/** Drawn, and still there a moment later. */
function drawn(frame = frames.at(-1)!) {
  frame.says('ready');
  wait(1000);
  frame.says('alive');
}

describe('what the frame may do', () => {
  test('it draws and runs scripts, and is never of the page\'s own origin', () => {
    assert.equal(SANDBOX, 'allow-scripts');
    const { frame } = put({ title: 'Orders' });
    frame.show({ html: '<p>x</p>' });
    assert.deepEqual(frames[0].attributes, { sandbox: 'allow-scripts', title: 'Orders' });
  });

  test('a link a person clicked opens beside the page, and nothing a script asks for by itself', () => {
    const { frame } = put();
    frame.show({ html: '<a href="https://example.com/a">a</a>' });
    drawn();
    frames[0].says('link', { url: 'https://example.com/a' });
    assert.deepEqual(opened, [['https://example.com/a', '_blank', 'noopener,noreferrer']]);
    frames[0].says('link', { url: 'javascript:alert(1)' });
    (globalThis.navigator as unknown as { userActivation: { isActive: boolean } }).userActivation.isActive = false;
    frames[0].says('link', { url: 'https://example.com/b' });
    assert.equal(opened.length, 1);
  });

  test('only the frame itself is listened to', () => {
    const { frame, news } = put();
    frame.show({ html: 'a' });
    happens('message', { source: { another: 'window' }, data: { frame: 'ready' } });
    assert.deepEqual([news, frames[0].isSeen], [[], false]);
  });
});

describe('the page in the frame', () => {
  const scriptOf = (page: string) => /<script>([\s\S]*?)<\/script>/.exec(page)![1];

  test('a piece of HTML gets a page around it, a whole page stays one, and no line moves', () => {
    const lines = (text: string) => text.split('\n').length;
    for (const html of ['<h3>x</h3>\n<script>\nb()\n</script>', '<!doctype html>\n<!-- a <head> of its own -->\n<html lang="en">\n<head>\n<title>x</title></head><body>b</body></html>', '<html><body>b</body></html>', '<header>h</header>', '']) {
      const page = frameDocument({ html, rows: ROWS, params: {} }, 'body{margin:0}');
      assert.equal(lines(page), lines(html), html);
      assert.equal(page.match(/<!doctype/gi)!.length, 1, html);
      assert.ok(/^\s*<!doctype/i.test(page), html);
    }
    const whole = frameDocument({ html: '<!doctype html><html><head><style>b{}</style></head></html>' }, 'a{}');
    assert.match(whole, /^<!doctype html><html><head><meta charset="utf-8"><style>a\{\}<\/style><script>.*<\/script><style>b\{\}/, 'what the HTML says itself comes last');
    assert.match(frameDocument({ html: '<header>h</header>' }), /<\/script><header>h/, 'a <header> is no <head>');
  });

  test('a script finds the rows and the filters, and nothing in them ends it', () => {
    const rows = [{ name: 'Bob </script><script>evil()</script><!-- \u2028 ', total: null }];
    const page = frameDocument({ html: '', rows, params: { country: 'Germany </SCRIPT>' } });
    assert.equal(page.match(/<\/script>/gi)!.length, 1);
    const w: Record<string, unknown> = { addEventListener() {}, parent: {} };
    w.window = w;
    vm.runInNewContext(scriptOf(page), { window: w, document: { addEventListener() {} } });
    assert.equal(JSON.stringify([w.rows, w.params]), JSON.stringify([rows, { country: 'Germany </SCRIPT>' }]));
    vm.runInNewContext(`${scriptOf(page)}\n{ const rows = [1]; let params = 2; }`, { window: w, document: { addEventListener() {} } });
  });

  /** The script of the frame at work, and what it tells the page around it. */
  function inside(tellsHeight = false) {
    const [told, on, onPage]: [Record<string, unknown>[], Record<string, (e: object) => void>, Record<string, (e: object) => void>] = [[], {}, {}];
    const parent = { postMessage: (said: Record<string, unknown>) => told.push({ ...said }) };
    const body = { scrollHeight: 120 };
    let measures = () => {};
    const w = { parent, addEventListener: (n: string, f: (e: object) => void) => { on[n] = f; }, ResizeObserver: class { constructor(f: () => void) { measures = f; } observe() {} } };
    const d = { body, addEventListener: (n: string, f: (e: object) => void) => { onPage[n] = f; } };
    vm.runInNewContext(scriptOf(frameDocument({ html: '' }, '', tellsHeight)), { window: w, document: d, ResizeObserver: w.ResizeObserver, setTimeout: (f: () => void) => f() });
    return { told, on, onPage, w, body, parent, measures: () => measures() };
  }

  test('it says that it is there, and once what went wrong first, with its line', () => {
    const { told, on, onPage, w, parent } = inside();
    onPage.DOMContentLoaded({});
    on.message({ source: parent, data: 'are you there' });
    on.message({ source: 'another', data: 'are you there' });
    on.error({ target: w, message: 'Uncaught ReferenceError: draw is not defined', filename: 'about:srcdoc', lineno: 7 });
    on.error({ target: w, message: 'Uncaught Error: again', filename: 'about:srcdoc', lineno: 9 });
    assert.deepEqual(told, [{ frame: 'ready' }, { frame: 'alive' }, { frame: 'mistake', text: 'Uncaught ReferenceError: draw is not defined', line: 7 }]);
  });

  test('a mistake in a library or in a promise has no line, and a library that is not there is said', () => {
    const one = inside();
    one.on.error({ target: one.w, message: 'Uncaught Error: no canvas', filename: 'https://cdn.example.com/a.js', lineno: 1 });
    const two = inside();
    two.on.unhandledrejection({ reason: new Error('no answer') });
    const three = inside();
    three.on.error({ target: { tagName: 'SCRIPT', src: 'https://cdn.example.com/a.js' } });
    three.on.error({ target: { tagName: 'IMG', src: 'https://example.com/a.png' } });
    assert.deepEqual([one.told, two.told, three.told], [
      [{ frame: 'mistake', text: 'Uncaught Error: no canvas', line: 0 }], [{ frame: 'mistake', text: 'no answer', line: 0 }],
      [{ frame: 'missing', url: 'https://cdn.example.com/a.js' }],
    ]);
  });

  test('its height is told when it is asked for, and again when it changes', () => {
    const quiet = inside(), telling = inside(true);
    for (const one of [quiet, telling]) one.onPage.DOMContentLoaded({});
    telling.measures();
    telling.body.scrollHeight = 300;
    telling.measures();
    assert.deepEqual(quiet.told, [{ frame: 'ready' }]);
    assert.deepEqual(telling.told, [{ frame: 'height', height: 120 }, { frame: 'ready' }, { frame: 'height', height: 300 }]);
  });

  test('a link out of it is told, one within it and one the HTML looks after itself are not', () => {
    const { told, onPage } = inside();
    const click = (href: unknown, defaultPrevented = false) => {
      let isKept = true;
      onPage.click({ target: { closest: () => (href === null ? null : { href }) }, defaultPrevented, preventDefault: () => { isKept = false; } });
      return isKept;
    };
    assert.equal(click('https://example.com/a'), false);
    assert.equal(click({ baseVal: 'mailto:a@example.com' }), false, 'a link in an SVG');
    assert.deepEqual([click('about:srcdoc#top'), click('javascript:draw()'), click('https://example.com/b', true), click(null)], [true, true, true, true]);
    assert.deepEqual(told, [{ frame: 'link', url: 'https://example.com/a' }, { frame: 'link', url: 'mailto:a@example.com' }]);
  });
});

describe('a mistake in words', () => {
  test('without what only a programmer reads', () => {
    assert.equal(inWords('Uncaught ReferenceError: drawGantt is not defined'), 'drawGantt is not defined');
    assert.equal(inWords("Uncaught SyntaxError: Unexpected token '}'"), "Unexpected token '}'");
    assert.equal(inWords('Uncaught Error: Error in row 3'), 'Error in row 3');
    assert.match(inWords('Script error.'), /crossorigin/);
    assert.equal(inWords('Uncaught '), 'A script in it stopped with a mistake.');
  });

  test('its line is the one of the HTML as it was written, however long the rows before it are', () => {
    const script = '<script>\nconst a = 1;\ndraw(a)\n</script>';
    const written = `<ul>\n<#list rows as r>\n<li>\${r.name}</li>\n</#list>\n</ul>\n<script>go()</script>\n${script}`;
    const drawn = `<ul>\n${'<li>x</li>\n\n'.repeat(40)}</ul>\n<script>go()</script>\n${script}`;
    const lineOf = (text: string, what: string) => text.slice(0, text.indexOf(what)).split('\n').length;
    assert.equal(lineAsWritten(written, drawn, lineOf(drawn, 'draw(a)')), lineOf(written, 'draw(a)'));
    assert.equal(lineAsWritten(written, drawn, lineOf(drawn, 'go()')), lineOf(written, 'go()'));
    assert.equal(lineAsWritten(written, drawn, 3), undefined, 'not in a script');
    assert.equal(lineAsWritten(written, drawn, undefined), undefined);
    assert.equal(lineAsWritten(written, drawn, 0), undefined);
  });
});

describe('one drawing after another', () => {
  test('the one before stays until the new one is ready, and is gone then', () => {
    const { frame, news } = put();
    frame.show({ html: 'a', rows: ROWS });
    assert.deepEqual(frames.map((f) => f.isSeen), [false]);
    drawn();
    frame.show({ html: 'ab', rows: ROWS });
    assert.deepEqual(frames.map((f) => f.isSeen), [true, false]);
    drawn();
    assert.equal(frames.length, 1);
    assert.ok(frames[0].isSeen && frames[0].srcdoc.endsWith('ab'));
    assert.deepEqual(news, [{ stands: 'new' }, { stands: 'new' }]);
  });

  test('an older one never takes the place of a newer one', () => {
    const { frame, news } = put();
    frame.show({ html: 'a' });
    const [old] = frames;
    frame.show({ html: 'b' });
    old.says('ready');
    assert.deepEqual([frames.length, news.length], [1, 0]);
    drawn();
    old.says('mistake', { text: 'late' });
    assert.deepEqual([frames.length, frames[0].srcdoc.endsWith('b'), news], [1, true, [{ stands: 'new' }]]);
  });

  test('the same thing is not drawn twice; other colors are', () => {
    const { frame } = put();
    frame.show({ html: 'a', rows: ROWS, params: { y: 1 } }, 'light');
    drawn();
    frame.show({ html: 'a', rows: ROWS, params: { y: 1 } }, 'light');
    assert.equal(frames.length, 1);
    frame.show({ html: 'a', rows: ROWS, params: { y: 1 } }, 'dark');
    assert.equal(frames.length, 2);
  });

  test('one with a mistake leaves the last good one of the same rows, and says it', () => {
    const { frame, news } = put();
    const wrong = { text: 'Uncaught ReferenceError: draw is not defined', line: 4 };
    frame.show({ html: 'a', rows: ROWS });
    drawn();
    frame.show({ html: 'b', rows: ROWS });
    frames[1].says('mistake', wrong);
    frames[1].says('ready');
    assert.deepEqual([frames.length, frames[0].srcdoc.endsWith('a')], [1, true]);
    assert.deepEqual(news.at(-1), { stands: 'earlier', mistake: { says: 'draw is not defined', line: 4 } });

    // Of other rows it would show wrong numbers.
    frame.show({ html: 'b', rows: [...ROWS] });
    frames[1].says('mistake', wrong);
    frames[1].says('ready');
    assert.deepEqual([frames.length, frames[0].srcdoc.endsWith('b')], [1, true]);
    assert.deepEqual(news.at(-1), { stands: 'new', mistake: { says: 'draw is not defined', line: 4 } });
  });

  test('where nobody is writing it, the last one is shown with its mistake', () => {
    const { frame, news } = put({ keepsGoodOne: false });
    frame.show({ html: 'half of it' });
    drawn();
    frame.show({ html: 'all of it' });
    frames[1].says('mistake', { text: 'x' });
    frames[1].says('ready');
    assert.deepEqual([frames.length, frames[0].srcdoc.endsWith('all of it'), news.at(-1)!.stands], [1, true, 'new']);
  });

  test('a mistake that comes later, after a click, is said and the drawing stays', () => {
    const { frame, news } = put();
    frame.show({ html: 'a' });
    drawn();
    frames[0].says('mistake', { text: 'Uncaught TypeError: x is null', line: 2 });
    assert.deepEqual([frames.length, news.at(-1)], [1, { stands: 'new', mistake: { says: 'x is null', line: 2 } }]);
  });

  test('a library that is missing is said before the mistakes that come of it', () => {
    const { frame, news } = put();
    frame.show({ html: 'a' });
    frames[0].says('missing', { url: 'https://cdn.example.com/chart.js' });
    frames[0].says('mistake', { text: 'Uncaught ReferenceError: Chart is not defined', line: 3 });
    frames[0].says('ready');
    assert.equal(news[0].mistake!.says, 'This could not be loaded: https://cdn.example.com/chart.js');
  });

  test('its height is told when it is seen, and when it changes', () => {
    const heights: number[] = [];
    const { frame } = put({ tellHeight: (height) => heights.push(height) });
    frame.show({ html: 'a' });
    frames[0].says('height', { height: 120 });
    assert.deepEqual(heights, []);
    frames[0].says('ready');
    frames[0].says('height', { height: 340 });
    assert.deepEqual(heights, [120, 340]);
  });

  test('where the page around it lets no script run, the HTML is drawn and it is said', () => {
    const { frame, news } = put();
    frame.show({ html: '<p>a</p><script>draw()</script>' });
    frames[0].loads();
    wait(1000);
    assert.equal(frames[0].isSeen, true);
    assert.match(news[0].mistake!.says, /does not let scripts run here/);
    wait(60_000);
    assert.equal(frames.length, 1, 'nobody asks a page without a script whether it goes on');

    const plain = put();
    plain.frame.show({ html: '<p>a</p>' });
    frames[1].loads();
    wait(1000);
    assert.deepEqual(plain.news, [{ stands: 'new' }], 'without a script nothing is missing');
  });
});

/** The page froze and was closed: nothing in it runs any more, not even its end. What the browser kept is still there. */
function freezes() {
  const left = new Map(kept);
  open.splice(0).forEach((frame) => frame.end());
  kept = left;
  mock.timers.setTime(Date.now() + 60_000);
}

describe('a script without end', () => {
  const ENDLESS = { html: '<script>while(true);</script>', rows: ROWS };

  test('is stopped and said, and one that is only slow is not', () => {
    const { frame, news } = put();
    frame.show(ENDLESS);
    for (let i = 0; i < 20; i++) { wait(2000); frames[0].says('alive'); }
    assert.equal(frames.length, 1, 'a library that takes long to load still answers');
    wait(10_000);
    assert.deepEqual([frames.length, news], [0, [{ stands: 'nothing', isStopped: true, mistake: { says: 'Its script came to no end and was stopped.' } }]]);
  });

  test('is stopped also when it starts after the page was there', () => {
    const { frame, news } = put();
    frame.show(ENDLESS);
    frames[0].says('ready');
    wait(10_000);
    assert.deepEqual([frames.length, news.at(-1)!.isStopped], [0, true]);
  });

  test('a page in the background is not taken for one', () => {
    const { frame } = put();
    page.hidden = true;
    frame.show(ENDLESS);
    wait(60_000);
    assert.equal(frames.length, 1);
  });

  test('leaves the last good drawing of the same rows, and no other', () => {
    const { frame, news } = put();
    frame.show({ html: 'a', rows: ROWS });
    drawn();
    frame.show(ENDLESS);
    wait(10_000);
    assert.deepEqual(frames.map((f) => f.srcdoc.endsWith('a')), [true]);
    assert.equal(news.at(-1)!.stands, 'earlier');
    frame.show({ html: 'b', rows: ROWS });
    drawn();
    frame.show({ ...ENDLESS, rows: [] });
    wait(10_000);
    assert.equal(frames.length, 0);
  });

  test('is not started again by itself after it froze the page, but when a person asks, or when it was mended', () => {
    put({ key: 'canvas-1 w-1' }).frame.show(ENDLESS);
    freezes();

    const { frame, news } = put({ key: 'canvas-1 w-1' });
    frame.show(ENDLESS);
    assert.deepEqual([frames.length, news], [0, [{ stands: 'nothing', isStopped: true, mistake: { says: 'Its script came to no end the last time, so it was not started again.' } }]]);
    const other = put({ key: 'canvas-1 w-2' });
    other.frame.show(ENDLESS);
    frames[0].says('ready');
    assert.equal(frames.length, 1, 'another widget knows nothing of it');
    frame.again();
    assert.equal(frames.length, 2);
    wait(30_000);
    assert.equal(other.news.at(-1)!.isStopped, true);
    assert.ok(frames.length === 1 && news.length === 1, 'it has more time then, also when it had to start anew with the other one');
    frame.show({ html: 'mended', rows: ROWS });
    drawn();
    assert.deepEqual(news.at(-1), { stands: 'new' });
  });

  test('a page that was left in the usual way, or is drawing it in another tab, holds nothing back', () => {
    const first = put({ key: 'k' });
    first.frame.show(ENDLESS);
    happens('pagehide');
    assert.equal(kept.size, 0);
    first.frame.end();

    const tab = put({ key: 'k' });
    tab.frame.show(ENDLESS);
    wait(1500);
    const { frame, news } = put({ key: 'k' });
    frame.show(ENDLESS);
    assert.deepEqual(news, []);
    drawn();
    assert.equal(kept.size, 0, 'it goes on: the mark is taken away');
    frame.end();
    tab.frame.end();
    assert.deepEqual([frames.length, listeners.message.size, listeners.pagehide.size], [0, 0, 0]);
  });

  test('one that was drawn just before the page froze is no reason to hold it back', () => {
    const both = () => [put({ key: 'k good' }), put({ key: 'k endless' })];
    const [good, endless] = both();
    good.frame.show({ html: 'good' });
    frames[0].says('ready');
    wait(500);
    endless.frame.show(ENDLESS);
    freezes();
    assert.equal(kept.size, 2);

    const [goodAgain, endlessAgain] = both();
    goodAgain.frame.show({ html: 'good' });
    drawn();
    endlessAgain.frame.show(ENDLESS);
    assert.deepEqual([frames.length, goodAgain.news, endlessAgain.news[0].isStopped], [1, [{ stands: 'new' }], true]);
  });

  test('one that froze another page later is no reason to let it start', () => {
    for (const key of ['k 1', 'k 2']) {
      put({ key }).frame.show(ENDLESS);
      freezes();
    }
    const { frame, news } = put({ key: 'k 1' });
    frame.show(ENDLESS);
    assert.equal(news[0].isStopped, true);
  });

  test('once it was drawn it has no more time than any other', () => {
    const { frame, news } = put();
    frame.show(ENDLESS);
    frame.again();
    frames[0].says('ready');
    wait(8000);
    assert.equal(news.at(-1)!.isStopped, true);
  });

  test('a browser that keeps nothing draws all the same', () => {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('denied'); } });
    const { frame, news } = put({ key: 'k' });
    frame.show(ENDLESS);
    drawn();
    assert.deepEqual(news, [{ stands: 'new' }]);
  });
});

// In most browsers all of them share one process, and a script without end in one stops the others, too.
describe('several on one page', () => {
  const ENDLESS = { html: '<script>while(true);</script>', rows: ROWS };
  /** Those that are drawn now, by their HTML. */
  const seen = () => frames.map((f) => f.srcdoc.replace(/^.*?<\/script>/s, ''));
  /** Everybody who is asked answers, but for these. */
  const answer = (...not: Frame[]) => frames.filter((f) => !not.includes(f)).forEach((f) => f.says('alive'));

  test('they start one after another; nobody waits for one that waits for a library', () => {
    const [a, b, c] = [put(), put(), put()];
    a.frame.show({ html: 'a' });
    b.frame.show({ html: 'b' });
    c.frame.show({ html: 'c' });
    c.frame.show({ html: 'c, newer' });
    assert.deepEqual(seen(), ['a']);
    frames[0].says('ready');
    assert.deepEqual(seen(), ['a', 'b']);
    wait(500);
    assert.deepEqual(frames[1].asked, ['are you there'], 'soon');
    frames[1].says('alive');
    assert.deepEqual(seen(), ['a', 'b', 'c, newer']);
    frames[1].says('ready');
    assert.deepEqual([a.news, b.news, c.news], [[{ stands: 'new' }], [{ stands: 'new' }], []]);
  });

  test('one that is taken away lets the next one start', () => {
    const [a, b, c] = [put(), put(), put()];
    a.frame.show({ html: 'a' });
    b.frame.show({ html: 'b' });
    c.frame.show({ html: 'c' });
    b.frame.end();
    a.frame.end();
    assert.deepEqual(seen(), ['c']);
  });

  test('those that stand still with an endless one are drawn anew, and nothing is said of them', () => {
    const [good, other, endless, next] = [put(), put(), put(), put()];
    good.frame.show({ html: 'good', rows: ROWS });
    drawn();
    other.frame.show({ html: 'in a process of its own', rows: ROWS });
    drawn();
    const [stuck, free] = frames;
    endless.frame.show(ENDLESS);
    next.frame.show({ html: 'next' });
    for (let i = 0; i < 14; i++) { wait(500); if (frames.length < 3) break; }
    assert.deepEqual([seen(), endless.news.at(-1)!.isStopped], [['good', 'in a process of its own'], true]);
    assert.equal(frames.includes(stuck), true, 'nobody starts while it is asked who stands still');
    answer(stuck);
    wait(1000);
    assert.deepEqual(seen(), ['in a process of its own', 'good']);
    assert.ok(frames[0] === free && frames[1] !== stuck);
    frames[1].says('ready');
    assert.deepEqual(seen(), ['in a process of its own', 'good', 'next']);
    drawn();
    assert.deepEqual([good.news, other.news, next.news], [[{ stands: 'new' }], [{ stands: 'new' }], [{ stands: 'new' }]]);
    assert.ok(frames.every((f) => f.isSeen));
  });

  /** Time goes by until this is so. */
  const until = (isSo: () => boolean) => { for (let i = 0; i < 40 && !isSo(); i++) wait(500); assert.ok(isSo(), 'it never came'); };

  test('two that start at once: the innocent one is not blamed, whoever was silent first', () => {
    const [good, endless] = [put({ key: 'good' }), put({ key: 'endless' })];
    good.frame.show({ html: 'good' });
    endless.frame.show(ENDLESS);
    const [first] = frames;
    first.says('ready'); // and then the second one starts, and nobody answers any more
    until(() => !frames.includes(first));
    assert.deepEqual([good.news, endless.news], [[{ stands: 'new' }], []], 'it could have been either');
    // One after another now: the second one waits until the first one has proved that it goes on.
    assert.deepEqual([seen(), (frames[0].says('ready'), seen())], [['good'], ['good']]);
    wait(1000);
    answer();
    assert.deepEqual(seen(), ['good', ENDLESS.html]);
    until(() => endless.news.length > 0);
    wait(1000);
    drawn();
    assert.deepEqual([seen(), good.news, endless.news.map((n) => n.isStopped)], [['good'], [{ stands: 'new' }], [true]]);

    // From here on the next one starts as soon as this one is drawn, as before.
    const [one, two] = [put(), put()];
    one.frame.show({ html: 'one' });
    two.frame.show({ html: 'two' });
    frames[1].says('ready');
    assert.deepEqual(seen(), ['good', 'one', 'two']);
  });

  test('one that was drawn and then came to no end is found, and not the one that started after it', () => {
    const [late, next] = [put(), put()];
    late.frame.show(ENDLESS);
    next.frame.show({ html: 'next' });
    const [first] = frames;
    first.says('ready');
    until(() => !frames.includes(first));
    assert.deepEqual(seen(), [ENDLESS.html]);
    frames[0].says('ready');
    until(() => late.news.length > 1);
    wait(1000);
    drawn();
    assert.deepEqual([seen(), late.news.at(-1)!.isStopped, next.news], [['next'], true, [{ stands: 'new' }]]);
  });

  test('while it is seen who it was, one with a mistake lets the next one start, too', () => {
    const [writer, endless] = [put(), put()];
    writer.frame.show({ html: 'good' });
    drawn();
    writer.frame.show({ html: 'typing' });
    endless.frame.show(ENDLESS);
    const [first] = frames;
    wait(500);
    frames[1].says('alive'); // it waits for a library, and then nobody answers any more
    until(() => !frames.includes(first));
    assert.deepEqual(seen(), ['typing']);
    // Meanwhile it is drawn, and the next text has a mistake.
    frames[0].says('ready');
    writer.frame.show({ html: 'typing more' });
    frames[1].says('mistake', { text: 'x is not defined' });
    frames[1].says('ready');
    assert.deepEqual([seen(), writer.news.at(-1)!.stands], [['typing', ENDLESS.html], 'earlier']);
  });

  test('what was drawn before says that it goes on: of the newer one nothing is known by that', () => {
    const [writer, next] = [put({ key: 'k' }), put()];
    writer.frame.show({ html: 'a' });
    frames[0].says('ready');
    writer.frame.show({ html: 'a b' });
    next.frame.show({ html: 'next' });
    wait(1000);
    frames[0].says('alive');
    assert.deepEqual([seen(), kept.size], [['a', 'a b'], 1]);
    drawn();
    assert.deepEqual([seen(), kept.size], [['a b', 'next'], 0]);
    drawn();
    writer.frame.show({ html: 'a b c' });
    assert.equal(kept.size, 1);
    frames[2].says('mistake', { text: 'c is not defined' });
    frames[2].says('ready');
    assert.deepEqual([seen(), kept.size], [['a b', 'next'], 0], 'one with a mistake was drawn to its end, too');
  });

  test('a newer one that waits for its turn still has it when the one before it says that it goes on', () => {
    const [writer, other] = [put(), put()];
    writer.frame.show({ html: 'a' });
    other.frame.show({ html: 'other' });
    frames[0].says('ready');
    writer.frame.show({ html: 'a b' });
    wait(1000);
    frames[0].says('alive');
    frames[1].says('ready');
    assert.deepEqual(seen(), ['a', 'other', 'a b']);
  });

  test('one that waits for a library and answers is no suspect; it is asked on, and stopped when it stands still later', () => {
    const [slow, endless] = [put(), put()];
    slow.frame.show({ html: 'slow' });
    const [first] = frames;
    const goesOn = (isSo: () => boolean) => { for (let i = 0; i < 40 && !isSo(); i++) { wait(500); first.says('alive'); } };
    goesOn(() => frames.length === 2);
    endless.frame.show(ENDLESS);
    goesOn(() => endless.news.length > 0);
    assert.deepEqual([seen(), endless.news[0].isStopped], [['slow'], true]);
    goesOn(() => false);
    assert.ok(frames[0] === first && slow.news.length === 0);
    until(() => slow.news.length > 0);
    assert.equal(slow.news[0].isStopped, true);
  });

  test('the last good drawing of the endless one stands still, too: it is back, and what is said stays', () => {
    const { frame, news } = put();
    frame.show({ html: 'good', rows: ROWS });
    drawn();
    frame.show(ENDLESS);
    wait(8000);
    assert.deepEqual([seen(), frames[0].isSeen], [['good'], false]);
    drawn();
    assert.deepEqual([frames[0].isSeen, news.length, news[1]], [true, 2, { stands: 'earlier', isStopped: true, mistake: { says: 'Its script came to no end and was stopped.' } }]);
  });

  test('one that is held back while it waits takes no turn, and what it waited with is never drawn', () => {
    put({ key: 'k' }).frame.show(ENDLESS);
    freezes();
    const [first, one, next] = [put(), put({ key: 'k' }), put()];
    first.frame.show({ html: 'first' });
    one.frame.show({ html: 'typing' });
    one.frame.show(ENDLESS);
    next.frame.show({ html: 'next' });
    assert.equal(one.news[0].isStopped, true);
    drawn();
    assert.deepEqual(seen(), ['first', 'next']);
    drawn();
    assert.deepEqual([seen(), one.news.length], [['first', 'next'], 1]);
  });

  test('what was mended meanwhile is drawn, and not the one before it', () => {
    const { frame, news } = put();
    frame.show({ html: 'good', rows: ROWS });
    drawn();
    frame.show(ENDLESS);
    for (let i = 0; i < 14 && news.length < 2; i++) wait(500);
    frame.show({ html: 'mended', rows: ROWS });
    assert.deepEqual(seen(), ['good'], 'it would come into the process that stands still');
    wait(1000);
    assert.deepEqual(seen(), ['mended']);
    drawn();
    assert.deepEqual(news.at(-1), { stands: 'new' });
  });
});
