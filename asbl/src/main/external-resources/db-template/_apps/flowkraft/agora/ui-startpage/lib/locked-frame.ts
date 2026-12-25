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
  /** What is seen now: what was asked for last, or an earlier drawing that stayed. */
  stands: 'new' | 'earlier';
  /** What went wrong, in words, with its line in the HTML that was drawn. */
  mistake?: { says: string; line?: number };
}

export interface LockedFrame {
  /** Draws this. What stood there before stays until the new one is ready, so nothing flickers while somebody types. */
  show(content: FrameContent, look?: string): void;
  /** Takes it away. */
  end(): void;
}

export interface FrameOptions {
  tell(news: FrameNews): void;
  /** Called with the height of the content, for a frame that is as high as what stands in it. Without it the frame fills its box. */
  tellHeight?(height: number): void;
  /** What a screen reader calls it. */
  title?: string;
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

// ── The frame ───────────────────────────────────────────────────────────────

interface Drawing {
  frame: HTMLIFrameElement;
  content: FrameContent;
  look: string;
  mistake?: FrameNews['mistake'];
  isReady: boolean;
  height?: number;
}

const sameValues = (a: FrameContent, b: FrameContent) => a.rows === b.rows && JSON.stringify(a.params) === JSON.stringify(b.params);

/** Puts a locked frame into a box, which it fills. */
export function lockedFrame(box: HTMLElement, options: FrameOptions): LockedFrame {
  const styled = (frame: HTMLIFrameElement, isShown: boolean) => {
    frame.style.cssText = `position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;${isShown ? '' : 'opacity:0;pointer-events:none;'}`;
  };
  /** The drawing that is seen, and the one that will take its place. */
  let shown: Drawing | undefined, next: Drawing | undefined;
  let asked: { content: FrameContent; look: string } | undefined;

  function drop(drawing: Drawing | undefined) {
    drawing?.frame.remove();
    if (drawing === shown) shown = undefined;
    if (drawing === next) next = undefined;
  }

  /** It is drawn: it takes the place of the one before, unless it went wrong and the one before shows the same values without a mistake. */
  function ready(drawing: Drawing) {
    if (drawing !== next) return;
    drawing.isReady = true;
    if (options.keepsGoodOne && drawing.mistake && shown && !shown.mistake && shown.look === drawing.look && sameValues(shown.content, drawing.content)) {
      drop(drawing);
      return options.tell({ stands: 'earlier', mistake: drawing.mistake });
    }
    drop(shown);
    [shown, next] = [drawing, undefined];
    styled(drawing.frame, true);
    if (drawing.height !== undefined) options.tellHeight?.(drawing.height);
    options.tell({ stands: 'new', ...(drawing.mistake ? { mistake: drawing.mistake } : {}) });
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
      case 'ready': return ready(drawing);
      case 'link':
        // Only a click of a person opens a page, never a script by itself.
        if (/^(https?|mailto|tel):/.test(said.url ?? '') && navigator.userActivation?.isActive !== false) window.open(said.url, '_blank', 'noopener,noreferrer');
    }
  }
  window.addEventListener('message', hear);

  return {
    show(content, look = '') {
      if (asked && asked.content.html === content.html && asked.look === look && sameValues(asked.content, content)) return;
      asked = { content, look };
      drop(next);
      const frame = document.createElement('iframe');
      const drawing: Drawing = { frame, content, look, isReady: false };
      next = drawing;
      frame.setAttribute('sandbox', SANDBOX);
      frame.setAttribute('title', options.title ?? 'Drawing');
      styled(frame, false);
      // It has loaded and still said nothing: its scripts do not run.
      frame.addEventListener('load', () => setTimeout(() => {
        if (!drawing.isReady && /<script\b/i.test(content.html)) drawing.mistake = { says: NO_SCRIPTS };
        ready(drawing);
      }, 1000));
      frame.srcdoc = frameDocument(content, look, options.tellHeight !== undefined);
      box.appendChild(frame);
    },
    end() {
      drop(next);
      drop(shown);
      window.removeEventListener('message', hear);
    },
  };
}
