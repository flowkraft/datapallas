//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/locked-frame.test.ts

import { test, describe, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { frameDocument, inWords, lineAsWritten, lockedFrame, SANDBOX, type FrameNews, type FrameOptions } from './locked-frame.ts';

/** A page as far as a locked frame needs one: a box, frames that can be spoken for, and a clock. */
class Frame {
  attributes: Record<string, string> = {};
  style = { cssText: '' };
  srcdoc = '';
  contentWindow = {};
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
let opened: unknown[][];
const saved: Record<string, PropertyDescriptor | undefined> = {};
const PUT = ['document', 'window', 'navigator'];

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
  [listeners, frames, opened] = [{}, [], []];
  const stands: Record<string, unknown> = {
    document: { createElement: () => new Frame(frames) },
    window: {
      addEventListener: (name: string, then: (event: object) => void) => { (listeners[name] ??= new Set()).add(then); },
      removeEventListener: (name: string, then: (event: object) => void) => { listeners[name].delete(then); },
      open: (...how: unknown[]) => opened.push(how),
    },
    navigator: { userActivation: { isActive: true } },
  };
  for (const name of PUT) {
    saved[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value: stands[name], configurable: true, writable: true });
  }
});
afterEach(() => {
  mock.timers.reset();
  for (const name of PUT) {
    if (saved[name]) Object.defineProperty(globalThis, name, saved[name]!);
    else delete (globalThis as Record<string, unknown>)[name];
  }
});

const ROWS = [{ customer: 'Alfki', total: 12 }];
function put(options: Partial<FrameOptions> = {}) {
  const news: FrameNews[] = [];
  const box = { appendChild: (frame: Frame) => frames.push(frame) } as unknown as HTMLElement;
  const frame = lockedFrame(box, { tell: (one) => news.push(one), keepsGoodOne: true, ...options });
  return { news, frame };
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
    frames.at(-1)!.says('ready');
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
    return { told, on, onPage, w, body, measures: () => measures() };
  }

  test('it says that it is there, and once what went wrong first, with its line', () => {
    const { told, on, onPage, w } = inside();
    onPage.DOMContentLoaded({});
    on.error({ target: w, message: 'Uncaught ReferenceError: draw is not defined', filename: 'about:srcdoc', lineno: 7 });
    on.error({ target: w, message: 'Uncaught Error: again', filename: 'about:srcdoc', lineno: 9 });
    assert.deepEqual(told, [{ frame: 'ready' }, { frame: 'mistake', text: 'Uncaught ReferenceError: draw is not defined', line: 7 }]);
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
    frames.at(-1)!.says('ready');
    frame.show({ html: 'ab', rows: ROWS });
    assert.deepEqual(frames.map((f) => f.isSeen), [true, false]);
    frames.at(-1)!.says('ready');
    assert.equal(frames.length, 1);
    assert.ok(frames[0].isSeen && frames[0].srcdoc.endsWith('ab'));
    assert.deepEqual(news, [{ stands: 'new' }, { stands: 'new' }]);
  });

  test('an older one never takes the place of a newer one', () => {
    const { frame, news } = put();
    frame.show({ html: 'a' });
    const [old] = frames;
    old.loads();
    frame.show({ html: 'b' });
    old.says('ready');
    mock.timers.tick(1000);
    assert.deepEqual([frames.length, news.length], [1, 0]);
    frames.at(-1)!.says('ready');
    old.says('mistake', { text: 'late' });
    assert.deepEqual([frames.length, frames[0].srcdoc.endsWith('b'), news], [1, true, [{ stands: 'new' }]]);
  });

  test('the same thing is not drawn twice; other colors are', () => {
    const { frame } = put();
    frame.show({ html: 'a', rows: ROWS, params: { y: 1 } }, 'light');
    frames.at(-1)!.says('ready');
    frame.show({ html: 'a', rows: ROWS, params: { y: 1 } }, 'light');
    assert.equal(frames.length, 1);
    frame.show({ html: 'a', rows: ROWS, params: { y: 1 } }, 'dark');
    assert.equal(frames.length, 2);
  });

  test('one with a mistake leaves the last good one of the same rows, and says it', () => {
    const { frame, news } = put();
    const wrong = { text: 'Uncaught ReferenceError: draw is not defined', line: 4 };
    frame.show({ html: 'a', rows: ROWS });
    frames.at(-1)!.says('ready');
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
    frames.at(-1)!.says('ready');
    frame.show({ html: 'all of it' });
    frames[1].says('mistake', { text: 'x' });
    frames[1].says('ready');
    assert.deepEqual([frames.length, frames[0].srcdoc.endsWith('all of it'), news.at(-1)!.stands], [1, true, 'new']);
  });

  test('a mistake that comes later, after a click, is said and the drawing stays', () => {
    const { frame, news } = put();
    frame.show({ html: 'a' });
    frames.at(-1)!.says('ready');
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
    mock.timers.tick(1000);
    assert.equal(frames[0].isSeen, true);
    assert.match(news[0].mistake!.says, /does not let scripts run here/);

    const plain = put();
    plain.frame.show({ html: '<p>a</p>' });
    frames[1].loads();
    mock.timers.tick(1000);
    assert.deepEqual(plain.news, [{ stands: 'new' }], 'without a script nothing is missing');
  });

  test('taken away, nothing of it is left on the page', () => {
    const { frame } = put();
    frame.show({ html: 'a' });
    frames[0].says('ready');
    frame.show({ html: 'b' });
    frame.end();
    assert.deepEqual([frames.length, listeners.message.size], [0, 0]);
  });
});
