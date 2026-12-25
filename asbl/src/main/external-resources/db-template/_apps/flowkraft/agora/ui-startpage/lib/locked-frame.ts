/**
 * The one locked frame for HTML that a person or an AI wrote: a mock-up in the chat, a widget of "your own HTML" on the Canvas and on a
 * published dashboard. It draws and runs scripts. It cannot reach the page around it, its session or our API, and it only tells it what
 * happens inside: drawn, how high, a mistake, a link that was clicked.
 *
 * What it does not prevent: a script can send what it was given to another address. Who writes the HTML is trusted with its rows.
 *
 * The same file stands in the web components (`src/shared`) and in the Agora (`lib`), word for word: a test compares them.
 */

/** What the frame may do. Never `allow-same-origin`: with it a script in the frame would be a script of the page, with its session. */
export const SANDBOX = 'allow-scripts';

export interface FrameContent {
  html: string;
  /** What a script finds as `rows` and `params`. */
  rows?: unknown;
  params?: unknown;
}

export interface FrameNews {
  /** What is seen now: what was asked for last, an earlier drawing that stayed, or nothing. */
  stands: 'new' | 'earlier' | 'nothing';
  /** What went wrong, in words, with its line in the HTML that was drawn. */
  mistake?: { says: string; line?: number };
  /** Its script came to no end. It starts again only when a person asks (`again`). */
  isStopped?: boolean;
}

export interface LockedFrame {
  /** Draws this. What stood there before stays until the new one is ready, so nothing flickers while somebody types. */
  show(content: FrameContent, look?: string): void;
  /** Starts a stopped one once more, and waits longer for it. */
  again(): void;
  /** Takes it away. */
  end(): void;
}

export interface FrameOptions {
  tell(news: FrameNews): void;
  /** Called with the height of the content, for a frame that is as high as what stands in it. Without it the frame fills its box. */
  tellHeight?(height: number): void;
  /** What a screen reader calls it. */
  title?: string;
  /** Names it in this browser, for the way back in: a script without end that froze the whole page is not started again by itself. */
  key?: string;
  /** Somebody is writing its HTML: one with a mistake does not take the place of the last good drawing. */
  keepsGoodOne?: boolean;
}

// ── The document ────────────────────────────────────────────────────────────

/** What runs in the frame before anything else. Plain old JavaScript, because it is sent as text, and on one line, so that the lines of the
 *  HTML after it keep their numbers. */
const INSIDE = `(function(w,d){
var told=false;
function say(what,more){more=more||{};more.frame=what;w.parent.postMessage(more,"*");}
function mistake(text,line){if(told)return;told=true;say("mistake",{text:String(text),line:line||0});}
w.addEventListener("error",function(e){
var t=e.target;
if(t&&t!==w){if(t.tagName==="SCRIPT"||t.tagName==="LINK")say("missing",{url:String(t.src||t.href)});return;}
mistake(e.message,/^https?:/.test(e.filename||"")?0:e.lineno);
},true);
w.addEventListener("unhandledrejection",function(e){var r=e.reason;mistake(r&&r.message||r,0);});
w.addEventListener("message",function(e){if(e.source===w.parent&&e.data==="are you there")say("alive");});
d.addEventListener("click",function(e){
var a=e.target&&e.target.closest?e.target.closest("a"):null;
var to=a&&a.href?String(a.href.baseVal||a.href):"";
if(e.defaultPrevented||!/^(https?|mailto|tel):/.test(to))return;
e.preventDefault();say("link",{url:to});
});
d.addEventListener("DOMContentLoaded",function(){
if(w.tellsHeight&&w.ResizeObserver){
var last=0,tell=function(){var h=d.body?d.body.scrollHeight:0;if(h!==last){last=h;say("height",{height:h});}};
new ResizeObserver(tell).observe(d.body);w.addEventListener("load",tell);tell();
}
setTimeout(function(){say("ready");},0);
});
})(window,document);`.replace(/\n/g, '');

/** A value as JavaScript that can stand in a page: a `</script>` in a customer's name does not end the script that holds the rows. */
const written = (value: unknown): string => JSON.stringify(value ?? null).replace(/[<\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** Where a page begins: its doctype, `<html>` and `<head>`, those that are there. */
const BEGINNING = /^(?:\s|<!--[\s\S]*?-->)*(<!doctype[^>]*>)?(?:\s|<!--[\s\S]*?-->)*(?:<html(?:\s[^>]*)?>)?(?:\s|<!--[\s\S]*?-->)*(?:<head(?:\s[^>]*)?>)?/i;

/** The page of the frame: the HTML as it is, with the look and the values put before everything it says itself, so that it can say otherwise. */
export function frameDocument({ html, rows, params }: FrameContent, look = '', tellsHeight = false): string {
  const begins = BEGINNING.exec(html)!;
  const values = rows === undefined ? '' : `window.rows=${written(rows)};window.params=${written(params ?? {})};`;
  const ours = `<meta charset="utf-8">${look ? `<style>${look}</style>` : ''}<script>${tellsHeight ? 'window.tellsHeight=true;' : ''}${INSIDE}${values}</script>`;
  return `${begins[1] ? '' : '<!DOCTYPE html>'}${begins[0]}${ours}${html.slice(begins[0].length)}`;
}

// ── What it says ────────────────────────────────────────────────────────────

/** What the browser says of a mistake, without what only a programmer reads. */
export function inWords(text: string): string {
  if (/^Script error\.?$/i.test(text)) return 'A library in it stopped with a mistake. Add crossorigin to its <script> tag, and the mistake is said here.';
  const said = text.replace(/^Uncaught\s+/i, '').replace(/^(?:\(in promise\)\s*)?(?:[A-Z]\w*)?(?:Error|Exception):\s*/, '').trim();
  return said || 'A script in it stopped with a mistake.';
}

const missing = (url: string) => `This could not be loaded: ${url}`;
const NO_END = 'Its script came to no end and was stopped.';
const NOT_AGAIN = 'Its script came to no end the last time, so it was not started again.';
const NO_SCRIPTS = 'The page around it does not let scripts run here (its Content-Security-Policy), so what they draw is missing.';

/**
 * The line of a mistake in the HTML as it was written, from its line in the page that was drawn from it. What a script says is the same in
 * both, but what stands before it is longer or shorter there, by the rows of the data. Undefined where it cannot be told.
 */
export function lineAsWritten(html: string, drawn: string, line: number | undefined): number | undefined {
  if (!line) return undefined;
  const lineOf = (text: string, at: number) => text.slice(0, at).split('\n').length;
  const scripts = (text: string) => [...text.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script\s*>/gi)].map((m) => {
    const at = m.index + m[1].length;
    return { says: m[2], from: lineOf(text, at), to: lineOf(text, at + m[2].length) };
  });
  const wrong = scripts(drawn).find(({ from, to }) => line >= from && line <= to);
  const same = wrong && scripts(html).find(({ says }) => says === wrong.says);
  return same && same.from + line - wrong.from;
}

// ── A script without end ────────────────────────────────────────────────────

/** How soon and how often a frame that does not answer is asked, and how often it may stay silent. A second try has more time. */
const ASKS_FIRST_MS = 500;
const ASKS_EVERY_MS = 2000;
const SILENT_AT_MOST = 3;
const SILENT_AFTER_ASKING = 15;
/** A mark younger than this may be the same page in another tab, which is drawing it now. */
const YOUNG_MS = 3 * ASKS_EVERY_MS;

function fingerprint(text: string): number {
  let sum = 2166136261;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 16777619);
  return sum >>> 0;
}

const MARK = 'rb-frame-';

/** The mark of a frame that has started and not said yet that it goes on. It is still there after a page that froze was closed. */
function markOf(key: string | undefined) {
  const name = MARK + key;
  const read = (of: string) => (localStorage.getItem(of) ?? '').split(' ').map(Number);
  const tryTo = <T>(what: () => T): T | undefined => {
    if (!key) return undefined;
    // A browser may refuse to keep anything for a page inside another one.
    try { return what(); } catch { return undefined; }
  };
  return {
    set: (html: string) => tryTo(() => localStorage.setItem(name, `${fingerprint(html)} ${Date.now()}`)),
    clear: () => tryTo(() => localStorage.removeItem(name)),
    stands: (html: string): boolean => tryTo(() => {
      const [print, at] = read(name);
      // They start one after another: what started right after it is what froze the page.
      const wentOn = Object.keys(localStorage).some((of) => of.startsWith(MARK) && of !== name && read(of)[1] > at && read(of)[1] - at < YOUNG_MS);
      return print === fingerprint(html) && Date.now() - at > YOUNG_MS && !wentOn;
    }) ?? false,
  };
}

// ── One after another ───────────────────────────────────────────────────────

/** The locked frames of a page share one process in most browsers. A script without end in one of them stops the others too, and each that
 *  comes after it. So they start one after another, which tells whose script it is; and once it is stopped, those that stand still with it
 *  are taken away and start anew: only when no frame is left in it, the browser ends that process. */
interface Member {
  start(): void;
  /** Whether it is silent and has not proved yet that nothing in it runs without end. */
  isSuspect(): boolean;
  /** Asks its frames whether they go on. */
  ask(): void;
  /** Takes them away when they have not answered since, and says so. What they showed starts again when its turn comes. */
  takeAwayIfStuck(): boolean;
}
const MEMBERS = new Set<Member>();
/** The first one is starting. */
let line: Member[] = [];
/** Somebody stopped them all, and it could have been more than one: each has to prove that it goes on before the next one starts. */
let isCareful = false;
const ANSWERS_WITHIN_MS = 1000;

function takeTurn(member: Member) {
  if (!line.includes(member)) line.push(member);
  if (line[0] === member) member.start();
}

/** It is drawn, it waits for something from outside, or it was stopped. */
function giveTurn(member: Member) {
  const isNext = line[0] === member;
  line = line.filter((one) => one !== member);
  isCareful &&= line.length > 0;
  if (isNext) line[0]?.start();
}

function drawStuckOnesAnew() {
  // Nobody starts while it is seen who stands still.
  const pause: Member = { start() {}, isSuspect: () => false, ask() {}, takeAwayIfStuck: () => false };
  line.unshift(pause);
  MEMBERS.forEach((one) => one.ask());
  setTimeout(() => {
    // Those that had their turn first: they were drawn.
    const stuck = [...MEMBERS].filter((one) => one.takeAwayIfStuck() && !line.includes(one));
    line = [pause, ...stuck, ...line.filter((one) => one !== pause)];
    giveTurn(pause);
  }, ANSWERS_WITHIN_MS);
}

// ── The frame ───────────────────────────────────────────────────────────────

interface Page { content: FrameContent; look: string }

interface Drawing extends Page {
  frame: HTMLIFrameElement;
  /** It was drawn before and says nothing new. */
  isBack?: boolean;
  mistake?: FrameNews['mistake'];
  isReady: boolean;
  height?: number;
  /** How often it was asked without an answer, and how often it may be. */
  silent: number;
  silentAtMost: number;
  timers: ReturnType<typeof setTimeout>[];
}

const sameValues = (a: FrameContent, b: FrameContent) => a.rows === b.rows && JSON.stringify(a.params) === JSON.stringify(b.params);

/** Puts a locked frame into a box, which it fills. */
export function lockedFrame(box: HTMLElement, options: FrameOptions): LockedFrame {
  const mark = markOf(options.key);
  const styled = (frame: HTMLIFrameElement, isShown: boolean) => {
    frame.style.cssText = `position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;${isShown ? '' : 'opacity:0;pointer-events:none;'}`;
  };
  /** The drawing that is seen, and the one that will take its place. */
  let shown: Drawing | undefined, next: Drawing | undefined;
  let asked: Page | undefined;
  /** What starts when its turn comes. */
  let waiting: (Page & { silentAtMost: number; isBack?: boolean }) | undefined;

  function drop(drawing: Drawing | undefined) {
    if (!drawing) return;
    drawing.timers.forEach(clearTimeout);
    drawing.frame.remove();
    if (drawing === shown) shown = undefined;
    if (drawing === next) next = undefined;
  }

  /** What stood there was drawn from other values: it would show wrong numbers. */
  const dropIfOutOfDate = (content: FrameContent) => { if (shown && !sameValues(shown.content, content)) drop(shown); };

  const left = () => (shown ? 'earlier' : 'nothing');

  /** Asks the frame whether it still goes on. A script without end does not answer. */
  function ask(drawing: Drawing, after: number) {
    drawing.timers.push(setTimeout(() => {
      if (drawing.silent >= drawing.silentAtMost) return stop(drawing);
      // A page in the background is slow for its own reasons.
      if (!document.hidden) drawing.silent++;
      drawing.frame.contentWindow?.postMessage('are you there', '*');
      ask(drawing, ASKS_EVERY_MS);
    }, after));
  }

  function stop(drawing: Drawing) {
    if (!isCareful && [...MEMBERS].filter((one) => one.isSuspect()).length > 1) {
      isCareful = true;
      return drawStuckOnesAnew();
    }
    const { content } = drawing;
    drop(drawing);
    dropIfOutOfDate(content);
    options.tell({ stands: left(), isStopped: true, mistake: { says: NO_END } });
    drawStuckOnesAnew();
    giveTurn(me);
  }

  const me: Member = {
    start,
    isSuspect: () => [shown, next].some((drawing) => drawing && drawing.silent > 0),
    ask() {
      for (const drawing of [shown, next]) {
        if (!drawing) continue;
        drawing.silent ||= 1;
        drawing.frame.contentWindow?.postMessage('are you there', '*');
        // It is not stopped while it is seen who stands still.
        drawing.timers.forEach(clearTimeout);
        drawing.timers = [];
        ask(drawing, ASKS_EVERY_MS);
      }
    },
    takeAwayIfStuck() {
      const last = next ?? shown;
      if (!last || ![shown, next].some((drawing) => drawing?.silent)) return false;
      waiting ??= { content: last.content, look: last.look, silentAtMost: last.silentAtMost, isBack: last === shown };
      drop(next);
      drop(shown);
      return true;
    },
  };

  function start() {
    if (!waiting) return;
    const { content, look, silentAtMost, isBack } = waiting;
    waiting = undefined;
    const frame = document.createElement('iframe');
    const drawing: Drawing = { frame, content, look, isBack, isReady: false, silent: 0, silentAtMost, timers: [] };
    next = drawing;
    frame.setAttribute('sandbox', SANDBOX);
    frame.setAttribute('title', options.title ?? 'Drawing');
    styled(frame, false);
    // It has loaded and still said nothing: its scripts do not run.
    frame.addEventListener('load', () => drawing.timers.push(setTimeout(() => {
      if (drawing.isReady) return;
      if (/<script\b/i.test(content.html)) drawing.mistake = { says: NO_SCRIPTS };
      ready(drawing);
      settled(drawing);
    }, 1000)));
    frame.srcdoc = frameDocument(content, look, options.tellHeight !== undefined);
    mark.set(content.html);
    box.appendChild(frame);
    ask(drawing, ASKS_FIRST_MS);
  }

  /** It is drawn: it takes the place of the one before, unless it went wrong and the one before shows the same values without a mistake. */
  function ready(drawing: Drawing) {
    if (drawing.isReady || drawing !== next) return;
    drawing.isReady = true;
    if (options.keepsGoodOne && drawing.mistake && shown && !shown.mistake && shown.look === drawing.look && sameValues(shown.content, drawing.content)) {
      drop(drawing);
      mark.clear();
      return options.tell({ stands: 'earlier', mistake: drawing.mistake });
    }
    drop(shown);
    [shown, next] = [drawing, undefined];
    styled(drawing.frame, true);
    if (drawing.height !== undefined) options.tellHeight?.(drawing.height);
    if (!drawing.isBack) options.tell({ stands: 'new', ...(drawing.mistake ? { mistake: drawing.mistake } : {}) });
  }

  /** It answered after it was drawn: nothing in it runs without end. */
  function settled(drawing: Drawing) {
    drawing.timers.forEach(clearTimeout);
    drawing.timers = [];
    // A newer one that starts, or waits, has not said anything yet.
    if (next || waiting) return;
    mark.clear();
    giveTurn(me);
  }

  function hear(event: MessageEvent) {
    const drawing = [next, shown].find((one) => one && event.source === one.frame.contentWindow);
    const said = event.data as { frame?: string; text?: string; line?: number; url?: string; height?: number } | null;
    if (!drawing || !said?.frame) return;
    const wentWrong = (says: string, line?: number) => {
      if (drawing.mistake) return;
      drawing.mistake = { says, ...(line ? { line } : {}) };
      if (drawing.isReady) options.tell({ stands: 'new', mistake: drawing.mistake });
    };
    switch (said.frame) {
      case 'mistake': return wentWrong(inWords(said.text ?? ''), said.line);
      case 'missing': return wentWrong(missing(said.url ?? ''));
      case 'height':
        drawing.height = Number(said.height) || 0;
        if (drawing === shown) options.tellHeight?.(drawing.height);
        return;
      case 'ready':
        ready(drawing);
        if (!isCareful || drawing !== shown) giveTurn(me);
        // Once more a moment later: a script may start after the page is there.
        if (drawing !== shown) return;
        drawing.timers.forEach(clearTimeout);
        [drawing.timers, drawing.silent, drawing.silentAtMost] = [[], 0, SILENT_AT_MOST];
        return ask(drawing, 1000);
      case 'alive':
        drawing.silent = 0;
        if (drawing.isReady) settled(drawing);
        else {
          // It waits for a library, and nobody has to wait with it.
          mark.set(drawing.content.html);
          giveTurn(me);
        }
        return;
      case 'link':
        // Only a click of a person opens a page, never a script by itself.
        if (/^(https?|mailto|tel):/.test(said.url ?? '') && navigator.userActivation?.isActive !== false) window.open(said.url, '_blank', 'noopener,noreferrer');
    }
  }

  /** The page is left in the usual way, before the frame was done: nothing froze. */
  const leave = () => { if ([next, shown].every((drawing) => !drawing || drawing.silent <= 1)) mark.clear(); };

  window.addEventListener('message', hear);
  window.addEventListener('pagehide', leave);
  MEMBERS.add(me);

  return {
    show(content, look = '') {
      if (asked && asked.content.html === content.html && asked.look === look && sameValues(asked.content, content)) return;
      asked = { content, look };
      drop(next);
      if (!mark.stands(content.html)) {
        waiting = { ...asked, silentAtMost: SILENT_AT_MOST };
        return takeTurn(me);
      }
      giveTurn(me);
      dropIfOutOfDate(content);
      options.tell({ stands: left(), isStopped: true, mistake: { says: NOT_AGAIN } });
    },
    again() {
      if (!asked) return;
      drop(next);
      waiting = { ...asked, silentAtMost: SILENT_AFTER_ASKING };
      takeTurn(me);
    },
    end() {
      leave();
      drop(next);
      drop(shown);
      waiting = undefined;
      MEMBERS.delete(me);
      giveTurn(me);
      window.removeEventListener('message', hear);
      window.removeEventListener('pagehide', leave);
    },
  };
}
