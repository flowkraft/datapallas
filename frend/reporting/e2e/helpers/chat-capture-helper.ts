// ═══════════════════════════════════════════════════════════════════════════════
// chat-capture-helper — shared machinery for capturing REAL AI Crew agent
// conversations from the FlowKraft Agora (:8440), for the docs.
//
// Extracted from chat2db.screens.ts so BOTH that spec AND chat2agents.screens.ts
// can drive the SAME provisioned Agora the same way. Everything here is
// agent-AGNOSTIC: it keys off the semantic IDs on the shared ChatAgentPage
// component (#chat-input-textarea, #chat-thinking-indicator, #chat-user-last,
// #chat-assistant-last, #chat-last-error / #chat-error-<msg id>, #chat-last-*, #btn-chat-clear…),
// which every chat2<agent> page exposes — so the same ask/capture helpers work
// for Athena (Chat2DB) AND Hephaestus/Hermes/Apollo/Pythia/Mnemosyne (their own
// chat2<agent> pages in OUR app — no Element Web / Matrix automation).
//
// Requires E2E_AI_API_KEY and E2E_AI_MODEL at run time (+ Docker for the Agora). Same posture as the
// original: best-effort against the live :8440 UI; run headed and adjust if a step
// misses.
// ═══════════════════════════════════════════════════════════════════════════════

import { Browser, Page } from '@playwright/test';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

import { Constants } from '../utils/constants';
import { FluentTester } from './fluent-tester';
import { SelfServicePortalsTestHelper } from './areas/self-service-portals-test-helper';
import { captureDocsScreenshotOfElement } from '../utils/docs-screenshot-helper';

// ── AGORA ────────────────────────────────────────────────────────────────────
export const AGORA_APP_ID = 'flowkraft-data-canvas';
export const AGORA_BASE_URL = 'http://localhost:8440';
export const CHAT2DB_URL = `${AGORA_BASE_URL}/chat2db`;
export const AGENTS_URL = `${AGORA_BASE_URL}/agents`;
/** URL of an agent's own chat page in the Agora, e.g. agentChatUrl('mnemo'). */
export const agentChatUrl = (slug: string) => `${AGORA_BASE_URL}/chat2${slug}`;
/** URL that opens an agent's chat box (Athena, Hephaestus, Hermes, Apollo), e.g. windowChatUrl('hermes'). */
export const windowChatUrl = (agent: string) => `${AGORA_BASE_URL}/agents?chat=${agent}`;
/** The newest Q/A pair of the Agora window's chat box (components/hub-window/ChatPanel.tsx), for captureQAPair. */
export const WINDOW_QA = {
  user: '[data-testid="hub-chat"] [data-testid="hub-chat-line"][data-role="user"][data-last="true"]',
  assistant: '[data-testid="hub-chat"] [data-testid="hub-chat-line"][data-role="assistant"][data-last="true"]',
};

export const VIEWPORT = { width: 1500, height: 980 };

// ── The AI account (the agents' LLM): OpenCode Go unless E2E_AI_ACCOUNT names another (an id of AI Providers) ──
export const E2E_AI_ACCOUNT = process.env.E2E_AI_ACCOUNT || 'opencode-go';
export const E2E_AI_MODEL = process.env.E2E_AI_MODEL || ''; // one of the account's models; set it with the key
export const E2E_AI_API_KEY = process.env.E2E_AI_API_KEY || ''; // supply at run time; empty = skip

/** Every error box of the chat: the newest answer's (#chat-last-error) and the older ones' (chat-error-<msg id>). */
export const CHAT_ERROR_BOXES = '[id^="chat-error-"], #chat-last-error';

/** `<base>` → `<base>-dp.png` (writes beside the original for review). */
export const dp = (base: string) => `${base}-dp.png`;

/** What to wait for after a prompt: plain text, or a rendered PlantUML/chart/table. */
export type Settle = 'text' | 'diagram' | 'chart' | 'table';

// ── Setting up the agents ───────────────────────────────────────────────────────
// The agents run on Letta Code: the Agora creates them by itself when Letta Code is ready, and writes a new agent's memory
// once (no Provision button; an agent that exists keeps its own memory), and a provider key is saved in AI Providers (the navbar gear, Team & AI Settings), where the Agora's key-proxy
// keeps it (no `.env`, never shown again).

/**
 * Open Team & AI Settings (AI Providers) from the navbar gear and report whether it opened. MUST be on /agents.
 *
 * The gear is in the server's HTML, and its click does something only once React has hydrated it: a click before that
 * is lost and the menu never opens. `next dev` (the e2e loop) sends a page's code after its HTML: the Agora's e2e start
 * clicked 0.8 s after domcontentloaded and the menu never came (2026-12-04). React marks each element it hydrates
 * with its props (`__reactProps$<id>`), so the click waits for that mark on the gear.
 */
export async function openSettingsDialog(page: Page): Promise<boolean> {
  const gearWorks = await page
    .waitForFunction(() => {
      const gear = document.querySelector('#navbar-settings-button');
      return !!gear && Object.keys(gear).some((k) => k.startsWith('__reactProps$'));
    }, null, { timeout: 10_000 })
    .then(() => true, () => false);
  if (!gearWorks) {
    console.warn('[cfg] Settings did not open: no navbar gear React had hydrated within 10 s (is the page on /agents?)');
    return false;
  }
  await page.locator('#navbar-settings-button').click({ timeout: 10_000 }).catch(() => {});
  await page.locator('#settings-team-ai-button').click({ timeout: 10_000 }).catch(() => {});
  // It opens with the accounts, or says that they cannot be read.
  return page
    .locator('#ai-providers, #ai-providers-unread')
    .waitFor({ state: 'visible', timeout: 10_000 })
    .then(() => true)
    .catch(() => {
      console.warn('[cfg] Settings did not open (is the page on /agents?)');
      return false;
    });
}

/** An AI Providers account to connect: its id, its key, and its address (Other only). */
export type AiAccount = { account: string; key: string; baseUrl?: string };

/**
 * With Settings open: save the key (and the address, for Other) on the account, then make the model the agents' main model.
 * By default the run's E2E_AI_ACCOUNT with E2E_AI_API_KEY and E2E_AI_MODEL; the Agora specs give the scripted provider.
 * Throws on any step that doesn't take when a key is given. Leaves the dialog open.
 */
export async function configureAiProvider(
  page: Page,
  model: string = E2E_AI_MODEL,
  ai: AiAccount = { account: E2E_AI_ACCOUNT, key: E2E_AI_API_KEY },
): Promise<void> {
  const { account: accountId, key, baseUrl } = ai;
  const strict = !!key;
  const t0 = Date.now();
  const mark = (label: string) => console.log(`[cfg +${((Date.now() - t0) / 1000).toFixed(1)}s] ${label}`);

  // the accounts not connected yet are one dropdown: the account picked there shows its key form (connected already: no option, its line is there)
  await page.locator('#ai-account-pick').selectOption(accountId, { timeout: 6000 }).catch(() => {});
  const account = page.locator(`#ai-account-${accountId}`);
  await account.waitFor({ state: 'visible', timeout: 8000 });
  await account.scrollIntoViewIfNeeded().catch(() => {});
  mark(`account ${accountId} shown`);

  if (!strict) {
    console.warn('[cfg] no key given (E2E_AI_API_KEY empty) — skipping key/model.');
    return;
  }

  if (!model) throw new Error('[cfg] E2E_AI_MODEL is not set: name one of the account\'s models (Settings > AI Providers lists them).');
  // Connected already (the Agora's volumes keep its accounts from one start to the next): its key form opens with Change key,
  // the address in it as saved. Its "connected" mark is there before Save too, so Save took when the form closes.
  const changing = (await page.locator(`#ai-account-status-${accountId}[data-connected="true"]`).count()) > 0;
  if (changing) {
    await page.locator(`#ai-account-change-key-${accountId}`).click({ timeout: 6000 });
    await page.locator(`#ai-account-change-form-${accountId}`).waitFor({ state: 'visible', timeout: 6000 });
  }
  if (baseUrl) await page.locator(`#ai-account-base-url-${accountId}`).fill(baseUrl);
  const keyInput = page.locator(`#ai-account-key-${accountId}`);
  await keyInput.fill(key);
  if (!(await keyInput.inputValue())) throw new Error('[cfg] API key field did not populate');
  await page.locator(`#ai-account-save-${accountId}`).click({ timeout: 6000 });
  if (changing) {
    await page
      .locator(`#ai-account-change-form-${accountId}`)
      .waitFor({ state: 'detached', timeout: 20_000 })
      .catch(() => { throw new Error(`[cfg] the ${accountId} account's new key was not saved (its Change key form stayed open).`); });
  }
  await page
    .locator(`#ai-account-status-${accountId}[data-connected="true"]`)
    .waitFor({ state: 'visible', timeout: 20_000 })
    .catch(() => { throw new Error(`[cfg] the ${accountId} account did not show "connected" after Save.`); });
  mark(changing ? 'key saved again on the connected account (kept by the key-proxy)' : 'key saved (kept by the key-proxy)');

  // Change opens the models window: the model searched, then Use and Yes make it the default at once (the window closes)
  await page.locator('#ai-main-model-change').click({ timeout: 6000 });
  const win = page.locator('[data-testid="model-picker"]');
  await win.locator('[data-testid="model-search"]').fill(model);
  const row = win.locator(`[data-testid="model-row"][data-account="${accountId}"][data-model="${model}"]`).first();
  await row.waitFor({ state: 'visible', timeout: 30_000 })
    .catch(() => { throw new Error(`[cfg] the models window does not list "${model}" for ${accountId}.`); });
  if (await row.locator('[data-testid="model-current"]').count()) await win.locator('[data-testid="model-picker-close"]').click();
  else {
    await row.locator('[data-testid="model-use"]').click({ timeout: 6000 });
    await row.locator('[data-testid="sure-yes"]').click({ timeout: 6000 });
    await win.waitFor({ state: 'detached', timeout: 120_000 })
      .catch(() => { throw new Error(`[cfg] "${model}" did not become the default (the models window stayed open).`); });
  }
  await page
    .waitForFunction(
      (m) => (document.querySelector('#ai-main-model-current')?.textContent || '').includes(m),
      model,
      { timeout: 120_000 },
    )
    .catch(() => { throw new Error(`[cfg] the agents' main model did not become "${model}".`); });
  mark(`main model = ${model}`);
  // Assign to agents opens the agents' list, all of them ticked; Apply gives them the default (disabled while none is set up yet:
  // they get the default when they are)
  await page.locator('#ai-assign-button').click({ timeout: 6000 });
  const apply = page.locator('#ai-main-model-apply');
  await apply.waitFor({ state: 'visible', timeout: 6000 });
  await page.waitForFunction(() => !document.querySelector('#ai-assign-menu .loading'), null, { timeout: 30_000 }).catch(() => {});
  if (await apply.isEnabled()) {
    await apply.click({ timeout: 6000 });
    await page.locator('#ai-assign-menu').waitFor({ state: 'detached', timeout: 120_000 })
      .catch(() => { throw new Error(`[cfg] Assign to agents did not give "${model}" to every agent.`); });
    mark('given to the agents');
  } else {
    await page.locator('#ai-assign-cancel').click({ timeout: 6000 });
    mark('no agent set up yet: they get the default when they are');
  }
}

/** What /api/agents-lc answers: the shown agents' cards and the state of the sync. */
export type AgentsOverview = {
  cards: { key: string; created: boolean }[];
  sync: { phase: string; ready: boolean; errors: { key: string; error: string }[] } | null;
};

/**
 * Wait until the Agora has set up its agents on Letta Code (the sync it runs by itself when Letta Code is ready):
 * the sync done, Letta Code ready, every shown agent created. Throws when time ran out, or when DataPallas could not set
 * up the agents' services.
 * - The Agora opens first: DataPallas sets the agents' services up after it, in the background (the 'agents' group, with
 *   Chat2DB: waitForAgoraGroup). So the wait first follows that group, as long as the Agora's start itself was allowed
 *   before, when it waited for them. Chat2DB is ready with it.
 * - Then the sync: 5 min, or E2E_AGENTS_SETUP_MS when the lane gives one: the Windows VM lanes do, because their Docker
 *   Desktop runs inside the VM (nested virtualization) and the Agora's first start needs about 14 min there.
 * - A failed sync does not end the wait: the Agora tries it again by itself (after 30 s, 1, 2, 5, then every 10 min:
 *   startupSync.ts), as it often fails once while the agents' services are still settling. Its errors are reported
 *   only when time runs out.
 */
export async function waitForAgentsSetUp(
  page: Page,
  timeoutMs = Number(process.env.E2E_AGENTS_SETUP_MS) || 300_000,
): Promise<AgentsOverview> {
  await waitForAgoraGroup(page, 'agents');
  const until = Date.now() + timeoutMs;
  let last: AgentsOverview | null = null;
  while (Date.now() < until) {
    const r = await page.request.get(`${AGORA_BASE_URL}/api/agents-lc`).catch(() => null);
    if (r?.ok()) {
      last = (await r.json()) as AgentsOverview;
      if (last.sync?.phase === 'done' && last.sync.ready && last.cards.length && last.cards.every((c) => c.created)) {
        return last;
      }
    }
    await page.waitForTimeout(3000);
  }
  if (last?.sync?.phase === 'failed') {
    throw new Error(`Setting up the agents failed, and so did its retries within ${timeoutMs / 1000}s: ${last.sync.errors.map((e) => `${e.key}: ${e.error}`).join('; ')}`);
  }
  throw new Error(`The agents were not set up within ${timeoutMs / 1000}s (last sync state: ${JSON.stringify(last?.sync ?? null)})`);
}

/*
 * The Agora opens first; DataPallas sets its other services up after it, in the background, one group after the other
 * (AgoraBackgroundSetup.java says why): the agents (key-proxy, Letta Code, Chat2DB), then Code Server, then voice
 * (LiveKit, the voice worker). A spec that uses one of them right after the Agora opens waits for its group first, never
 * with a fixed sleep: the agents through waitForAgentsSetUp (every Agora start does), Code Server and voice through
 * AgoraFile's `needs` (fluent-tester-agora.ts).
 */
export type AgoraGroup = 'agents' | 'code-server' | 'voice';
type AgoraGroupState = { state: 'waiting' | 'setting-up' | 'started' | 'failed'; downloadsOrBuildsImages: boolean; reason?: string };

/** DataPallas's account of the groups, in the Agora's folder of the DataPallas under test (the Agora reads it at /agora). */
const agoraBackgroundSetupFile = (): string | null =>
  process.env.PORTABLE_EXECUTABLE_DIR
    ? path.join(process.env.PORTABLE_EXECUTABLE_DIR, '_apps', 'flowkraft', 'agora', '.agora-background-setup.json')
    : null;

/**
 * How the group's setup goes ("started": its services answer), or null when DataPallas sets nothing up in the background:
 * no file, because the Agora is stopped (a stop deletes it), or was started with compose, whose depends_on starts it all.
 */
export function agoraGroupState(group: AgoraGroup): AgoraGroupState | null {
  const file = agoraBackgroundSetupFile();
  if (!file) return null;
  try {
    return (JSON.parse(fs.readFileSync(file, 'utf-8')) as { groups?: Record<string, AgoraGroupState> }).groups?.[group] ?? null;
  } catch {
    return null; // no file (DataPallas writes it whole: a temporary file moved over it)
  }
}

/**
 * Waits until DataPallas has set this group up after the Agora. A first start downloads or builds the group's images
 * first, which the Agora's start itself waited for before, so the wait may last as long as a start
 * (SelfServicePortalsTestHelper.startApp's Constants.DELAY_FIVE_THOUSANDS_SECONDS). It fails at once when the group's setup
 * failed, with DataPallas's reason. Voice has no healthcheck, so its "started" only says its containers run: then the
 * Agora's own voice check is asked until it says yes (voiceAnswers), at most 2 min.
 */
export async function waitForAgoraGroup(
  page: Page,
  group: AgoraGroup,
  timeoutMs = Constants.capWait(Constants.DELAY_FIVE_THOUSANDS_SECONDS) ?? Constants.DELAY_FIVE_THOUSANDS_SECONDS,
): Promise<void> {
  const until = Date.now() + timeoutMs;
  for (let state = agoraGroupState(group); state && state.state !== 'started'; state = agoraGroupState(group)) {
    if (state.state === 'failed') throw new Error(`DataPallas could not set up the Agora's ${group}: ${state.reason || 'no reason given'}`);
    if (Date.now() > until) {
      throw new Error(`DataPallas did not set up the Agora's ${group} within ${timeoutMs / 1000}s (${state.state}${state.downloadsOrBuildsImages ? ', downloading or building its images' : ''})`);
    }
    await page.waitForTimeout(3000);
  }
  if (group !== 'voice') return;
  const voiceUntil = Date.now() + 120_000;
  while (!voiceAnswers()) {
    if (Date.now() > voiceUntil) throw new Error('The Agora\'s voice did not answer within 2 min after DataPallas set it up (LiveKit or the voice worker).');
    await page.waitForTimeout(2000);
  }
}

/**
 * The Agora's own voice check (src/services/voice/livekit.ts voiceIsUp: LiveKit and the voice worker both answer), asked
 * inside the Agora's container, because the voice worker publishes no port. While it says no, a call or Read it aloud
 * gets "We are still preparing voice".
 */
function voiceAnswers(): boolean {
  const check =
    "const answers = (u) => fetch(u, { signal: AbortSignal.timeout(2000) }).then(() => true, () => false);" +
    "Promise.all([answers(process.env.LIVEKIT_INTERNAL_URL || 'http://datapallas-agora-lk:7880')," +
    " answers(new URL(process.env.VOICE_SAY_URL || 'http://datapallas-agora-vw:8082/say').origin)])" +
    ".then(([liveKit, worker]) => process.exit(liveKit && worker ? 0 : 1));";
  return spawnSync('docker', ['exec', 'datapallas-agora-fe', 'node', '-e', check], { timeout: 20_000 }).status === 0;
}

/**
 * Boot the Agora (Electron app → external :8440 browser), connect the AI account's key and model as the agents' main
 * model and wait for the agents. Returns the external browser + the :8440 page. Requires E2E_AI_API_KEY and E2E_AI_MODEL.
 * Does NOT capture the 000_* setup shots — those already come from chat2db.screens.ts.
 */
export async function bootAgoraWithAgents(
  firstPage: Page,
): Promise<{ externalBrowser: Browser; page: Page }> {
  if (!E2E_AI_API_KEY || !E2E_AI_MODEL) {
    throw new Error(
      'E2E_AI_API_KEY or E2E_AI_MODEL is not set — the agent conversations cannot run. ' +
      'Re-run with E2E_AI_API_KEY=<key> E2E_AI_MODEL=<model> (E2E_AI_ACCOUNT optional, OpenCode Go by default).',
    );
  }

  // Start the Agora app from the DataPallas desktop UI (Apps screen).
  await SelfServicePortalsTestHelper.startApp(
    new FluentTester(firstPage).gotoApps(),
    AGORA_APP_ID,
  );
  await new FluentTester(firstPage).waitOnElementToBecomeVisible(`#btnLaunch_${AGORA_APP_ID}`);

  const ext = await SelfServicePortalsTestHelper.createExternalBrowser(false, { viewport: VIEWPORT });
  const page = ext.page;
  await SelfServicePortalsTestHelper.waitForServerReady(page, AGORA_BASE_URL);

  await page.goto(AGENTS_URL, { waitUntil: 'networkidle' });
  await page.locator('#agents-page-heading').waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});

  if (!(await openSettingsDialog(page))) {
    throw new Error('Settings did not open on /agents — cannot connect the AI account key.');
  }
  await configureAiProvider(page);
  await page.keyboard.press('Escape').catch(() => {});
  await waitForAgentsSetUp(page);

  return { externalBrowser: ext.browser, page };
}

/** Close the external browser + stop the Agora app. Best-effort (for finally blocks). */
export async function teardownAgora(firstPage: Page, externalBrowser: Browser | null): Promise<void> {
  if (externalBrowser) {
    await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser).catch((e) =>
      console.error('[CLEANUP] close browser:', e));
  }
  try {
    await SelfServicePortalsTestHelper.stopApp(
      new FluentTester(firstPage).gotoApps(),
      AGORA_APP_ID,
    );
  } catch (e) {
    console.error('[CLEANUP] stop Agora:', e);
  }
}

// ── Chat driving + capture (agent-agnostic) ─────────────────────────────────────

/** Connect the Chat2DB screen to a DB connection (Athena/data questions only). */
export async function connectChat2db(page: Page, connectionCode?: string): Promise<void> {
  await page.goto(CHAT2DB_URL, { waitUntil: 'networkidle' });
  await page.locator('#database-selector').waitFor({ state: 'visible', timeout: 10_000 });
  if (connectionCode) {
    await page.locator('#database-selector').selectOption(connectionCode).catch(() => {});
  }
  // Send Tables ON so Athena gets schema context.
  const sendTables = page.locator('#chat-send-tables');
  if (await sendTables.isVisible({ timeout: 1500 }).catch(() => false)) {
    if (!(await sendTables.isChecked().catch(() => false))) await sendTables.check().catch(() => {});
  }
  await page.locator('#btn-connect-database').click({ timeout: 6000 }).catch(() => {});
  await page.locator('#connection-status').waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(1200);
}

/**
 * Send a prompt to the currently-open chat, wait for the reply (+ its rendered
 * visual for non-text settles), and return the assistant's text. Works on ANY
 * chat2<agent> page — all share these ids via ChatAgentPage.
 */
export async function askAgent(page: Page, prompt: string, settle: Settle): Promise<string> {
  await page.locator('#chat-input-textarea').fill(prompt);
  await page.locator('#chat-input-textarea').press('Enter');
  await page.locator('#chat-thinking-indicator').waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
  await page.locator('#chat-thinking-indicator').waitFor({ state: 'hidden', timeout: 180_000 }).catch(() => {});
  const settleId: Record<Settle, string | null> = {
    text: null, diagram: '#chat-last-plantuml', chart: '#chat-last-viz', table: '#chat-last-table',
  };
  if (settleId[settle]) {
    await page.locator(settleId[settle]!).waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
  }
  await page.waitForTimeout(1200);
  return page.locator('#chat-assistant-last').innerText({ timeout: 5_000 }).catch(() => '');
}

/**
 * Ask a prompt and retry (up to `maxTries`) until the answer is CLEAN — no
 * a new error box, plus SQL / table when required. Backs off long on
 * provider/rate-limit errors, short on plain errors. Skips the "failure then
 * correction" theater of the simulated demos: it just re-asks the same clean
 * question until a good answer lands. Clears the chat between tries so each
 * capture is a fresh, single Q/A pair.
 */
export async function askUntilClean(
  page: Page,
  label: string,
  prompt: string,
  settle: Settle,
  opts: { needSql?: boolean; needTable?: boolean; maxTries?: number; clearBetween?: boolean } = {},
): Promise<boolean> {
  const needSql = opts.needSql ?? false;
  const needTable = opts.needTable ?? (settle === 'table');
  const maxTries = opts.maxTries ?? 5;
  const clearBetween = opts.clearBetween ?? true;

  let clean = false;
  for (let attempt = 1; attempt <= maxTries && !clean; attempt++) {
    const errBefore = await page.locator(CHAT_ERROR_BOXES).count().catch(() => 0);
    await askAgent(page, prompt, settle);
    const noError = (await page.locator(CHAT_ERROR_BOXES).count().catch(() => 0)) <= errBefore;
    const hasSql = needSql ? (await page.locator('#chat-last-sql').count().catch(() => 0)) > 0 : true;
    const hasTable = needTable ? (await page.locator('#chat-last-table').count().catch(() => 0)) > 0 : true;
    clean = noError && hasSql && hasTable;
    console.log(`[chat:${label}] try ${attempt}/${maxTries}: noError=${noError} hasSql=${hasSql} hasTable=${hasTable} → ${clean ? 'CLEAN ✔' : 'retry'}`);
    if (clean || attempt >= maxTries) break;

    const errText = await page.locator('#chat-last-error').innerText({ timeout: 2_000 }).catch(() => '');
    const providerErr = /went wrong|too many|rate|timeout|try again|unavailable|overloaded/i.test(errText);
    const backoffMs = providerErr ? 60_000 : 8_000;
    console.log(`[chat:${label}] ${providerErr ? 'PROVIDER/rate-limit' : 'plain'} error — backing off ${backoffMs / 1000}s`);
    await page.waitForTimeout(backoffMs);
    // Re-ask from a clean slate so the captured pair is a single Q/A (not a stack of retries).
    if (clearBetween) await clearChat(page).catch(() => {});
  }
  if (!clean) {
    console.warn(`[chat:${label}] STILL not clean after ${maxTries} tries.`);
  }
  return clean;
}

/** Clear the current chat (reset to an empty conversation) via the clear button. */
export async function clearChat(page: Page): Promise<void> {
  const clearBtn = page.locator('#btn-chat-clear');
  if (!(await clearBtn.isVisible({ timeout: 1500 }).catch(() => false))) return;
  await clearBtn.click().catch(() => {});
  await page.locator('#btn-chat-clear-confirm').click({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(800);
}

/**
 * Capture the latest Q/A pair (last user + last assistant message) as a tight
 * element screenshot — wraps them in a temporary #__qa-shot div, un-clips clipping
 * ancestors, hides the fixed navbar/toaster so scroll-stitching doesn't stripe the
 * image, shoots, then restores everything. Works on any chat2<agent> page, and in the Agora window's chat box
 * with `sel` = WINDOW_QA.
 */
export async function captureQAPair(
  page: Page,
  name: string,
  dir?: string,
  sel: { user: string; assistant: string } = { user: '#chat-user-last', assistant: '#chat-assistant-last' },
): Promise<void> {
  const wrapped = await page.evaluate((s) => {
    const u = document.querySelector(s.user) as HTMLElement | null;
    const a = document.querySelector(s.assistant) as HTMLElement | null;
    if (!u || !a || !u.parentNode) return false;
    const uFirst = (u.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const start = uFirst ? u : a;
    const end = uFirst ? a : u;
    const wrap = document.createElement('div');
    wrap.id = '__qa-shot';
    wrap.style.cssText =
      'display:flex;flex-direction:column;gap:16px;padding:20px;' +
      'background:' + (getComputedStyle(document.body).backgroundColor || '#0b0b0b') + ';';
    start.parentNode!.insertBefore(wrap, start);
    const nodes: Node[] = [];
    let n: Node | null = start;
    while (n) { nodes.push(n); if (n === end) break; n = (n as ChildNode).nextSibling; }
    nodes.forEach((nd) => wrap.appendChild(nd));
    const clipRestore: Array<{ el: HTMLElement; o: string; oy: string; mh: string; h: string }> = [];
    let p: HTMLElement | null = wrap.parentElement;
    while (p && p !== document.body) {
      clipRestore.push({ el: p, o: p.style.overflow, oy: p.style.overflowY, mh: p.style.maxHeight, h: p.style.height });
      p.style.overflow = 'visible'; p.style.overflowY = 'visible'; p.style.maxHeight = 'none'; p.style.height = 'auto';
      p = p.parentElement;
    }
    (window as any).__qaClipRestore = clipRestore;
    ['app-navbar', 'app-toaster'].forEach((cid) => {
      const el = document.getElementById(cid) as HTMLElement | null;
      if (el) { el.dataset.qaPrevDisplay = el.style.display; el.style.display = 'none'; }
    });
    return true;
  }, sel);

  if (!wrapped) {
    console.warn(`[shot] ${name}: last Q/A pair not found — skipped`);
    return;
  }

  try {
    await page.waitForTimeout(400);
    await captureDocsScreenshotOfElement(page, dp(name), '#__qa-shot', { outDir: dir, trimBottomEmpty: true });
  } finally {
    await page.evaluate(() => {
      const wrap = document.getElementById('__qa-shot');
      if (wrap && wrap.parentNode) {
        while (wrap.firstChild) wrap.parentNode.insertBefore(wrap.firstChild, wrap);
        wrap.remove();
      }
      ((window as any).__qaClipRestore || []).forEach((s: any) => {
        const h = s.el as HTMLElement;
        h.style.overflow = s.o || ''; h.style.overflowY = s.oy || ''; h.style.maxHeight = s.mh || ''; h.style.height = s.h || '';
      });
      delete (window as any).__qaClipRestore;
      ['app-navbar', 'app-toaster'].forEach((cid) => {
        const el = document.getElementById(cid) as HTMLElement | null;
        if (el) { el.style.display = el.dataset.qaPrevDisplay || ''; delete el.dataset.qaPrevDisplay; }
      });
    }).catch(() => {});
    await page.waitForTimeout(150);
  }
}
