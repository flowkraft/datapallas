// A page with the web components on it, the way a host application's page has them: the built bundle
// (frend/rb-webcomponents/dist/rb-webcomponents.umd.js, which `npm run test:typescript` builds first) loaded into
// happy-dom at the started server's origin, so a widget's requests reach the real server and come back with its real
// answers. The page notes each request a widget sends on its way out (the request itself still goes) and each event
// the widget sends.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Window } from 'happy-dom';

import { startedServer } from '../common/server.ts';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const bundleFile = join(moduleDir, '..', '..', 'frend', 'rb-webcomponents', 'dist', 'rb-webcomponents.umd.js');
let bundle: string | undefined;

/**
 * A request a widget sent: its method, its path from the server's root, its headers (by their lower-case names, as
 * HTTP compares them) and the status it got.
 */
export interface SentRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  status: number;
}

/** An event a widget sent, with its detail. */
export interface SentEvent {
  name: string;
  detail: unknown;
}

/** An embed token for a report, minted at the server's own door with the installation's key, as a host application does. */
export async function embedTokenFor(reportId: string): Promise<string> {
  const { baseUrl, apiKey } = startedServer();
  const answer = await fetch(`${baseUrl}/api/embed/token`, {
    method: 'POST',
    headers: { 'X-API-Key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ reportId }),
  });
  if (!answer.ok) throw new Error(`Minting an embed token for ${reportId} answered ${answer.status}`);
  const minted: { token: string } = await answer.json();
  return minted.token;
}

export class WidgetPage {
  readonly baseUrl = startedServer().baseUrl;
  readonly requests: SentRequest[] = [];
  readonly events: SentEvent[] = [];
  private readonly window: Window;
  private inFlight = 0;
  /** When a request was last sent or answered: an answer is what starts a widget's next request. */
  private lastActive = Date.now();

  constructor() {
    // The bundle is this repo's own code, so evaluating it in the page is what a browser does with it.
    this.window = new Window({
      url: `${this.baseUrl}/`,
      settings: {
        enableJavaScriptEvaluation: true,
        suppressInsecureJavaScriptEnvironmentWarning: true,
        disableCSSFileLoading: true,
      },
    });
    bundle ??= readFileSync(bundleFile, 'utf8');
    this.window.eval(bundle);
    const sent: Window['fetch'] = this.window.fetch.bind(this.window);
    const noted: Window['fetch'] = async (input, init) => {
      this.inFlight += 1;
      this.lastActive = Date.now();
      const answer = await sent(input, init).finally(() => {
        this.inFlight -= 1;
        this.lastActive = Date.now();
      });
      this.requests.push({
        method: init?.method ?? 'GET',
        path: String(input).replace(this.baseUrl, ''),
        headers: Object.fromEntries([...new this.window.Headers(init?.headers).entries()]
          .map(([name, value]) => [name.toLowerCase(), value])),
        status: answer.status,
      });
      return answer;
    };
    Object.assign(this.window, { fetch: noted });
  }

  /** Puts a widget on the page with these attributes, noting the events named. */
  put(tag: string, attributes: Record<string, string>, events: string[]): object {
    const element = this.window.document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    for (const name of events) {
      element.addEventListener(name, (event) => {
        this.events.push({ name, detail: 'detail' in event ? event.detail : undefined });
      });
    }
    this.window.document.body.appendChild(element);
    return element;
  }

  /** How many times a widget fills a part of itself while a page does something to it. */
  async timesFilled(widget: object, part: string, act: () => void): Promise<number> {
    let times = 0;
    const shown = [...this.window.document.querySelectorAll('*')].find((element) => element === widget)?.shadowRoot?.querySelector(part);
    if (!shown) throw new Error(`The widget shows no ${part}`);
    const watch = new this.window.MutationObserver((changes) => { times += changes.filter((change) => change.addedNodes.length > 0).length; });
    watch.observe(shown, { childList: true });
    act();
    await new Promise((resolve) => setTimeout(resolve, 500));
    watch.disconnect();
    return times;
  }

  /** Calls one of a widget's public methods, as a host page's script does. */
  async call(widget: object, method: string, ...args: unknown[]): Promise<unknown> {
    const called: unknown = Reflect.get(widget, method);
    if (typeof called !== 'function') throw new Error(`The widget has no method ${method}`);
    return Reflect.apply(called, widget, args);
  }

  /** The first event of this name, once it has come (or fails after the wait). */
  async event(name: string, wait = 15_000): Promise<SentEvent> {
    await this.until(`the event ${name}`, () => this.events.some((event) => event.name === name), wait);
    const found = this.events.find((event) => event.name === name);
    if (!found) throw new Error(`No ${name} event`);
    return found;
  }

  /** Waits until no request is on its way and none was sent or answered for a while: the widget has asked all it asks. */
  async settled(quiet = 750): Promise<void> {
    await this.until('the requests to end', () => this.inFlight === 0 && Date.now() - this.lastActive > quiet);
  }

  /** Waits until something is so, or fails naming it. */
  async until(what: string, isSo: () => boolean, wait = 15_000): Promise<void> {
    const deadline = Date.now() + wait;
    while (!isSo()) {
      if (Date.now() > deadline) {
        const sent = this.requests.map((request) => `${request.method} ${request.path} (${request.status})`);
        throw new Error(`Waited ${wait} ms for ${what}. It sent: ${sent.join('; ') || 'nothing'}; events: `
          + (this.events.map((event) => event.name).join(', ') || 'none'));
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  async close(): Promise<void> {
    await this.window.happyDOM.abort();
    await this.window.happyDOM.close();
  }
}
