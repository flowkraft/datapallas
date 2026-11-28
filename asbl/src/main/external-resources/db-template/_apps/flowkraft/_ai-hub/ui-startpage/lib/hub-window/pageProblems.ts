/*
 * The errors the browser saw on the page in front, the ones DevTools shows in red: console errors, uncaught errors and promise rejections, a
 * script, style sheet or picture that did not load, a request (fetch) that failed or answered 4xx/5xx. Nothing else (no logs, no warnings,
 * no request that went well), so the "looking at" block (lookingAt.ts) tells the agent what went wrong on the screen without a flood: the
 * same error again is counted, not repeated; the first MAX_SAID kinds are said, with how many more; another page starts afresh. A request
 * is named by its method and path (its query may carry keys); what the browser keeps to itself (why a script did not load) is not known here.
 */

export const MAX_SAID = 5, MAX_TEXT = 200, MAX_KEPT = 50;
type Problem = { text: string; count: number };

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const clip = (s: string) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s);

/** The errors of one page: counted by their words, the first MAX_KEPT kinds kept. */
export class ProblemLog {
  private path = "";
  private items: Problem[] = [];
  /** The page `path` is in front: what another page saw is not this one's. */
  entered(path: string) {
    if (path !== this.path) { this.path = path; this.items = []; }
  }
  add(path: string, text: string) {
    this.entered(path);
    const t = clip(oneLine(text)), had = this.items.find((p) => p.text === t);
    if (had) had.count++;
    else if (this.items.length < MAX_KEPT) this.items.push({ text: t, count: 1 });
  }
  /** What the block says for the page `path`: nothing when it saw no error. */
  lines(path: string): string[] {
    if (path !== this.path || !this.items.length) return [];
    const said = this.items.slice(0, MAX_SAID), more = this.items.length - said.length;
    return [
      "Errors on this page since it opened (the browser's console and network):",
      ...said.map((p) => `- ${p.text}${p.count > 1 ? ` (x${p.count})` : ""}`),
      ...(more > 0 ? [`- and ${more} more kind${more === 1 ? "" : "s"} of error`] : []),
    ];
  }
}

/** A value as the console prints it, short: an error by its name and message. */
export function shown(v: unknown): string {
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  if (typeof v === "string") return v;
  if (v === undefined || typeof v === "function" || typeof v === "symbol") return String(v);
  try { return JSON.stringify(v) ?? String(v); } catch { return String(v); }
}

/** A console.error call's words, as the Console prints them: %s %d %i %f %o %O filled in, %c (a style) dropped. */
export function consoleText(args: unknown[]): string {
  const [first, ...rest] = args;
  if (typeof first !== "string" || !/%[sdifoOc]/.test(first)) return args.map(shown).join(" ");
  let i = 0;
  const head = first.replace(/%[sdifoOc]/g, (m) => {
    if (i >= rest.length) return m;
    const v = rest[i++];
    return m === "%c" ? "" : shown(v);
  });
  return [head, ...rest.slice(i).map(shown)].join(" ");
}

/** An address as the block names it: its path on this site, else its site and path; never its query. */
export function addressOf(url: string, here: string): string {
  try {
    const u = new URL(url, here);
    return `${u.origin === new URL(here).origin ? "" : u.origin}${u.pathname}`;
  } catch { return url.split("?")[0]; }
}

/** A request that went wrong: its answer's status, or none at all (refused, offline, blocked). */
export const requestText = (method: string, url: string, here: string, status?: number, statusText?: string) =>
  `request failed: ${method.toUpperCase()} ${addressOf(url, here)} -> ${status ? `${status}${statusText ? ` ${statusText}` : ""}` : "no answer (network error)"}`;

const isAbort = (e: unknown) => (e as { name?: string } | null)?.name === "AbortError"; // stopped on purpose (Stop, another page)
// a browser notice that is no error of the page (Chrome reports it as one): said, it would only send the agent looking
const NOT_AN_ERROR = /^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/;

type Hooked = Window & { __hubProblemLog?: ProblemLog };
/** The hooks, once per page load (a hot reload runs this module again: the log stays the page's). */
function hooked(): ProblemLog {
  const w = window as Hooked;
  if (w.__hubProblemLog) return w.__hubProblemLog;
  const log = (w.__hubProblemLog = new ProblemLog());
  const add = (text: string) => { try { if (!NOT_AN_ERROR.test(text.replace(/^[a-z ]+: /, ""))) log.add(location.pathname, text); } catch { /* never in the page's way */ } };
  const consoleError = console.error;
  console.error = (...args: unknown[]) => { add(`console error: ${consoleText(args)}`); consoleError.apply(console, args); };
  window.addEventListener("error", (e) => {
    const t = e.target as (Element & { src?: string; href?: string }) | null;
    if (t && "tagName" in t) add(`failed to load: ${t.tagName.toLowerCase()} ${addressOf(t.src || t.href || "", location.href)}`); // a script, style sheet, picture
    else add(`uncaught error: ${e.message || shown(e.error)}${e.filename ? ` (${addressOf(e.filename, location.href)}:${e.lineno})` : ""}`);
  }, true);
  window.addEventListener("unhandledrejection", (e) => { if (!isAbort(e.reason)) add(`unhandled promise rejection: ${shown(e.reason)}`); });
  const fetchOf = window.fetch;
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    try {
      const res = await fetchOf.call(window, input, init);
      if (res.status >= 400) add(requestText(method, url, location.href, res.status, res.statusText));
      return res;
    } catch (err) {
      if (!isAbort(err)) add(requestText(method, url, location.href));
      throw err;
    }
  }) as typeof window.fetch;
  return log;
}

// in the browser the hooks go in as soon as this module runs (early, so the page's first errors are seen too)
const log = typeof window === "undefined" ? new ProblemLog() : hooked();
/** The page in front changed (the app's own navigation). */
export const pageEntered = (path: string) => log.entered(path);
/** The errors the page `path` saw, as the block says them (none: nothing). */
export const pageProblems = (path: string) => log.lines(path);
