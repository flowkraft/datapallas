import { Browser, BrowserContext, ElectronApplication, Page, Request } from 'playwright';
import { expect, PlaywrightTestArgs, PlaywrightTestOptions, PlaywrightWorkerArgs, PlaywrightWorkerOptions, TestInfo, TestType, test as playwrightTest } from '@playwright/test';
import type { Suite, TestCase } from '@playwright/test/reporter';
import * as fs from 'fs';
import * as path from 'path';

import { FluentTester } from './fluent-tester';
import { Constants } from '../utils/constants';
import { electronBeforeAfterAllTest } from '../utils/common-setup';
import { Helpers } from '../utils/helpers';
import { SelfServicePortalsTestHelper } from './areas/self-service-portals-test-helper';
import { ScriptBook, ScriptedAiProvider } from './scripted-ai-provider';
import { KiloAsked, KiloCode } from './kilo-code';
import {
  AGORA_APP_ID,
  AGORA_BASE_URL,
  VIEWPORT,
  type AgoraGroup,
  configureAiProvider,
  connectChat2db,
  openSettingsDialog,
  teardownAgora,
  waitForAgentsSetUp,
  waitForAgoraGroup,
} from './chat-capture-helper';

/*
 * The testing language of the Agora (its start page): the steps a user takes there, in the pattern of
 * fluent-tester.ts (a public step queues an action, a private do* step waits with expect), and chainable with its steps
 * in one chain. Agora steps live here only, never in fluent-tester.ts.
 *
 * The start, shared by the Agora spec files, once per file (AgoraFile, at the end of this file):
 *
 *   const theAgora = new AgoraFile(book);                   // the scripted AI provider's scripts for the file
 *   test.beforeAll(async ({ beforeAfterAll }) => { await theAgora.setUp(beforeAfterAll); });   // the Agora started
 *                                       // the user's way, the provider connected as the Other account, the agents set up
 *   test.afterAll(async () => { await theAgora.tearDown(); });   // after the file's last test: the browser, the
 *                                                                // provider, the Agora
 *   new AgoraFile(book, { needs: ['voice'] })   // a file whose journeys call or read aloud: the start also waits for
 *                                               // voice ('code-server' for Kilo Code), set up after the Agora opens
 *   await theAgora.agora().openChatPage('db').askOnChatPage('Draw the ER diagram').chatPageAnswerShouldContain('Orders');
 *
 * The browser may ask the Agora (localhost) only. kroki.io (diagram pictures) and Mermaid from cdn.jsdelivr.net are answered
 * in the browser (a small SVG, the local copy of Mermaid); any other host is refused and named, and the spec fails at
 * noOutsideCallsSoFar() and at stop. A spec fakes the hub's own routes that would call a fixed outside address (Speech to
 * Text models, the GPU cards) with fakeAgoraApi(), named in the spec.
 */

const UI_TIMEOUT = 30_000;
/** A scripted answer is quick, but the first turn of an agent waits for Letta Code. */
const ANSWER_TIMEOUT = 180_000;
const AGORA_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', new URL(AGORA_BASE_URL).hostname]);
const DIAGRAM_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="48" data-e2e="scripted-diagram">' +
  '<rect width="160" height="48" fill="#eef"/><text x="10" y="29" font-size="13">scripted diagram</text></svg>';
const MERMAID_LOCAL = path.join(__dirname, '..', '..', 'node_modules', 'mermaid', 'dist', 'mermaid.min.js');

/** A file below the Agora's agents-headquarter on this machine (the agents see it at /agents-hq). */
export const agentsHqFile = (...parts: string[]): string =>
  path.join(process.env.PORTABLE_EXECUTABLE_DIR as string, '_apps', 'flowkraft', 'agora', 'agents-headquarter', ...parts);

/** An element named by its id or its data-testid (each Agora file keeps its own choice). */
export const named = (name: string): string => `[id="${name}"], [data-testid="${name}"]`;

/** Every FluentTester step typed to return the Agora tester, so both languages chain in one chain (the class is the same). */
type Rechained<T, R> = { [K in keyof T]: T[K] extends (...a: infer A) => FluentTester ? (...a: A) => R : T[K] };
// eslint-disable-next-line @typescript-eslint/no-empty-interface
interface FluentTesterSteps extends Rechained<FluentTester, FluentTesterAgora> {}
const FluentTesterBase = FluentTester as unknown as new (window: Page) => FluentTesterSteps;

export class FluentTesterAgora extends FluentTesterBase {
  /** The chat box's size noted by noteChatBoxSize(). */
  private notedBox: { w: number; h: number } | null = null;
  /** Kilo Code's last run, by askInKilo(). */
  private kiloAsked: KiloAsked | null = null;

  constructor(window: Page, private readonly outside: OutsideCalls | null = null) {
    super(window);
  }

  private step(action: () => Promise<void>): FluentTesterAgora {
    this.actions.push(action);
    return this;
  }

  /**
   * The element's attribute has this value, once it gets it: FluentTester's own reads it once, and the Agora's states change
   * by themselves (a call is "connecting" until the browser has joined its LiveKit room, then "on"; a prompts file is "Not
   * saved yet" for 0.6 s, then saved with its errors). Round 6 (2026-12-04) read them before they got there.
   */
  public override elementAttributeShouldHaveValue = (selector: string, attribute: string, value: string): FluentTesterAgora =>
    this.step(async () => {
      await expect(this.window.locator(selector)).toHaveAttribute(attribute, value, { timeout: UI_TIMEOUT });
    });

  /**
   * No element matches, once none does: FluentTester's own counts once, and the Agora changes what it shows by itself (its
   * Debug messages' search filters 0.3 s after the last key: round 7, 2026-12-05, counted the message before it went).
   */
  public override elementShouldNotBeVisible = (selector: string): FluentTesterAgora =>
    this.step(async () => {
      await expect(this.window.locator(selector)).toHaveCount(0, { timeout: UI_TIMEOUT });
    });

  /**
   * The input's value contains this text, as written: FluentTester's own reads the text as a pattern, and the Agora's
   * texts are SQL and minutes ("date_trunc('week'": round 7, 2026-12-05, an unterminated group). Case ignored and the
   * same wait, as there.
   */
  public override waitOnInputValueToContainText = (selector: string, text: string, waitTime?: number): FluentTesterAgora =>
    this.step(async () => {
      await expect(this.window.locator(selector)).toHaveValue(new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), {
        timeout: Constants.capWait(waitTime ?? Constants.DELAY_FIVE_THOUSANDS_SECONDS),
      });
    });

  // ── Pages ────────────────────────────────────────────────────────────────────────────────────────────────────────

  /** Opens a page of the Agora by its path ("/agents", "/workspaces", ...). */
  public gotoAgora(urlPath = '/'): FluentTesterAgora {
    return this.step(() => this.doGotoAgora(urlPath));
  }

  /** Chat2DB ("db", Athena) or Finding Mnemo ("mnemo", Mnemosyne). */
  public openChatPage(which: 'db' | 'mnemo'): FluentTesterAgora {
    return this.step(async () => {
      await this.doGotoAgora(`/chat2${which}`);
      await expect(this.window.locator('#chat-input-textarea')).toBeVisible({ timeout: UI_TIMEOUT });
    });
  }

  /** Chat2DB connected to a DataPallas database connection (its code; none: the one selected). */
  public connectChat2db(connectionCode?: string): FluentTesterAgora {
    return this.step(async () => {
      await connectChat2db(this.window, connectionCode);
      await expect(this.window.locator('#connection-status')).toHaveAttribute('data-state', 'connected', { timeout: UI_TIMEOUT });
    });
  }

  /** AI Crew's tabs: The Team or Meetings. */
  public openAgentsTab(tab: 'team' | 'meetings'): FluentTesterAgora {
    return this.step(async () => {
      if (!new URL(this.window.url()).pathname.startsWith('/agents')) await this.doGotoAgora('/agents');
      await this.window.locator(named(`agents-tab-${tab}`)).click({ timeout: UI_TIMEOUT });
      await expect(this.window.locator(named(`agents-tab-${tab}`))).toHaveAttribute('aria-selected', 'true', { timeout: UI_TIMEOUT });
    });
  }

  /** An agent's page, on one of its tabs. */
  public openAgentPage(agent: string, tab: 'board' | 'details' | 'debug' = 'details'): FluentTesterAgora {
    return this.step(async () => {
      await this.doGotoAgora(`/agents/${agent}`);
      await this.window.locator(named(`agent-tab-${tab}`)).click({ timeout: UI_TIMEOUT });
      await expect(this.window.locator(named(`agent-tab-${tab}`))).toHaveAttribute('aria-selected', 'true', { timeout: UI_TIMEOUT });
    });
  }

  /** Agents Events & Debug, all the agents together. */
  public openAgentsDebug(): FluentTesterAgora {
    return this.step(async () => {
      await this.doGotoAgora('/agents-debug');
      await expect(this.window.locator(named('agents-debug-page'))).toBeVisible({ timeout: UI_TIMEOUT });
    });
  }

  // ── Asking the agents ────────────────────────────────────────────────────────────────────────────────────────────

  /** Asks on the open chat page and waits until the answer has ended (done, error or stopped). */
  /** Asks on an agent's chat page (without `text`: sends what is in the box) and waits until the answer has finished. */
  public askOnChatPage(text?: string): FluentTesterAgora {
    return this.step(async () => {
      const answers = this.window.locator('[data-testid="chat-message"][data-role="assistant"]');
      const before = await answers.count();
      if (text !== undefined) await this.window.locator('#chat-input-textarea').fill(text);
      else await expect(this.window.locator('#chat-input-textarea')).not.toHaveValue('', { timeout: UI_TIMEOUT });
      await this.window.locator('#chat-input-textarea').press('Enter');
      await expect(answers).toHaveCount(before + 1, { timeout: ANSWER_TIMEOUT });
      await expect(answers.last()).toHaveAttribute('data-status', /^(done|error|stopped)$/, { timeout: ANSWER_TIMEOUT });
    });
  }

  public chatPageAnswerShouldContain(text: string): FluentTesterAgora {
    return this.step(async () => {
      const last = this.window.locator('[data-testid="chat-message"][data-role="assistant"]').last();
      await expect(last).toHaveAttribute('data-status', 'done', { timeout: UI_TIMEOUT });
      await expect(last).toContainText(text, { timeout: UI_TIMEOUT });
    });
  }

  /** The chat box (the chat widget) with an agent, from AI Crew. */
  public openChatBox(agent: string): FluentTesterAgora {
    return this.step(async () => {
      await this.doGotoAgora(`/agents?chat=${encodeURIComponent(agent)}`);
      await expect(this.window.locator('[data-testid="hub-chat-input"]')).toBeVisible({ timeout: UI_TIMEOUT });
    });
  }

  /** Types in the chat box, sends, and waits until the agent's line has ended. */
  public askInChatBox(text: string): FluentTesterAgora {
    return this.step(async () => {
      const answers = this.window.locator('[data-testid="hub-chat-line"][data-role="assistant"]');
      const before = await answers.count();
      await this.window.locator('[data-testid="hub-chat-input"]').fill(text);
      await this.window.locator('[data-testid="hub-chat-send"]').click({ timeout: UI_TIMEOUT });
      await expect(answers).toHaveCount(before + 1, { timeout: ANSWER_TIMEOUT });
      await expect(answers.last()).toHaveAttribute('data-status', /^(done|error|stopped)$/, { timeout: ANSWER_TIMEOUT });
    });
  }

  /** A key pressed with no field focused (the Agora's one-key shortcuts are typed letters in a field). */
  public pressOutsideFields(key: string): FluentTesterAgora {
    return this.step(async () => {
      await this.window.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await this.window.keyboard.press(key);
    });
  }

  /** Notes the chat box's size now, for chatBoxShouldMeasureNoted(). */
  public noteChatBoxSize(): FluentTesterAgora {
    return this.step(async () => {
      const box = await this.window.locator('[data-testid="hub-chat-box"]').boundingBox({ timeout: UI_TIMEOUT });
      if (!box) throw new Error('The chat box is not shown.');
      this.notedBox = { w: Math.round(box.width), h: Math.round(box.height) };
    });
  }

  /** The chat box measures the noted size plus `dw` x `dh` pixels. */
  public chatBoxShouldMeasureNoted(dw = 0, dh = 0): FluentTesterAgora {
    return this.step(async () => {
      if (!this.notedBox) throw new Error('noteChatBoxSize() first.');
      const want = { w: this.notedBox.w + dw, h: this.notedBox.h + dh };
      await expect
        .poll(async () => {
          const box = await this.window.locator('[data-testid="hub-chat-box"]').boundingBox();
          return box ? { w: Math.round(box.width), h: Math.round(box.height) } : null;
        }, { timeout: UI_TIMEOUT, message: 'the chat box size' })
        .toEqual(want);
    });
  }

  public chatBoxAnswerShouldContain(text: string): FluentTesterAgora {
    return this.step(async () => {
      const last = this.window.locator('[data-testid="hub-chat-line"][data-role="assistant"]').last();
      await expect(last).toHaveAttribute('data-status', 'done', { timeout: UI_TIMEOUT });
      await expect(last).toContainText(text, { timeout: UI_TIMEOUT });
    });
  }

  /** Shows the chat box (Alt+2) unless it is shown already. */
  public showChatBox(): FluentTesterAgora {
    return this.step(async () => {
      const box = this.window.locator('[data-testid="hub-chat-box"]');
      if (!(await box.isVisible())) await this.window.keyboard.press('Alt+2');
      await expect(box).toBeVisible({ timeout: UI_TIMEOUT });
    });
  }

  /**
   * In the Agora window: ↻ (read the board, or the plans, again now) until the element shows, as a user does after an
   * agent wrote its files (the window reads the boards each minute; the Agora reads the plans' folders at most every 15 s).
   */
  public readWindowAgainUntilVisible(selector: string): FluentTesterAgora {
    return this.step(async () => {
      const until = Date.now() + 90_000;
      const it = this.window.locator(selector).first();
      while (!(await it.isVisible())) {
        if (Date.now() > until) throw new Error(`${selector} did not show in the Agora window, read again for 90 s.`);
        await this.window.locator('[data-testid="hub-window-refresh"]').click({ timeout: UI_TIMEOUT });
        await it.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
      }
    });
  }

  /** The Agora window (P), on one of its tabs (an agent's key, or "plans"). */
  public openAgoraWindow(tab?: string): FluentTesterAgora {
    return this.step(async () => {
      await this.window.locator('body').press('p');
      await expect(this.window.locator('[data-testid="hub-window"]')).toBeVisible({ timeout: UI_TIMEOUT });
      if (tab) {
        await this.window.locator(`[data-testid="hub-tab-${tab}"]`).click({ timeout: UI_TIMEOUT });
        await expect(this.window.locator(`[data-testid="hub-tab-${tab}"]`)).toHaveAttribute('aria-selected', 'true', { timeout: UI_TIMEOUT });
      }
    });
  }

  // ── Team & AI Settings, the models window ────────────────────────────────────────────────────────────────────────

  /** Team & AI Settings from the navbar gear, on one of its five tabs. */
  public openTeamSettings(tab: 'providers' | 'prompts' | 'team' | 'stt' | 'voices' = 'providers'): FluentTesterAgora {
    return this.step(async () => {
      if (!(await this.window.locator('[data-testid="team-settings-tab-providers"]').isVisible())) {
        if (!(await openSettingsDialog(this.window))) throw new Error('Team & AI Settings did not open from the navbar gear.');
      }
      await this.window.locator(`[data-testid="team-settings-tab-${tab}"]`).click({ timeout: UI_TIMEOUT });
      await expect(this.window.locator(`[data-testid="team-settings-panel-${tab}"]`)).toBeVisible({ timeout: UI_TIMEOUT });
    });
  }

  public closeTeamSettings(): FluentTesterAgora {
    return this.step(async () => {
      await this.window.keyboard.press('Escape');
      await expect(this.window.locator('[data-testid="team-settings-tab-providers"]')).toBeHidden({ timeout: UI_TIMEOUT });
    });
  }

  /** In the open models window: searches the model, then Use and Yes (the window closes when it is saved). */
  public pickModelInWindow(model: string, account = 'other'): FluentTesterAgora {
    return this.step(async () => {
      const win = this.window.locator('[data-testid="model-picker"]');
      await win.locator('[data-testid="model-search"]').fill(model);
      const row = win.locator(`[data-testid="model-row"][data-account="${account}"][data-model="${model}"]`).first();
      await expect(row).toBeVisible({ timeout: UI_TIMEOUT });
      await row.locator('[data-testid="model-use"]').click({ timeout: UI_TIMEOUT });
      await row.locator('[data-testid="sure-yes"]').click({ timeout: UI_TIMEOUT });
      await expect(win).toBeHidden({ timeout: ANSWER_TIMEOUT });
    });
  }

  // ── The scripted provider, the fakes, the outside calls ──────────────────────────────────────────────────────────

  /** The provider answered with this script (its turn, if given: 1 is the first). */
  public scriptShouldHaveAnswered(script: string, turn?: number): FluentTesterAgora {
    return this.step(async () => {
      await expect
        .poll(() => ScriptedAiProvider.log().some((r) => r.script === script && (turn === undefined || r.turn === turn)), {
          timeout: UI_TIMEOUT,
          message: `the scripted provider never answered with "${script}"${turn ? ` turn ${turn}` : ''}`,
        })
        .toBe(true);
    });
  }

  /** The provider answered with this script on this model (the agent was asked through that model). */
  public scriptShouldHaveAnsweredOnModel(script: string, model: string): FluentTesterAgora {
    return this.step(async () => {
      await expect
        .poll(() => ScriptedAiProvider.log().filter((r) => r.script === script).map((r) => r.model), {
          timeout: UI_TIMEOUT,
          message: `the scripted provider never answered with "${script}" on ${model}`,
        })
        .toContain(model);
    });
  }

  /** The provider never answered with this script (the line that would have asked it never reached the agent). */
  public scriptShouldNotHaveAnswered(script: string): FluentTesterAgora {
    return this.step(async () => {
      const asked = ScriptedAiProvider.log().filter((r) => r.script === script);
      expect(asked, `the scripted provider answered with "${script}"`).toHaveLength(0);
    });
  }

  /** Answers the browser's calls to one of the hub's own routes with this JSON, or with what `json` gives for the URL asked
   *  (for the routes behind which the hub calls a fixed outside address: the spec names each fake). */
  public fakeAgoraApi(route: RegExp, json: unknown | ((url: URL) => unknown), status = 200): FluentTesterAgora {
    return this.step(async () => {
      await this.window.context().route(route, (r) => {
        const body = typeof json === 'function' ? (json as (url: URL) => unknown)(new URL(r.request().url())) : json;
        return r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      });
    });
  }

  /** Answers the browser's calls to `route`, an app the Agora links to (not the hub itself), with this page; until unchangeAgoraApi. */
  public fakeAppPage(route: RegExp, html: string): FluentTesterAgora {
    return this.step(async () => {
      await this.window.context().route(route, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
    });
  }

  /** The Agora's own page at `route`, changed by `change` (a state a running Agora cannot be put in by hand); until unchangeAgoraApi. */
  public changeAgoraPage(route: RegExp, change: (html: string) => string): FluentTesterAgora {
    return this.step(async () => {
      await this.window.context().route(route, async (r) => {
        const real = await r.fetch();
        return r.fulfill({ response: real, body: change(await real.text()) });
      });
    });
  }

  /** The Agora's own answer to `route`, changed by `change` (a state a running Agora cannot be put in by hand); until unchangeAgoraApi. */
  public changeAgoraApi(route: RegExp, change: (json: Record<string, unknown>) => unknown): FluentTesterAgora {
    return this.step(async () => {
      await this.window.context().route(route, async (r) => {
        const real = await r.fetch();
        const json = (await real.json()) as Record<string, unknown>;
        return r.fulfill({ response: real, contentType: 'application/json', body: JSON.stringify(change(json)) });
      });
    });
  }

  /** The Agora answers `route` itself again (after fakeAgoraApi or changeAgoraApi). */
  public unchangeAgoraApi(route: RegExp): FluentTesterAgora {
    return this.step(async () => {
      await this.window.context().unroute(route);
    });
  }

  /** A click that opens a new tab: it shows `shown` with `text` (at `urlPath`, when given); then it is closed. */
  public clickOpensNewTab(selector: string, shown: string, text: string, urlPath?: string): FluentTesterAgora {
    return this.step(async () => {
      const [tab] = await Promise.all([
        this.window.context().waitForEvent('page', { timeout: UI_TIMEOUT }),
        this.window.locator(selector).click({ timeout: UI_TIMEOUT }),
      ]);
      try {
        await tab.waitForLoadState('domcontentloaded');
        if (urlPath !== undefined) expect(new URL(tab.url()).pathname).toBe(urlPath);
        await expect(tab.locator(shown)).toContainText(text, { timeout: UI_TIMEOUT });
      } finally {
        await tab.close();
      }
    });
  }

  /**
   * A frame of the page (a preview) shows this text, in its document's root: <html> for a page, <svg> for a diagram (the
   * PlantUML preview's frame is kroki's SVG itself, a document with no <body>: round 6, 2026-12-04, found none).
   */
  public frameShouldContainText(frame: string, text: string): FluentTesterAgora {
    return this.step(async () => {
      await expect(this.window.frameLocator(frame).locator(':root')).toContainText(text, { timeout: UI_TIMEOUT });
    });
  }

  /** In AI Providers: connects an account (picked in the accounts not connected yet) with this key, and the address for Other. */
  public connectAccount(account: string, key: string, baseUrl?: string): FluentTesterAgora {
    return this.step(async () => {
      await this.window.locator('#ai-account-pick').selectOption(account, { timeout: UI_TIMEOUT });
      if (baseUrl) await this.window.locator(`#ai-account-base-url-${account}`).fill(baseUrl);
      await this.window.locator(`#ai-account-key-${account}`).fill(key);
      await this.window.locator(`#ai-account-save-${account}`).click({ timeout: UI_TIMEOUT });
      await expect(this.window.locator(`#ai-account-status-${account}`)).toHaveAttribute('data-connected', 'true', { timeout: UI_TIMEOUT });
    });
  }

  /** In AI Providers: removes a connected account; it is offered again among the accounts to connect. */
  public removeAccount(account: string): FluentTesterAgora {
    return this.step(async () => {
      await this.window.locator(`#ai-account-remove-${account}`).click({ timeout: UI_TIMEOUT });
      await expect(this.window.locator(`#ai-account-status-${account}`)).toBeHidden({ timeout: UI_TIMEOUT });
      await expect(this.window.locator(`#ai-account-pick option[value="${account}"]`)).toHaveCount(1, { timeout: UI_TIMEOUT });
    });
  }

  /** In a text editor (a prompts or voices document): replaces the first `from` with `to`, as a user retyping it. */
  public replaceInEditor(selector: string, from: string, to: string): FluentTesterAgora {
    return this.step(async () => {
      const box = this.window.locator(selector);
      await expect(box).toHaveValue(new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), { timeout: UI_TIMEOUT });
      const text = await box.inputValue();
      await box.fill(text.replace(from, to));
      await expect(box).toHaveValue(text.replace(from, to), { timeout: UI_TIMEOUT });
    });
  }

  /** The chat page's SQL panel: its editor's text becomes `sql`, typed as a user replaces it. */
  public typeInSqlPanel(sql: string): FluentTesterAgora {
    return this.step(async () => {
      const editor = this.window.locator('#sql-panel-editor .cm-content');
      await editor.click({ timeout: UI_TIMEOUT });
      await this.window.keyboard.press('Control+A');
      await this.window.keyboard.insertText(sql);
      await expect(editor.locator('.cm-line')).toHaveText(sql.split('\n'), { timeout: UI_TIMEOUT });
    });
  }

  /** Types after what is already in the chat page's box (a question after the SQL that Ask put there). */
  public addToChatInput(text: string): FluentTesterAgora {
    return this.step(async () => {
      const box = this.window.locator('#chat-input-textarea');
      await box.click({ timeout: UI_TIMEOUT });
      await this.window.keyboard.press('Control+End');
      await this.window.keyboard.type(` ${text}`);
      await expect(box).toHaveValue(new RegExp(`${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), { timeout: UI_TIMEOUT });
    });
  }

  /** Picks a database in the chat page's bar and connects it. */
  public connectOnChatPage(connectionCode: string): FluentTesterAgora {
    return this.step(async () => {
      await this.window.locator('#database-selector').selectOption(connectionCode, { timeout: UI_TIMEOUT });
      await this.window.locator('#btn-connect-database').click({ timeout: UI_TIMEOUT });
      await expect(this.window.locator('#connection-status')).toHaveAttribute('data-state', 'connected', { timeout: UI_TIMEOUT });
    });
  }

  /** Pastes what a Copy button put on the clipboard into the chat page's box. */
  public pasteInChatInput(): FluentTesterAgora {
    return this.step(async () => {
      await this.window.locator('#chat-input-textarea').click({ timeout: UI_TIMEOUT });
      await this.window.keyboard.press('Control+V');
    });
  }

  public noOutsideCallsSoFar(): FluentTesterAgora {
    return this.step(async () => {
      expect(this.outside?.refused ?? [], 'the browser asked hosts outside the Agora').toEqual([]);
    });
  }

  // ── Kilo Code, in Code Server ────────────────────────────────────────────────────────────────────────────────────

  /** Asks this agent in Kilo Code: Kilo's CLI in the Code Server container, as its chat panel runs it (kilo-code.ts). */
  public askInKilo(agent: string, text: string): FluentTesterAgora {
    return this.step(async () => {
      this.kiloAsked = await KiloCode.ask(agent, text);
    });
  }

  /** Kilo's last answer contains this text, with no error. */
  public kiloAnswerShouldContain(text: string): FluentTesterAgora {
    return this.step(async () => {
      const asked = this.kiloAsked;
      if (!asked) throw new Error('kiloAnswerShouldContain: askInKilo() first');
      expect(asked.errors, "Kilo's errors").toEqual([]);
      expect(asked.answer, "Kilo's answer").toContain(text);
    });
  }

  /** Kilo asked the Agora only: its last run's log names no call of its own outside, and it saved no models.dev catalogue. */
  public kiloCalledNothingOutside(): FluentTesterAgora {
    return this.step(async () => {
      const asked = this.kiloAsked;
      if (!asked) throw new Error('kiloCalledNothingOutside: askInKilo() first');
      expect(KiloCode.outsideCalls(asked.log), 'Kilo called outside the Agora').toEqual([]);
      expect(KiloCode.catalogueFetched(), `Kilo fetched models.dev's catalogue (${KiloCode.CATALOGUE})`).toBe(false);
    });
  }

  /** The page, once React has hydrated it and its layout's keys listen (gotoAgoraPage). */
  private async doGotoAgora(urlPath: string): Promise<void> {
    await gotoAgoraPage(this.window, urlPath);
  }
}

/**
 * Opens a page of the Agora and waits until React has hydrated it and its layout's keys listen (HubWindowHost marks
 * <html data-hub-keys="on">): before that, a key a user presses (Alt+2, the chat box) or a click is lost. Round 6
 * (2026-12-04): Alt+2 0.1 s after the page's DOM had loaded opened nothing.
 * Reloaded once only when the browser dropped a request of the page because the network changed under it
 * (`net::ERR_NETWORK_CHANGED`): the test browser is on the host's network, where containers start every few seconds;
 * round 8 (2026-12-05) lost Turbopack's runtime chunk so, and the page was never hydrated. The DataPallas pages'
 * helper reloads once the same way (`Helpers.waitForAppToBootstrap`).
 */
async function gotoAgoraPage(page: Page, urlPath: string): Promise<void> {
  const dropped: string[] = [];
  const onFailed = (r: Request) => { if (r.failure()?.errorText === 'net::ERR_NETWORK_CHANGED') dropped.push(r.url()); };
  const keys = page.locator('html[data-hub-keys="on"]');
  page.on('requestfailed', onFailed);
  try {
    await page.goto(`${AGORA_BASE_URL}${urlPath}`, { waitUntil: 'domcontentloaded', timeout: UI_TIMEOUT });
    try {
      await keys.waitFor({ state: 'attached', timeout: UI_TIMEOUT });
    } catch (e) {
      if (!dropped.length) throw e;
      console.warn(`gotoAgoraPage ${urlPath}: the network changed under the page (${dropped.join(', ')}), reloading it once`);
      await page.reload({ waitUntil: 'domcontentloaded', timeout: UI_TIMEOUT });
      await keys.waitFor({ state: 'attached', timeout: UI_TIMEOUT });
    }
  } finally {
    page.off('requestfailed', onFailed);
  }
}

/** The browser's calls outside the Agora: the diagram pictures and Mermaid answered here, every other host refused and named. */
export class OutsideCalls {
  readonly refused: string[] = [];

  static async install(context: BrowserContext): Promise<OutsideCalls> {
    const calls = new OutsideCalls();
    await context.route(
      (url) => !AGORA_HOSTS.has(url.hostname) && /^https?:$/.test(url.protocol),
      async (route) => {
        const url = new URL(route.request().url());
        if (url.hostname === 'kroki.io') {
          return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: DIAGRAM_SVG });
        }
        if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('mermaid') && fs.existsSync(MERMAID_LOCAL)) {
          return route.fulfill({ status: 200, contentType: 'application/javascript', path: MERMAID_LOCAL });
        }
        calls.refused.push(`${route.request().method()} ${url.origin}${url.pathname}`);
        return route.abort('blockedbyclient');
      },
    );
    return calls;
  }
}

export type AgoraRun = { browser: Browser; context: BrowserContext; page: Page; agora: FluentTesterAgora; outside: OutsideCalls };
/** What the worker fixture beforeAfterAll gives: the Electron app, or the browser and its context (web). */
export type DataPallasWorker = ElectronApplication | { browser: Browser; context: BrowserContext };

/** The Agora specs' `test`: common-setup's, whose two kinds (Electron, web) TypeScript cannot call as one; the worker's app is either. */
export const agoraTest = electronBeforeAfterAllTest as unknown as TestType<
  PlaywrightTestArgs & PlaywrightTestOptions,
  PlaywrightWorkerArgs & PlaywrightWorkerOptions & { beforeAfterAll: DataPallasWorker }
>;

/** The start shared by the Agora spec files, and the stop. */
export class AgoraStart {
  /** The model of the scripted provider that becomes the agents' main model. */
  static readonly MODEL = 'scripted-model-01';

  /**
   * The DataPallas window (Electron) or page (web) of the worker on its start screen. In the clean state when
   * `cleanState` (what the per-test fixture gives a test), for a spec file that starts the Agora once in beforeAll. A
   * worker that takes over the file's Agora keeps the state the file's run made (its database connection, the Agora
   * running): the clean state empties DataPallas' config.
   */
  static async dataPallasPage(worker: DataPallasWorker, cleanState = true): Promise<Page> {
    const page = 'firstWindow' in worker
      ? await (Helpers.currentElectronApp ?? worker).firstWindow()
      : worker.context.pages()[0];
    if (cleanState) await Helpers.restoreDocumentBursterCleanState(false);
    await new FluentTester(page).signInIfLoginFormIsShown().gotoStartScreen();
    return page;
  }

  /**
   * Starts the Agora from DataPallas' Apps screen and the scripted provider with these scripts, then connect(), with every
   * agent's message history emptied and no call or meeting in the History: a file's journeys start from the same state.
   */
  static async start(firstPage: Page, book: ScriptBook | string, needs: AgoraGroup[] = []): Promise<AgoraRun> {
    await SelfServicePortalsTestHelper.startApp(new FluentTester(firstPage).gotoApps(), AGORA_APP_ID);
    await ScriptedAiProvider.start(book);
    return AgoraStart.connect(true, needs);
  }

  /**
   * Takes over the Agora an earlier worker started for the same file: the file's scripts back in the provider (a
   * journey may have swapped them), then connect() as at the start (a failed journey may have left another main model).
   */
  static async takeOver(book: ScriptBook | string, needs: AgoraGroup[] = []): Promise<AgoraRun> {
    ScriptedAiProvider.useScripts(book);
    return AgoraStart.connect(false, needs);
  }

  /** Whether the scripted provider and the Agora still answer. */
  static async isUp(firstPage: Page): Promise<boolean> {
    if (!ScriptedAiProvider.answers()) return false;
    const r = await firstPage.request.get(AGORA_BASE_URL, { maxRedirects: 0, timeout: 10_000 }).catch(() => null);
    return !!r && r.status() < 500;
  }

  /**
   * A browser signed in to DataPallas, on the Agora: connects the provider as the Other account, makes MODEL the main
   * model, and waits for the agents, then for the other services the file `needs` (Code Server, voice: DataPallas sets
   * them up after the Agora opens, waitForAgoraGroup); `fresh`: then empties every agent's message history
   * (cleanHistories()) and deletes the calls and meetings (deleteMeetingsAndCalls()).
   */
  private static async connect(fresh = false, needs: AgoraGroup[] = []): Promise<AgoraRun> {
    // a fake microphone (a tone), allowed: the screens that record (Speech to Text's Try them) and the calls need one;
    // the clipboard, for the Copy buttons a user pastes from
    const { browser, context, page } = await SelfServicePortalsTestHelper.createExternalBrowser(false, { viewport: VIEWPORT }, {
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
      permissions: ['microphone', 'clipboard-read', 'clipboard-write'],
    });
    try {
      const outside = await OutsideCalls.install(context);
      // the Agora reaches DataPallas with the user's own session (its /api/dp proxy): the browser signs in like a person
      await Helpers.signInBrowserContext(context);
      await SelfServicePortalsTestHelper.waitForServerReady(page, AGORA_BASE_URL);
      await gotoAgoraPage(page, '/agents');
      if (!(await openSettingsDialog(page))) throw new Error('Team & AI Settings did not open on /agents.');
      await configureAiProvider(page, AgoraStart.MODEL, {
        account: 'other',
        key: ScriptedAiProvider.API_KEY,
        baseUrl: ScriptedAiProvider.BASE_URL,
      });
      await page.keyboard.press('Escape');
      const agents = await waitForAgentsSetUp(page);
      for (const group of needs) await waitForAgoraGroup(page, group);
      if (fresh) {
        await AgoraStart.cleanHistories(page, agents.cards.map((c) => c.key));
        await AgoraStart.deleteMeetingsAndCalls(page);
      }
      return { browser, context, page, agora: new FluentTesterAgora(page, outside), outside };
    } catch (e) {
      // Playwright traces this browser too (trace: 'on'), and keeps a context's trace when the context is closed: a
      // browser.close() alone drops it, and with it the screens of the failed start
      await context.close().catch(() => {});
      await browser.close().catch(() => {});
      throw e;
    }
  }

  /**
   * Empties these agents' message histories, one after the other, as Agents Events & Debug's Clean The Message History does
   * (the same API, in each agent's queue). The Agora's volumes keep the agents' conversations from file to file (a run's
   * files share its Agora; the loop lane starts each run's afresh, asbl/ci/dp-ci.sh agora_e2e_state): kept, they grow until
   * Letta Code compacts an agent's context in the middle of a journey, and the journey's question is gone from its Debug
   * tab (round 6, 2026-12-04: Athena, 213 messages).
   */
  private static async cleanHistories(page: Page, agents: string[]): Promise<void> {
    for (const agent of agents) {
      const r = await page.request.post(`${AGORA_BASE_URL}/api/agents-debug/system-clean`, {
        data: { action: 'history', agent, apply: true },
        timeout: 120_000,
      });
      const body = await r.text();
      let row: { error?: string } | undefined;
      try { row = (JSON.parse(body) as { agents?: { error?: string }[] }).agents?.[0]; } catch { row = undefined; }
      if (!r.ok() || !row || row.error) {
        throw new Error(`Emptying ${agent}'s message history failed (${r.status()}): ${row?.error ?? body.slice(0, 300)}`);
      }
    }
  }

  /**
   * Deletes every call and meeting of the History, as Agents Events & Debug's Delete All Meetings and Calls does (the same
   * API; none is on at a start). The History is kept from file to file like the agents' conversations: an earlier file's
   * call is a second row where a journey finds its own one in the History.
   */
  private static async deleteMeetingsAndCalls(page: Page): Promise<void> {
    const r = await page.request.post(`${AGORA_BASE_URL}/api/agents-debug/meetings-clean`, { timeout: 60_000 });
    if (!r.ok()) throw new Error(`Deleting the calls and meetings failed (${r.status()}): ${(await r.text()).slice(0, 300)}`);
  }

  /** Closes the browser, stops the provider and the Agora; then fails if the browser asked a host outside the Agora. */
  static async stop(firstPage: Page, run: AgoraRun | null): Promise<void> {
    try {
      await teardownAgora(firstPage, run?.browser ?? null);
    } finally {
      ScriptedAiProvider.stop();
    }
    if (run?.outside.refused.length) {
      throw new Error(`The browser asked hosts outside the Agora:\n  ${run.outside.refused.join('\n  ')}`);
    }
  }

  /** Closes this worker's browser and leaves the Agora and the provider up, for the next worker; fails as stop does. */
  static async leave(run: AgoraRun | null): Promise<void> {
    if (!run) return;
    await run.context.close().catch((e) => console.error('[CLEANUP] close browser:', e));
    await run.browser.close().catch((e) => console.error('[CLEANUP] close browser:', e));
    if (run.outside.refused.length) {
      throw new Error(`The browser asked hosts outside the Agora:\n  ${run.outside.refused.join('\n  ')}`);
    }
  }
}

/** What AgoraFile keeps between the workers of a run: a file in the run's output folder, which Playwright empties when a run starts. */
type AgoraFileState = {
  /** The spec file whose Agora is up (one file, so one set of scripts). */
  file: string;
  /** The file's own setUp has run: its tearDown is due after the file's last test. */
  ownSetUp?: boolean;
  /** The Agora started for the file. */
  up?: boolean;
  /** The start's error: every test of the file reports it, and nobody starts the Agora again for the file in this run. */
  error?: { message: string; stack?: string };
};

/**
 * One spec file's Agora: started once for all the file's tests, and stopped after its last test. Every test runs and
 * reports its own result: none is skipped because the start or another test failed (the owner, 2026-12-04 21:57Z), and
 * the Agora is not started for each test (22:03Z).
 *
 * Playwright replaces the worker after a failed test: the old worker runs afterAll, the new one beforeAll again, and a
 * beforeAll that throws skips the file's tests after it. So:
 *   - setUp (beforeAll) never throws. It starts the Agora, or takes over the one an earlier worker started for this file
 *     (a browser of its own, signed in, connected again). A start that failed keeps its error: agora() throws it in each
 *     test of the file at once, and the start is not tried again;
 *   - tearDown (afterAll) after a test that is not the file's last closes only this worker's browser, for the next
 *     worker to take the Agora over. After the file's last test it stops the Agora and the provider and does the
 *     file's own cleanup.
 *
 *   const theAgora = new AgoraFile(SCRIPTS, { setUp: (firstPage) => ..., tearDown: (firstPage) => ... });
 *   const agora = () => theAgora.agora();
 *   test.beforeAll(async ({ beforeAfterAll }) => { await theAgora.setUp(beforeAfterAll); });
 *   test.afterAll(async () => { await theAgora.tearDown(); });
 */
export class AgoraFile {
  private firstPage: Page | null = null;
  private run: AgoraRun | null = null;
  private failure: Error | null = null;

  constructor(
    private readonly book: ScriptBook | string,
    /**
     * The file's own setup and cleanup (its files, a database connection): once each, with the start and the stop. `needs`:
     * the services besides the agents that its journeys use, waited for at the start ('code-server', 'voice').
     */
    private readonly own: { setUp?: (firstPage: Page) => unknown; tearDown?: (firstPage: Page) => unknown; needs?: AgoraGroup[] } = {},
  ) {}

  /** The Agora steps, in this worker's browser; the start's error when the file's Agora did not start. */
  agora(): FluentTesterAgora {
    return this.started().agora;
  }

  /** This worker's page on the Agora. */
  page(): Page {
    return this.started().page;
  }

  /** The file's beforeAll. Never throws: see the class. */
  async setUp(worker: DataPallasWorker): Promise<void> {
    const file = playwrightTest.info().file;
    const was = AgoraFile.readState();
    const ours = was?.file === file ? was : null;
    if (ours?.error) {
      this.failure = new Error(`The Agora did not start for this file (an earlier worker started it): ${ours.error.message}`);
      if (ours.error.stack) this.failure.stack = `${this.failure.message}\n${ours.error.stack.split('\n').slice(1).join('\n')}`;
      // for the stop after the file's last test
      this.firstPage = await AgoraStart.dataPallasPage(worker, false).catch(() => null);
      return;
    }
    if (ours?.up) {
      try {
        this.firstPage = await AgoraStart.dataPallasPage(worker, false);
        if (await AgoraStart.isUp(this.firstPage)) {
          this.run = await AgoraStart.takeOver(this.book, this.own.needs);
          return;
        }
        console.warn('[agora] the Agora an earlier worker started for this file no longer answers: starting it again');
      } catch (e) {
        this.failure = e as Error; // this worker's: the next one takes the Agora over again
        return;
      }
    }
    if (was && !ours) console.warn(`[agora] ${path.basename(was.file)} left its Agora up (its last afterAll did not run): this start replaces it`);
    const state: AgoraFileState = { file, ownSetUp: ours?.ownSetUp };
    try {
      AgoraFile.writeState(state);
      if (!this.firstPage) this.firstPage = await AgoraStart.dataPallasPage(worker);
      if (!state.ownSetUp) {
        await this.own.setUp?.(this.firstPage);
        state.ownSetUp = true;
        AgoraFile.writeState(state);
      }
      this.run = await AgoraStart.start(this.firstPage, this.book, this.own.needs);
      AgoraFile.writeState({ ...state, up: true });
    } catch (e) {
      this.failure = e as Error;
      AgoraFile.writeState({ ...state, error: { message: this.failure.message, stack: this.failure.stack } });
    }
  }

  /** The file's afterAll: see the class. */
  async tearDown(): Promise<void> {
    if (!AgoraFile.isFilesLastTest()) {
      await AgoraStart.leave(this.run);
      return;
    }
    const state = AgoraFile.readState();
    const ownSetUp = state?.file === playwrightTest.info().file && !!state.ownSetUp;
    try {
      if (this.firstPage) await AgoraStart.stop(this.firstPage, this.run);
      else console.error('[CLEANUP] no DataPallas page in this worker: the Agora is left for the next start to stop');
    } finally {
      try {
        if (ownSetUp && this.firstPage) await this.own.tearDown?.(this.firstPage);
        else if (ownSetUp) console.error('[CLEANUP] no DataPallas page in this worker: the file\'s own cleanup is not done');
      } finally {
        fs.rmSync(AgoraFile.statePath(), { force: true });
      }
    }
  }

  private started(): AgoraRun {
    if (this.run) return this.run;
    throw this.failure ?? new Error('The Agora is not up: the file\'s beforeAll did not run.');
  }

  /**
   * Whether the test that just ran is the last one this run has for its file. Playwright does not say it in public: its
   * worker keeps the file's tests filtered to the ones it was given, the ones still to run (1.41: the test case is
   * TestInfo._test). Without that (another Playwright), every afterAll counts as the file's last: the Agora stops after a
   * failed test and the next worker starts it again.
   */
  private static isFilesLastTest(): boolean {
    const info = playwrightTest.info() as TestInfo & { _test?: TestCase };
    let suite: Suite | undefined = info._test?.parent;
    if (!suite) return true;
    while (suite.parent) suite = suite.parent;
    const tests = suite.allTests();
    return tests[tests.length - 1]?.id === info.testId;
  }

  private static statePath(): string {
    return path.join(playwrightTest.info().project.outputDir, 'agora-file.json');
  }

  private static readState(): AgoraFileState | null {
    try {
      return JSON.parse(fs.readFileSync(AgoraFile.statePath(), 'utf-8')) as AgoraFileState;
    } catch {
      return null;
    }
  }

  private static writeState(state: AgoraFileState): void {
    fs.mkdirSync(path.dirname(AgoraFile.statePath()), { recursive: true });
    fs.writeFileSync(AgoraFile.statePath(), JSON.stringify(state, null, 2));
  }
}
