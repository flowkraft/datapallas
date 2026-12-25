// ═══════════════════════════════════════════════════════════════════════════════
// SCREENSHOTS — Data Exploration docs (data-exploration/index.mdx, canvas.mdx,
//               chat2db-ai.mdx)  — Chat2DB AI flow against the bundled Northwind
// ═══════════════════════════════════════════════════════════════════════════════
//
// This spec captures the screenshots the three Data-Exploration docs need that are
// NOT already produced elsewhere — i.e. the Chat2DB AI flow. The canvas shots are
// already captured by canvas.screens.ts and are only CROSS-REFERENCED here (see the
// "CANVAS CROSS-REFS" comment block in BLOCK A).
//
// ── FULL INVENTORY (which spec owns which shot) ─────────────────────────────────
//
//   canvas.mdx + index.mdx — Explore Data Canvas (ALREADY captured by canvas.screens.ts):
//     300_05_apps-launch.png · 300_10_canvas-empty.png · 300_20_drop-cube-widget.png ·
//     300_00_explore-data-canvas-overview.png
//       → run `canvas.screens.ts` for these (do NOT duplicate here).
//
//   chat2db-ai.mdx — Chat2DB setup screens (THIS spec, BLOCK A) under artificial-intelligence/:
//     000_00 / 000_01 goto-chat2db-app · 000_02 start-chat2db-app · 000_03 api_key ·
//     000_20 flowkrafts-ai-crew · 000_02a agora-launched · 000_02b chat2db-initial ·
//     000_02c llm-providers (AI Providers). No 000_05 / 000_10 any more: the agents are set up
//     by the Agora itself (no Update Agents tab, no provisioning log).
//
//   chat2db-ai.mdx + index.mdx — Chat2DB conversations (THIS spec, BLOCK B):
//     The 11 <ChatDemo variant="explore-*"> turns are currently inline React/SVG
//     reconstructions. BLOCK B drives the REAL Chat2DB app (Athena) and captures each
//     turn as a real screenshot (250_*). Two of them are the index.mdx heroes that
//     already exist as PNGs: 250_00_chat2db-er-diagram-light, 250_05_chat2db-pie-chart-light.
//
// ── DETERMINISM / WHY -dp ───────────────────────────────────────────────────────
// AI output is non-deterministic, so BLOCK B is a "run → review → commit" flow, NOT
// a CI-idempotent capture like the others. Every shot is written with a `-dp` suffix
// (next to any existing original) so you compare/approve before dropping the suffix —
// same convention as samples.screens.ts / quickstart.screens.ts.
//
// ── The AI account (Athena's model) ─────────────────────────────────────────────
// Athena's model is set in the Agora's AI Providers (Settings on /agents) with an account's
// key (OpenCode Go by default). Provide it via env at run time — NEVER hard-code it:
//     cross-env E2E_AI_API_KEY=<key> E2E_AI_MODEL=<model> [E2E_AI_ACCOUNT=opencode-go] ...
// (Athena reasons over the schema only; the Chat2DB UI runs the SQL she writes against your connection, so
// results still render. That's the privacy
// model the doc describes.)
//
// HOW TO RUN (two tests live here, an ORDERED PAIR — the first sets up the shared Agora
// once and the second reuses it, so they must run together in order; both need a REAL
// E2E_AI_API_KEY and E2E_AI_MODEL for the live Chat2DB conversations):
//   cd frend/reporting
//   npm run custom:start-server-and-e2e-electron-screens-grep   # E2E_GREP="Leo adaptive exploration|Northwind two-act"
//   Run the PAIR — the two-act test on its own finds no main model (the setup test is the one
//   that connects the key). Set E2E_AI_API_KEY and E2E_AI_MODEL before running.
//
// ═══════════════════════════════════════════════════════════════════════════════

import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';
import * as path from 'path';

import { electronBeforeAfterAllTest } from '../../../utils/common-setup';
import { Constants } from '../../../utils/constants';
import { FluentTester } from '../../../helpers/fluent-tester';
import { SelfServicePortalsTestHelper } from '../../../helpers/areas/self-service-portals-test-helper';
import {
  DOCS_IMAGES_DIR,
  captureDocsScreenshot,
  captureDocsScreenshotOfElement,
  captureDocsScreenshotWithHighlights,
  hideToastsForScreenshots,
} from '../../../utils/docs-screenshot-helper';
import {
  addCubeToCanvas,
  addUIElement,
  askCube,
  assertWidgetRenders,
  createFreshCanvas,
  getLastWidgetId,
  openDisplayTab,
  publishDashboard,
  runSqlQuery,
  switchToWidget,
  type WidgetType,
} from '../../../helpers/explore-data-test-helper';
import { setValueFormat, setWidgetTitle } from '../../../helpers/widget-settings-helper';
import { placeWidget, type GridPos } from '../../../helpers/widget-place-helper';
import { captureStep, leaveWidgets } from '../../../helpers/canvas-pictures-helper';
// Shared Agora / chat machinery (also used by chat2agents.screens.ts). The
// divergent captureQAPair (justQAPair full-app branch), connectChat2db (pickerShot)
// and askAthena stay LOCAL below.
import {
  CHAT_ERROR_BOXES,
  AGORA_APP_ID,
  AGORA_BASE_URL,
  CHAT2DB_URL,
  AGENTS_URL,
  VIEWPORT,
  E2E_AI_API_KEY,
  E2E_AI_ACCOUNT,
  dp,
  openSettingsDialog,
  configureAiProvider,
  waitForAgentsSetUp,
  type Settle,
} from '../../../helpers/chat-capture-helper';

// Agora constants (AGORA_APP_ID, AGORA_BASE_URL, CHAT2DB_URL, AGENTS_URL,
// VIEWPORT), the AI account config (E2E_AI_ACCOUNT/MODEL/API_KEY) and dp() are
// imported from chat-capture-helper above (shared with chat2agents.screens.ts).

// ── OUTPUT DIRS ───────────────────────────────────────────────────────────────
// 000_* live under public/images/docs/artificial-intelligence/, the 250_* under
// public/images/docs/ (root).
const AI_DIR = path.join(DOCS_IMAGES_DIR, 'artificial-intelligence');

// ── Canvas (Act 2 of the two-act video) constants ──────────────────────────────
const DATA_CANVAS_URL = `${AGORA_BASE_URL}/explore-data`;
// Both Chat (Act 1) and Canvas (Act 2) run on the bundled read-only DuckDB Northwind sample
// (ships with DataPallas — no create/delete). Its one bundled cube is `northwind-warehouse`
// (OLAP star schema over the view vw_sales_detail: pre-computed NetRevenue/GrossRevenue,
// a Year→YearQuarter→MonthName time hierarchy, denormalized Category/Product/Customer dims).
const SAMPLE_DUCKDB_CONNECTION_CODE = 'rbt-sample-northwind-duckdb-4f2';

// Top-20% customer revenue share (a ratio → NOT a cube measure): the ONE widget the cube can't
// express, so it's a Finetune SQL query over the DuckDB warehouse view vw_sales_detail — the case
// Athena flags in the priming exchange. DuckDB window functions (NTILE) rank customers into
// quintiles; the KPI is the top quintile's SHARE of net revenue, returned as a fraction (0–1) so
// the widget's Percent format renders it as a %. Used as the deterministic FALLBACK when Athena's
// own answered SQL can't be reused (so the widget always builds).
const SQL_PARETO = `WITH customer_rev AS (
  SELECT customer_name, SUM(net_revenue) AS rev
  FROM vw_sales_detail
  GROUP BY customer_name
),
ranked AS (
  SELECT rev, NTILE(5) OVER (ORDER BY rev DESC) AS quintile
  FROM customer_rev
)
SELECT ROUND(SUM(CASE WHEN quintile = 1 THEN rev ELSE 0 END) / NULLIF(SUM(rev), 0), 4) AS top_20pct_revenue_share
FROM ranked`;

/** Where each widget stands. Every one is put in its place before the next is added, so all of them stay in the picture. */
const PLACES = {
  title: { x: 0, y: 0, w: 12, h: 2 },
  revenue: { x: 0, y: 2, w: 4, h: 2 },
  sales: { x: 4, y: 2, w: 4, h: 2 },
  pareto: { x: 8, y: 2, w: 4, h: 2 },
  trend: { x: 0, y: 4, w: 12, h: 2 },
  categories: { x: 0, y: 6, w: 5, h: 3 },
  products: { x: 5, y: 6, w: 7, h: 3 },
} satisfies Record<string, GridPos>;

// ── Turn shape for the Chat2DB conversation (driven turn-by-turn below) ─────────
// `capture` = output basename (root images/docs); `reply` drives the per-turn wait.
// The exploration is ADAPTIVE (Leo picks from Athena's live suggestions), and a
// mid-conversation session boundary clears the chat so Athena recalls the thread
// from her persistent Letta memory — the "stepped away and came back" beat.
interface Turn {
  variant: string;
  prompt: string;
  capture: string;
  reply: 'text' | 'diagram' | 'table' | 'chart';
  newSession?: boolean;
  expandSql?: boolean; // expand the "Show SQL" block before this shot (proves Athena wrote the SQL)
}

electronBeforeAfterAllTest(
  'Data Exploration — Chat2DB setup, agents + Leo adaptive exploration (with memory)',
  async ({ beforeAfterEach: firstPage }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    let externalBrowser: Browser | null = null;
    // The Chat2DB story runs on the BUNDLED DuckDB Northwind sample — it already exists.
    const connCode = SAMPLE_DUCKDB_CONNECTION_CODE;

    try {
      // The ordered suite's setup: this test connects the AI account's key as the agents' main model
      // and waits for the agents; tests 2 & 3 then reuse them.

      // ───────────────────────────────────────────────────────────────────────
      // BLOCK 0 — canvas.mdx walkthrough (captured by canvas.screens.ts, NOT here).
      // Listed as explicit steps so this file is a complete map of EVERY
      // Data-Exploration screenshot. canvas.screens.ts drives the same
      // flowkraft-data-canvas app at :8440/explore-data via the explore-data-test-helper
      // helpers (createFreshCanvas, addCubeToCanvas, selectCubeFields, …).
      // ───────────────────────────────────────────────────────────────────────
      //
      // STEP (canvas · Step 1 "Start the Canvas App and Launch It")
      //   300_05_apps-launch.png
      //   → run canvas.screens.ts ("Canvas — docs screenshots") to generate 300_05_apps-launch.png
      //
      // STEP (canvas · Step 1 "Launch → blank canvas")
      //   300_10_canvas-empty.png
      //   → run canvas.screens.ts to generate 300_10_canvas-empty.png
      //
      // STEP (canvas · Step 2 "Drop a Sample Cube")
      //   300_20_drop-cube-widget.png
      //   → run canvas.screens.ts to generate 300_20_drop-cube-widget.png
      //
      // STEP (canvas · Step 5 "Add a Second Widget"; also the index.mdx hero)
      //   300_00_explore-data-canvas-overview.png
      //   → run canvas.screens.ts to generate 300_00_explore-data-canvas-overview.png

      // ───────────────────────────────────────────────────────────────────────
      // BLOCK A — setup screens (000_*)
      // ───────────────────────────────────────────────────────────────────────

      // No database connection to create or inspect here — the Chat2DB story runs on the BUNDLED
      // DuckDB Northwind sample, which already exists (the two-act test uses the same sample).

      // ── 000_00 / 000_01 — DataPallas (Electron): the "Explore Data & Build
      //    Dashboards" tab where the Chat2DB / Agora app card lives (the entry
      //    point). Ring the tab + the app card + the Start button.
      await new FluentTester(firstPage)
        .gotoDataCanvas() // top menu → Processing → Explore Data tab
        .waitOnElementToBecomeVisible(`#appName_${AGORA_APP_ID}`);
      await hideToastsForScreenshots(firstPage);
      await captureDocsScreenshotWithHighlights(firstPage, dp('000_00_goto-chat2db-app'), [
        { selector: '#tab-btn-cmsWebPortalTab', inset: true },
        `#appName_${AGORA_APP_ID}`,
        `#btnStartStop_${AGORA_APP_ID}`,
      ], AI_DIR);
      console.log(`[A] artificial-intelligence/${dp('000_00_goto-chat2db-app')}`);
      // 000_01 is a second framing of the same entry point — same tab, capture plain
      // (the doc shows two consecutive shots of reaching the app).
      await captureDocsScreenshot(firstPage, dp('000_01_goto-chat2db-app'), AI_DIR);
      console.log(`[A] artificial-intelligence/${dp('000_01_goto-chat2db-app')}`);

      // ── Start the Agora (boots the container; waits "running") ──────────────
      await SelfServicePortalsTestHelper.startApp(
        new FluentTester(firstPage),
        AGORA_APP_ID,
      );
      await new FluentTester(firstPage).waitOnElementToBecomeVisible(`#btnLaunch_${AGORA_APP_ID}`);
      await hideToastsForScreenshots(firstPage);
      // 000_02 — the running app card (Electron). The Agora's own Chat2DB tab is
      // captured from the browser below.
      await captureDocsScreenshot(firstPage, dp('000_02_start-chat2db-app'), AI_DIR);
      console.log(`[A] artificial-intelligence/${dp('000_02_start-chat2db-app')}`);

      // ── External browser → Agora (:8440) ───────────────────────────────────
      const ext = await SelfServicePortalsTestHelper.createExternalBrowser(false, {
        viewport: VIEWPORT,
      });
      externalBrowser = ext.browser;
      const page = ext.page;
      await SelfServicePortalsTestHelper.waitForServerReady(page, AGORA_BASE_URL);

      // ── 000_02a — how the Agora looks the instant it opens: the landing page with the top
      //    menu (Explore Data · Chat2DB · Data Greeks) — the reader's first view of the app.
      await page.goto(AGORA_BASE_URL, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1200);
      await captureDocsScreenshot(page, dp('000_02aagora-launched'), AI_DIR);
      console.log(`[A] artificial-intelligence/${dp('000_02aagora-launched')}`);

      // ── 000_02b — the Chat2DB screen as it first appears: pick the bundled DuckDB sample in
      //    the connection dropdown but do NOT connect yet, so the reader sees the initial screen
      //    with DuckDB selected and the Connect button ready.
      await page.goto(CHAT2DB_URL, { waitUntil: 'networkidle' });
      await page.locator('#database-selector').waitFor({ state: 'visible', timeout: 10_000 });
      await page.locator('#database-selector').selectOption(SAMPLE_DUCKDB_CONNECTION_CODE).catch(() => {});
      await page.waitForTimeout(1000);
      await captureDocsScreenshot(page, dp('000_02b_chat2db-initial'), AI_DIR);
      console.log(`[A] artificial-intelligence/${dp('000_02b_chat2db-initial')}`);

      // ── /agents: its Settings button opens AI Providers (accounts and the agents' main model).
      await page.goto(AGENTS_URL, { waitUntil: 'networkidle' });
      await page.locator('#agents-page-heading').waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});

      const settingsOpen = await openSettingsDialog(page);
      if (settingsOpen) {
        // ── 000_02c — AI Providers BEFORE the key: the Connect an account dropdown (OpenCode Go
        //    first, then OpenRouter, OpenAI, Anthropic, Gemini, Z.ai, Other, Vast.ai).
        await captureDocsScreenshot(page, dp('000_02c_llm-providers'), AI_DIR);
        console.log(`[A] artificial-intelligence/${dp('000_02c_llm-providers')}`);

        // ── 000_03 — the account's key saved (the field never shows it back) and E2E_AI_MODEL as the main model.
        await configureAiProvider(page);
        await redactApiKeyForShot(page);
        await captureDocsScreenshot(page, dp('000_03_api_key'), AI_DIR);
        await unredactApiKey(page);
        console.log(`[A] artificial-intelligence/${dp('000_03_api_key')}`);
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(300);

        if (E2E_AI_API_KEY) {
          // With a key set, the agents MUST come up — so we ASSERT (throw, don't warn) rather
          // than let a broken setup slip through as a green pass.
          await waitForAgentsSetUp(page);
        } else {
          // No key → no main model. We captured the 000_02c/000_03 forms; the hard failure
          // lands at Block B below (so the run can't report a misleading green pass without a key).
          console.warn('[A] E2E_AI_API_KEY empty — captured 000_02c/000_03 forms; no main model set.');
        }
      } else {
        console.warn('[A] Settings did not open — skipping 000_02c/000_03.');
      }

      // ── 000_20 — the AI Crew (The Team: a card per agent) ──
      await page.goto(AGENTS_URL, { waitUntil: 'networkidle' });
      await page.locator('#agents-page-heading').waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await captureDocsScreenshot(page, dp('000_20_flowkrafts-ai-crew'), AI_DIR);
      console.log(`[A] artificial-intelligence/${dp('000_20_flowkrafts-ai-crew')}`);

      // ───────────────────────────────────────────────────────────────────────
      // BLOCK B — the live Chat2DB conversation (250_*): orient → SQL reveal → adaptive
      //           exploration → step-away → memory recall
      // ───────────────────────────────────────────────────────────────────────
      // The conversations ARE the point of this spec. If we can't run them, FAIL —
      // never report a green pass for a run that skipped them.
      if (!E2E_AI_API_KEY) {
        throw new Error(
          'E2E_AI_API_KEY is not set — the main model + the 11 Chat2DB conversations (the entire ' +
          'point of this spec) did NOT run. The setup shots (000_00–000_03) were captured; ' +
          're-run with E2E_AI_API_KEY=<key> E2E_AI_MODEL=<model> (E2E_AI_ACCOUNT optional) to set up ' +
          'Athena and capture the 250_* conversations.',
        );
      }
      await connectChat2db(page, connCode);

      // ── 1 · Meet + orient — Leo introduces himself and asks for the ER diagram.
      const answered = await sendPromptAndWaitReply(page, {
        variant: 'explore-er-diagram', reply: 'diagram',
        prompt: "Hi Athena — I'm Leo. I'm new to this Northwind database and honestly not sure where to start. Could you draw me an ER diagram and walk me through the tables that matter most?",
        capture: '250_00_chat2db-er-diagram-light',
      });
      await captureQAPair(page, '250_00_chat2db-er-diagram-light', false); // 1st exchange → full app (grounds the reader)
      if (!answered) {
        throw new Error("Athena did not answer Leo's ER-diagram question — check the main model (E2E_AI_MODEL) / the AI account key.");
      }

      // ── 2 · First ask + the SQL worry — Leo would rather not write SQL. Expand "Show SQL" on
      //        THIS shot so the reader sees Athena wrote it for him. "warehouse customers" quietly
      //        steers Athena to the OLAP warehouse (vw_sales_detail), not the raw OLTP tables — the
      //        DuckDB sample holds both — so this top-3 stays consistent with the two-act's
      //        warehouse figures. The prime lives in Leo's words; OLTP-vs-OLAP is never spelled out.
      await sendPromptAndWaitReply(page, {
        variant: 'explore-top-customers', reply: 'table',
        prompt: "That really helps — I can see Customers and Orders now. Could you show me our top 3 warehouse customers? I'll admit, I was a bit worried I'd have to write the SQL for this myself.",
        capture: '250_10_chat2db-top-customers-light',
      });
      await page.locator('#chat-last-sql').evaluate((el) => { (el as HTMLDetailsElement).open = true; }).catch(() => {});
      await page.waitForTimeout(500);
      await captureQAPair(page, '250_10_chat2db-top-customers-light');

      // ── 3 · The reassurance lands — plain English gets the answer, but the SQL is right there.
      await sendPromptAndWaitReply(page, {
        variant: 'explore-sql-reassurance', reply: 'text',
        prompt: "Oh, nice — so you write the SQL for me, and I can still see exactly what you ran. That's reassuring.",
        capture: '250_20_chat2db-sql-reassurance-light',
      });
      await captureQAPair(page, '250_20_chat2db-sql-reassurance-light');

      // ── 4 · Out of ideas → Leo hands the wheel to Athena (start of the ADAPTIVE loop). Naming
      //        "the warehouse" keeps her suggestions on the OLAP side, so the two picks below
      //        inherit the warehouse context — consistent with the top-3 above.
      await sendPromptAndWaitReply(page, {
        variant: 'explore-ideas', reply: 'text',
        prompt: "I'd like to keep exploring the warehouse, but I'm running out of ideas — what else could we look at?",
        capture: '250_30_chat2db-ideas-light',
      });
      await captureQAPair(page, '250_30_chat2db-ideas-light');
      const menu = await readLatestAnswer(page);
      const picks = extractOptions(menu);
      console.log('[Leo] parsed options:', JSON.stringify(picks));
      const mostCommon = picks[0];
      const secondCommon = picks[1];

      // ── 5 · Pick #1 (adaptive — from Athena's OWN suggestions), with its SQL cropped too.
      await sendPromptAndWaitReply(page, {
        variant: 'explore-pick-one', reply: 'chart',
        prompt: mostCommon
          ? `Nice list — let's start with the first one: "${mostCommon}". Can you write it, run it, and show me the result?`
          : "Good list — go with the one you'd start with: write it, run it, and show me the result.",
        capture: '250_40_chat2db-pick-one-light',
      });
      await captureQAPair(page, '250_40_chat2db-pick-one-light');
      await captureLatestSql(page, '250_45_chat2db-pick-one-sql-light');

      // ── 6 · Pick #2 (adaptive).
      await sendPromptAndWaitReply(page, {
        variant: 'explore-pick-two', reply: 'chart',
        prompt: secondCommon
          ? `Good stuff — now let's do the second one, "${secondCommon}". Can you run and visualize that one too?`
          : 'Nice. Now pick a different one — the next most useful — and run and visualize that too.',
        capture: '250_50_chat2db-pick-two-light',
      });
      await captureQAPair(page, '250_50_chat2db-pick-two-light');

      // ── 7 · Leo steps away — Athena acknowledges (this sets up the memory beat).
      await sendPromptAndWaitReply(page, {
        variant: 'explore-step-away', reply: 'text',
        prompt: "This has been really useful, Athena. I need to step away for a bit — let's pick it up later.",
        capture: '250_60_chat2db-step-away-light',
      });
      await captureQAPair(page, '250_60_chat2db-step-away-light');

      // ── Session boundary — clear the chat (Athena still recalls via her Letta memory).
      console.log('[Leo] session boundary — clearing chat (Athena recalls via memory)');
      await clearChat(page);

      // ── 8 · Leo returns — Athena remembers where they left off (the MEMORY demo).
      await sendPromptAndWaitReply(page, {
        variant: 'explore-welcome-back', reply: 'text',
        prompt: "I'm back, Athena. Could you remind me where we left off?",
        capture: '250_70_chat2db-welcome-back-light',
      });
      await captureQAPair(page, '250_70_chat2db-welcome-back-light', false); // full app — re-entry grounding

      // ── 9 · Close.
      await sendPromptAndWaitReply(page, {
        variant: 'explore-goodbye', reply: 'text',
        prompt: "That's brilliant — you even remembered where we were. Thanks, Athena. I'll be back soon, once I have some more specific questions.",
        capture: '250_80_chat2db-goodbye-light',
      });
      await captureQAPair(page, '250_80_chat2db-goodbye-light');

      console.log('[DONE] Data Exploration screenshots captured.');

      // ── Teardown (happy path): stop the Agora the user way + close the browser.
      //    The NUCLEAR docker down in `finally` ALWAYS runs too (the leak guarantee).
      //    Doing the graceful stop HERE — not in finally — means a hang-prone UI stop
      //    is only attempted when things went well; on an error we skip straight to the
      //    nuclear. Same pattern as samples.screens.ts.
      await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser);
      externalBrowser = null;
      await SelfServicePortalsTestHelper.stopApp(
        new FluentTester(firstPage).gotoApps(),
        AGORA_APP_ID,
      );
    } finally {
      // ── CLEANUP ──────────────────────────────────────────────────────────────
      // Close the external browser if an error above left it open (no-op on happy path).
      if (externalBrowser) {
        await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser).catch((e) =>
          console.error('[CLEANUP] close browser:', e),
        );
      }
      // NO nuclear teardown here — this is the FIRST test of the ordered pair; it sets up the
      // shared Agora once and must LEAVE it (agents + volumes) intact for the two-act test that
      // follows. Only that final test tears the containers down.
      // No test DB connection to delete — the bundled DuckDB sample is not created by this test.
    }
  },
);

electronBeforeAfterAllTest(
  'Chat2DB — Northwind two-act Chat2DB explore → Canvas build',
  async ({ beforeAfterEach: firstPage }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

    if (!E2E_AI_API_KEY) {
      throw new Error(
        'E2E_AI_API_KEY is not set — the two-act video test holds a live Chat2DB conversation ' +
        'with Athena, which needs a REAL AI account key. Re-run with E2E_AI_API_KEY=<key> E2E_AI_MODEL=<model> ' +
        '(the placeholder 123 will fail).',
      );
    }

    // Chat + Canvas both run on the BUNDLED DuckDB Northwind sample (2nd sample in the dropdown).
    // It already exists — nothing to create or delete.
    const connCode = SAMPLE_DUCKDB_CONNECTION_CODE;
    let externalBrowser: Browser | null = null;

    try {
      await new FluentTester(firstPage)
        .gotoDataCanvas()
        .waitOnElementToBecomeVisible(`#appName_${AGORA_APP_ID}`);
      await SelfServicePortalsTestHelper.startApp(new FluentTester(firstPage), AGORA_APP_ID);
      await new FluentTester(firstPage).waitOnElementToBecomeVisible(`#btnLaunch_${AGORA_APP_ID}`);

      const ext = await SelfServicePortalsTestHelper.createExternalBrowser(false, { viewport: VIEWPORT });
      externalBrowser = ext.browser;
      const context: BrowserContext = ext.context;
      const chat = ext.page;
      await SelfServicePortalsTestHelper.waitForServerReady(chat, AGORA_BASE_URL);

      // Athena's main model is set ONCE by the first test (Data Exploration setup) and reused across
      // this ordered suite — the three tests share a single Agora — so we go straight to the
      // conversation. (Running this test on its own would find no main model.)

      // Connect the chat to the bundled DuckDB Northwind sample + capture the obvious
      // "pick DuckDB + press Connect" shot (just those two controls).
      await connectChat2db(chat, connCode, '270_05_connect-duckdb-sample');

      // ── Act 1 — Leo explores the DuckDB SALES WAREHOUSE with Athena. Q1 pins the frame (the
      // star schema behind the vw_sales_detail view); every question then uses warehouse-only
      // vocabulary — "net revenue", "sales transactions", "quarter" — terms the raw Northwind
      // tables don't have, so Athena stays on the warehouse. This is the SAME dataset the Act-2
      // canvas builds from (the northwind-warehouse cube), so the two acts always agree.
      const act1: { prompt: string; settle: Settle; shot: string }[] = [
        { settle: 'diagram', shot: '270_10_orient-erd',
          prompt: "Hi Athena — today I'd like to focus on the Sales Warehouse in this database: the star schema (fact_sales and its dimension tables, exposed through the vw_sales_detail view). It's new to me — can you show me how it's put together?" },
        { settle: 'text', shot: '270_11_total-revenue',
          prompt: "So, across the whole warehouse — what's our total net revenue?" },
        { settle: 'text', shot: '270_12_total-sales',
          prompt: 'And how many sales transactions do we have in total?' },
        { settle: 'table', shot: '270_13_biggest-customers',
          prompt: 'Who are our biggest customers by net revenue?' },
        { settle: 'text', shot: '270_14_pareto',
          prompt: 'Good to know. And how much of that revenue comes from just the top 20% of customers?' },
        { settle: 'chart', shot: '270_15_quarterly-trend',
          prompt: 'How has net revenue moved over time, quarter by quarter?' },
        { settle: 'chart', shot: '270_16_by-category',
          prompt: 'Which product categories bring in the most net revenue?' },
        { settle: 'table', shot: '270_17_products',
          prompt: 'Can I get every product with its net revenue and units sold, so I can sort and browse it myself?' },
        { settle: 'text', shot: '270_18_the-wall',
          prompt: "This is great — but I've got four KPIs and a few charts scrolling up the chat now, and I keep losing the thread. Is there a way to pin them all onto one board instead?" },
      ];
      for (let i = 0; i < act1.length; i++) {
        const t = act1[i];
        console.log(`[Act1] ${t.shot}`);
        await askAthena(chat, t.prompt, t.settle);
        // 1st exchange = full app (grounds the reader in where the chat lives); rest = tight Q/A pair.
        await captureQAPair(chat, t.shot, i !== 0);
      }

      const canvas: Page = await context.newPage();
      await canvas.setViewportSize(VIEWPORT);
      await createFreshCanvas(canvas, DATA_CANVAS_URL, 'Northwind Sales Warehouse');
      await canvas.locator('#selectConnection').waitFor({ state: 'visible', timeout: 10_000 });
      // Same dataset as Act 1's chat: the bundled DuckDB sample, whose one cube is the warehouse.
      await canvas.locator('#selectConnection').selectOption(SAMPLE_DUCKDB_CONNECTION_CODE);
      await canvas.locator('#schemaBrowserTablesList').waitFor({ state: 'visible', timeout: 15_000 });
      await canvas.waitForTimeout(800);

      // ── Act-2 helpers (coordinate the two tabs: `chat` = Leo↔Athena, `canvas` = building) ──
      // Ask Athena in the chat, capture the tight Q/A pair (full app for the 1st Act-2 beat).
      const askQA = async (shot: string, prompt: string, settle: Settle, full = false) => {
        await askAthena(chat, prompt, settle);
        await captureQAPair(chat, shot, !full);
      };
      // The whole canvas (the widget in place on the board).
      const shotCanvas = (shot: string) => captureDocsScreenshot(canvas, dp(shot));
      const CUBE = 'northwind-warehouse';
      // The widget added last, the way every one of them ends: beside what makes it, its settings, and in its place on the board.
      const showWidget = async (type: WidgetType, place: GridPos, evidence: string, shots: { step: string; config: string; board: string }) => {
        await assertWidgetRenders(canvas, type);
        await captureStep(canvas, await getLastWidgetId(canvas), evidence, () => shotCanvas(shots.step));
        await openDisplayTab(canvas);
        await canvas.waitForTimeout(700);
        await captureDocsScreenshotOfElement(canvas, dp(shots.config), `#configPanel-${type}`, { trimBottomEmpty: true });
        await placeWidget(canvas, place);
        await canvas.waitForTimeout(1_000);
        await shotCanvas(shots.board);
      };

      // Intro — how do I start? (full-app chat shot, then the empty canvas)
      await askQA('280_00_how-to-start', "Yes, let's build it — where do I start?", 'text', true);
      await shotCanvas('280_01_canvas-empty');

      // Prime the whole of Act 2 with ONE authentic beginner question. It sets two frames Athena
      // then carries via Letta memory: (a) the cube answers most things by just picking fields
      // (→ she leads with cube/no-SQL builds, matching the fields ticked below), and
      // (b) the exception is writing "our own query" (→ SQL, since Leo named SQL as the fallback,
      // so the one Finetune widget comes out as SQL, not Groovy). Leo never embeds a solution —
      // he's just genuinely curious how far the cube goes.
      await askQA('280_05_cube-power',
        "Athena, before we build — this Sales Warehouse cube looks powerful. I know a little SQL, but I'd rather not write much if I can help it. Can it answer most of my sales questions just by picking fields, or will I still need to write my own query now and then?",
        'text');
      // Leo echoes the takeaway back in his own words; Athena confirms. Now BOTH the cube-first
      // frame AND the SQL-for-exceptions frame are stated by both parties — doubly anchoring them
      // in Athena's Letta memory for the rest of Act 2 — and it reads as a natural beginner
      // "so, to check I've got it…" beat that flows straight into building.
      await askQA('280_06_cube-power-confirm',
        "Got it — so with a well-designed cube, most of the dashboard is just ticking dimensions and measures and letting it generate the SQL for me, and only the occasional special case needs a query of my own. That makes sense — let's build it.",
        'text');

      // 1 · Title header (Text element) — no cube, just a heading.
      await askQA('280_10_title-ask', "First off, I'd like a title header at the top — how do I add one?", 'text');
      await addUIElement(canvas, 'text', {
        textContent: '## Northwind Sales Warehouse — Overview\n\n' +
          'Headline KPIs · revenue trend by quarter · category breakdown · top products.',
      });
      await placeWidget(canvas, PLACES.title);
      await canvas.waitForTimeout(1_500);
      await shotCanvas('280_11_title-canvas');

      // 2 · KPI — Total Revenue (Number, Visual, warehouse cube NetRevenue). First cube add →
      // capture the Yes/No confirm ONCE.
      await askQA('280_20_kpi-revenue-ask', "Let's start with total net revenue as one big number — how do I build that?", 'text');
      // Clicking a cube asks Yes or No beneath it: the same for every widget, so its picture is taken once.
      await canvas.locator(`#btnCube-${CUBE}`).click();
      await canvas.locator(`#btnConfirmAddCube-${CUBE}`).waitFor({ state: 'visible', timeout: 8_000 });
      await canvas.waitForTimeout(400);
      await shotCanvas('280_15_add-cube-confirm');
      await canvas.locator(`#btnCancelAddCube-${CUBE}`).click();
      await addCubeToCanvas(canvas, CUBE);
      await askCube(canvas, { dimensions: [], measures: ['NetRevenue'] });
      await switchToWidget(canvas, 'value');
      await setWidgetTitle(canvas, 'Total Revenue');
      await showWidget('value', PLACES.revenue, '#chk-meas-NetRevenue',
        { step: '280_20_kpi-revenue-cube', config: '280_21_kpi-revenue-config', board: '280_22_kpi-revenue-canvas' });

      // After the 2nd tile, Leo asks how to arrange — and from here arranges each new widget.
      await askQA('280_25_arrange-ask', 'These tiles are starting to stack up — how do I lay them out nicely?', 'text');

      // 3 · KPI — Total Sales (Number, Visual, warehouse TransactionCount). The warehouse fact is
      // one row per sale line, so the count is "sales / transactions", not "orders".
      await askQA('280_30_kpi-sales-ask', "Now let's do the same for the sales count — total transactions, as a single number.", 'text');
      await addCubeToCanvas(canvas, CUBE);
      await askCube(canvas, { dimensions: [], measures: ['TransactionCount'] });
      await switchToWidget(canvas, 'value');
      await setWidgetTitle(canvas, 'Total Sales');
      await showWidget('value', PLACES.sales, '#chk-meas-TransactionCount',
        { step: '280_30_kpi-sales-cube', config: '280_31_kpi-sales-config', board: '280_32_kpi-sales-canvas' });

      // 4 · KPI — Top-20% customer share (Number, the ONE Finetune widget). It's the exception
      // Athena flagged during priming — a ratio the cube can't express — so it comes out as SQL,
      // not Groovy. Leo asks openly (referencing that "query" case). We crop Athena's answered SQL
      // AND paste HER query into the Finetune editor so chat == editor; fall back to SQL_PARETO if
      // her answer isn't reusable, so the widget always builds.
      await askQA('280_40_pareto-ask', "That top-20% customer share we looked at — that's one the cube can't do on its own, right? Can you show me the query for it?", 'text');
      await captureLatestSql(chat, '280_41_pareto-sql-answer'); // clean crop of Athena's "Show SQL"
      const athenaParetoSql = await readLatestSql(chat);        // her actual query, reused below
      await addCubeToCanvas(canvas, CUBE);
      // Her OWN answered SQL where it answers one number (chat == editor); else the canonical query.
      const givesOneNumber = async (sql: string): Promise<boolean> => {
        await runSqlQuery(canvas, sql);
        const answered = await canvas.locator(`[id="widgetViz-${await getLastWidgetId(canvas)}"]`).isVisible();
        return answered && (await canvas.locator('#btnVisualizeAs-value').getAttribute('aria-disabled')) !== 'true';
      };
      const isAbout = /select/i.test(athenaParetoSql) && /vw_sales_detail|net_revenue/i.test(athenaParetoSql);
      if (!isAbout || !(await givesOneNumber(athenaParetoSql))) {
        console.log('[pareto] Athena SQL not reusable → canonical SQL_PARETO');
        expect(await givesOneNumber(SQL_PARETO), 'the canonical query answers one number').toBe(true);
      }
      await switchToWidget(canvas, 'value');
      await setWidgetTitle(canvas, '% of Revenue from Top 20% Customers');
      // A share is written as a fraction or as 0 to 100, as whoever wrote the SQL likes it: what the tile shows tells which.
      await setValueFormat(canvas, 'raw');
      const share = Number((await canvas.locator(`[id="widgetViz-${await getLastWidgetId(canvas)}"]`).innerText()).match(/-?\d+(\.\d+)?\s*$/)?.[0]);
      await setValueFormat(canvas, share > 1 ? 'percent100' : 'percent');
      await showWidget('value', PLACES.pareto, '#sqlEditorInput',
        { step: '280_42_pareto-sql', config: '280_43_pareto-config', board: '280_44_pareto-canvas' });

      // 5 · Trend — Revenue by Quarter (Trend, Visual straight from the cube's time hierarchy —
      // NO raw SQL). YearQuarter ("2023-Q1"…"2024-Q4") sorts chronologically as a string.
      await askQA('280_50_trend-ask', "Now let's add the revenue trend we looked at — quarter by quarter, straight from the cube.", 'chart');
      await addCubeToCanvas(canvas, CUBE);
      await askCube(canvas, { dimensions: ['YearQuarter'], measures: ['NetRevenue'] });
      await switchToWidget(canvas, 'trend');
      await setWidgetTitle(canvas, "Latest quarter's revenue (vs. prior quarter)");
      await showWidget('trend', PLACES.trend, '#chk-dim-YearQuarter',
        { step: '280_50_trend-cube', config: '280_52_trend-config', board: '280_53_trend-canvas' });

      // 6 · Chart — Revenue by Category (Chart, Visual, warehouse NetRevenue × CategoryName).
      await askQA('280_60_chart-ask', "Next, let's add the revenue-by-category breakdown as a chart.", 'chart');
      await addCubeToCanvas(canvas, CUBE);
      await askCube(canvas, { dimensions: ['CategoryName'], measures: ['NetRevenue'] });
      await switchToWidget(canvas, 'chart');
      await showWidget('chart', PLACES.categories, '#chk-meas-NetRevenue',
        { step: '280_60_chart-cube', config: '280_61_chart-config', board: '280_62_chart-canvas' });

      // 7 · Table — All Products by Revenue (Tabulator, Visual).
      await askQA('280_70_table-ask', "And let's finish with the full product list, as a sortable table.", 'table');
      await addCubeToCanvas(canvas, CUBE);
      await askCube(canvas, { dimensions: ['ProductName', 'CategoryName'], measures: ['NetRevenue', 'TotalQuantity'] });
      await switchToWidget(canvas, 'tabulator');
      await showWidget('tabulator', PLACES.products, '#chk-meas-NetRevenue',
        { step: '280_70_table-cube', config: '280_71_table-config', board: '280_72_table-canvas' });

      // 8 · Publish + share.
      await askQA('280_80_publish-ask', 'This is looking great. How do I make it permanent and shareable?', 'text');

      // Grand finish: the finished board from its top, with no widget outlined.
      await leaveWidgets(canvas);
      await captureDocsScreenshot(canvas, dp('280_90_dashboard-final'));

      const { dashboardUrl } = await publishDashboard(canvas);
      console.log(`[Act2] published → ${dashboardUrl}`);
      await canvas.goto(dashboardUrl);
      await canvas.waitForLoadState('networkidle');
      await expect(canvas.locator('#publishedDashboard')).toBeVisible({ timeout: 15_000 });
      await captureDocsScreenshot(canvas, dp('280_95_published-dashboard'));

      // Leo's closing thank-you (a warm, human close for the docs) — full-app chat shot.
      await askQA('280_99_thank-you', "That's it — and it works. Thanks for walking me through it all, Athena.", 'text', true);

      console.log('[DONE] two-act guide screenshots captured.');

      await canvas.close().catch(() => {});
      await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser);
      externalBrowser = null;
      await SelfServicePortalsTestHelper.stopApp(new FluentTester(firstPage).gotoApps(), AGORA_APP_ID);
    } finally {
      if (externalBrowser) {
        await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser).catch((e) =>
          console.error('[CLEANUP] close browser:', e));
      }
      try {
        SelfServicePortalsTestHelper.dockerComposeDownRmi('flowkraft/agora');
      } catch (e) { console.error('[CLEANUP] nuclear docker down agora:', e); }
      // No DB connection to delete — the test uses the bundled DuckDB sample.
    }
  },
);

// ═════════════════════════════════════════════════════════════════════════════
// THROWAWAY — re-capture the TWO broken error screenshots (270_17 + 280_40).
//
// WHY: two questions are hard enough that the small model sometimes writes SQL
// that fails at runtime (a wrong table/column), so the chat renders an error card
// that the Q/A-pair capture then freezes into the doc:
//   • 270_17_products    — Session-2 chat, "full product list … net revenue + units sold"
//   • 280_40_pareto-ask  — Act-2 canvas, "top-20% customer share … show me the query"
// (280_41, the pareto "Show SQL" card, is ALREADY GOOD — left untouched; and since
// 280_40's SQL stays collapsed in the Q/A pair, there's no visible mismatch.) Both
// broken answers depend on CONTEXT — 280_40 especially ("the share we looked at" + the
// cube-can't-do-it framing) — so this REPLAYS the minimal lead-up as one continuous chat
// (warehouse orientation + the first, successful pareto, then the Act-2 cube/SQL priming)
// and only THEN re-asks each failed question, RETRYING until clean. It CAPTURES ONLY the
// two broken shots; the context turns are asked but NEVER captured, so none of your
// existing good screenshots are overwritten.
//
// SELF-CONTAINED: it sets up Athena itself (the setup test's block, minus the
// 000_* screenshots), so you run ONLY this — no Session-1 re-capture. Needs a REAL
// AI account key. Run it (PowerShell, from frend/reporting):
//
//   $env:E2E_AI_API_KEY="<key>"; $env:E2E_AI_MODEL="<model>"; npm run custom:e2e-screens-recapture-error-shots
//
// If a run still errors after 8 tries, just run it again (each run is a fresh
// generation → a new chance at clean SQL). DELETE this whole block once the shots
// look right.
// ═════════════════════════════════════════════════════════════════════════════
electronBeforeAfterAllTest(
  'Chat2DB — Error-shots re-capture (throwaway: 270_17 + 280_40)',
  async ({ beforeAfterEach: firstPage }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    if (!E2E_AI_API_KEY) {
      throw new Error('E2E_AI_API_KEY is not set — needed to set up Athena and answer the queries.');
    }

    // The EXACT prompts the two-act test asks — verbatim, so the re-captured shots AND the
    // CONTEXT they lean on match the real flow. The two error shots depend on what came
    // before them, so we replay the minimal lead-up first, then re-ask each in place:
    //   270_17 (products) needs the warehouse established;
    //   280_40 (pareto)   needs the FIRST pareto ("the share we looked at") AND the Act-2
    //                     priming that framed the cube as "most by ticking fields, SQL for
    //                     the occasional special case" (why "show me the query" = give SQL).
    const CTX_ORIENT =        // 270_10 — establishes the Sales Warehouse / vw_sales_detail
      "Hi Athena — today I'd like to focus on the Sales Warehouse in this database: the star schema (fact_sales and its dimension tables, exposed through the vw_sales_detail view). It's new to me — can you show me how it's put together?";
    const CTX_TOTAL_REV =     // 270_11 — "net revenue" vocabulary
      "So, across the whole warehouse — what's our total net revenue?";
    const CTX_BIGGEST_CUST =  // 270_13 — customers ranked by net revenue
      'Who are our biggest customers by net revenue?';
    const CTX_FIRST_PARETO =  // 270_14 — the top-20% share Leo later refers to as "we looked at"
      'Good to know. And how much of that revenue comes from just the top 20% of customers?';
    const PRODUCTS_Q =        // 270_17 — the failed table answer
      'Can I get every product with its net revenue and units sold, so I can sort and browse it myself?';
    const PRIME_CUBE =        // 280_05 — cube handles most by ticking fields…
      "Athena, before we build — this Sales Warehouse cube looks powerful. I know a little SQL, but I'd rather not write much if I can help it. Can it answer most of my sales questions just by picking fields, or will I still need to write my own query now and then?";
    const PRIME_CONFIRM =     // 280_06 — …only the special case needs a query of my own
      "Got it — so with a well-designed cube, most of the dashboard is just ticking dimensions and measures and letting it generate the SQL for me, and only the occasional special case needs a query of my own. That makes sense — let's build it.";
    const PARETO_Q =          // 280_40 — the failed SQL answer (the Act-2 "special case")
      "That top-20% customer share we looked at — that's one the cube can't do on its own, right? Can you show me the query for it?";

    let externalBrowser: Browser | null = null;
    try {
      await new FluentTester(firstPage)
        .gotoDataCanvas()
        .waitOnElementToBecomeVisible(`#appName_${AGORA_APP_ID}`);
      await SelfServicePortalsTestHelper.startApp(new FluentTester(firstPage), AGORA_APP_ID);
      await new FluentTester(firstPage).waitOnElementToBecomeVisible(`#btnLaunch_${AGORA_APP_ID}`);

      const ext = await SelfServicePortalsTestHelper.createExternalBrowser(false, { viewport: VIEWPORT });
      externalBrowser = ext.browser;
      const chat = ext.page;
      await SelfServicePortalsTestHelper.waitForServerReady(chat, AGORA_BASE_URL);

      // ── Set up Athena (lifted from the setup test, WITHOUT the 000_* screenshots) ──
      await chat.goto(AGENTS_URL, { waitUntil: 'networkidle' });
      await chat.locator('#agents-page-heading').waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
      if (!(await openSettingsDialog(chat))) {
        throw new Error('Settings did not open on /agents — cannot set up Athena.');
      }
      await configureAiProvider(chat);
      await chat.keyboard.press('Escape').catch(() => {});
      await waitForAgentsSetUp(chat);

      // Connect the chat to the bundled DuckDB Northwind sample.
      await connectChat2db(chat, SAMPLE_DUCKDB_CONNECTION_CODE);

      // Replay the MINIMAL lead-up as ONE continuous conversation (no clearing — the real
      // flow never clears here, and both failed questions lean on what came before). These
      // context turns are ASKED but NOT captured, so NONE of your existing good shots are
      // touched.
      //
      // CRITICAL — PACING: this small model rate-limits under a burst, and the failure then
      // shows as "Something went wrong processing your request…" (a provider error), NOT the
      // SQL error we're fixing. The real two-act test never trips this because canvas-building
      // spaces its calls out. So here we (a) space EVERY turn, and (b) on a failed retry back
      // off — LONG for a provider/rate-limit error (wait for the limit to clear), short for a
      // plain SQL error (which just needs another generation; Athena also sees her own failed
      // attempt and tends to self-correct).
      await chat.waitForTimeout(5_000); // let the freshly-provisioned model settle
      const GAP_MS = 6_000;
      const ask = async (prompt: string, settle: Settle) => {
        await askAthena(chat, prompt, settle);
        await chat.waitForTimeout(GAP_MS);
      };
      const MAX_TRIES = 6;
      const askUntilClean = async (label: string, prompt: string, settle: Settle, needSql: boolean): Promise<void> => {
        let clean = false;
        for (let attempt = 1; attempt <= MAX_TRIES && !clean; attempt++) {
          const errBefore = await chat.locator(CHAT_ERROR_BOXES).count().catch(() => 0);
          await askAthena(chat, prompt, settle);
          const noError = (await chat.locator(CHAT_ERROR_BOXES).count().catch(() => 0)) <= errBefore;
          const hasSql = needSql ? (await chat.locator('#chat-last-sql').count().catch(() => 0)) > 0 : true;
          const hasTable = settle === 'table' ? (await chat.locator('#chat-last-table').count().catch(() => 0)) > 0 : true;
          clean = noError && hasSql && hasTable;
          console.log(`[recapture:${label}] try ${attempt}/${MAX_TRIES}: noError=${noError} hasSql=${hasSql} hasTable=${hasTable} → ${clean ? 'CLEAN ✔' : 'retry'}`);
          if (clean || attempt >= MAX_TRIES) break;
          const errText = await chat.locator('#chat-last-error').innerText({ timeout: 2_000 }).catch(() => '');
          const providerErr = /went wrong|too many|rate|timeout|try again|unavailable|overloaded/i.test(errText);
          const backoffMs = providerErr ? 60_000 : 8_000;
          console.log(`[recapture:${label}] ${providerErr ? 'PROVIDER/rate-limit' : 'sql'} error — backing off ${backoffMs / 1000}s`);
          await chat.waitForTimeout(backoffMs);
        }
        if (!clean) {
          // Stop guessing the cause — reveal it. Expand the error's "Show technical details"
          // so BOTH the console log AND the captured shot show the REAL reason (a 429/rate
          // limit? the agent's "must be one of []" boot failure? a timeout? the SQL error?).
          const el = chat.locator('#chat-last-error');
          await el.getByText(/technical details/i).click({ timeout: 2_000 }).catch(() => {});
          await el.locator('details').evaluateAll((ds) => ds.forEach((d) => { (d as HTMLDetailsElement).open = true; })).catch(() => {});
          await chat.waitForTimeout(600);
          const txt = (await el.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
          console.warn(`[recapture:${label}] STILL not clean after ${MAX_TRIES} tries. FULL ERROR TEXT ↓\n${txt.slice(0, 1500)}`);
        }
      };

      // ── Context (ASKED, NOT captured), paced: warehouse orientation, net-revenue vocab, the FIRST pareto ──
      await ask(CTX_ORIENT, 'diagram');
      await ask(CTX_TOTAL_REV, 'text');
      await ask(CTX_BIGGEST_CUST, 'table');
      await ask(CTX_FIRST_PARETO, 'text'); // the "top-20% share we looked at"

      // ── 270_17 — the "full product list" table, re-asked in the warehouse context ──
      await askUntilClean('products', PRODUCTS_Q, 'table', false);
      await captureQAPair(chat, '270_17_products', true);
      console.log('[recapture] captured 270_17_products.');

      // ── Context (ASKED, NOT captured), paced: the Act-2 cube/SQL priming ──
      await ask(PRIME_CUBE, 'text');
      await ask(PRIME_CONFIRM, 'text');

      // ── 280_40 — the Act-2 pareto, now asked WITH its context (earlier pareto + priming).
      // We require SQL in the answer (needSql) so it matches the narration, but we DO NOT
      // re-capture 280_41: that "Show SQL" card is already good and you don't want good shots
      // overwritten. 280_40's own SQL stays collapsed in the Q/A pair, so there's no visible
      // mismatch with the existing 280_41. ──
      await askUntilClean('pareto', PARETO_Q, 'text', true);
      await captureQAPair(chat, '280_40_pareto-ask', true);       // tight Q/A pair (the shot that had the error)
      console.log('[recapture] captured 280_40_pareto-ask.');

      await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser);
      externalBrowser = null;
      await SelfServicePortalsTestHelper.stopApp(new FluentTester(firstPage).gotoApps(), AGORA_APP_ID);
    } finally {
      if (externalBrowser) {
        await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser).catch((e) =>
          console.error('[CLEANUP] close browser:', e));
      }
      // NO nuclear teardown here — leave Athena provisioned so this throwaway can be re-run.
    }
  },
);

// ─────────────────────────────────────────────────────────────────────────────
// Agora browser helpers (text/role-based — the Agora frontend has few stable
// test-ids in the settings/provider form, so these are BEST-EFFORT against the live
// 8440 UI; run headed and adjust if a step misses — same posture as the CloudBeaver
// helpers in learn.screens.ts).
// ─────────────────────────────────────────────────────────────────────────────

// openSettingsDialog, configureAiProvider and waitForAgentsSetUp are imported from
// chat-capture-helper (shared with chat2agents.screens.ts).


/** Chat2DB: select the DB connection (by code when known), ensure Send Tables ON, Connect. */
/**
 * Screenshot ONLY the Chat2DB connection dropdown (showing the picked sample) + the Connect
 * button — no app header, Send-Tables toggle, status text, or browser chrome — so the docs make
 * it unmistakable what to choose and press. Isolates just those two controls in a throwaway div,
 * element-shots it, then restores each control to its exact original position. `name` = -dp base.
 */
async function captureConnectPicker(page: Page, name: string, dir?: string): Promise<void> {
  const wrapped = await page.evaluate(() => {
    const sel = document.querySelector('#database-selector') as HTMLElement | null;
    const btn = document.querySelector('#btn-connect-database') as HTMLElement | null;
    if (!sel || !btn) return false;
    // Remember each control's home so it can be put back byte-for-byte.
    (window as any).__connectRestore = [sel, btn].map((el) => ({ el, parent: el.parentNode, next: el.nextSibling }));
    const wrap = document.createElement('div');
    wrap.id = '__connect-shot';
    wrap.style.cssText =
      'display:inline-flex;align-items:center;gap:12px;padding:20px;' +
      'background:' + (getComputedStyle(document.body).backgroundColor || '#0b0b0b') + ';';
    sel.parentNode!.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    wrap.appendChild(btn);
    // Hide the app's only fixed chrome (navbar + toast container) by id so the element
    // screenshot isn't striped by scroll-stitching.
    ['app-navbar', 'app-toaster'].forEach((cid) => {
      const el = document.getElementById(cid) as HTMLElement | null;
      if (el) { el.dataset.qaPrevDisplay = el.style.display; el.style.display = 'none'; }
    });
    return true;
  });
  if (!wrapped) { console.warn(`[shot] ${name}: connect controls not found — skipped`); return; }
  try {
    await page.waitForTimeout(300);
    await captureDocsScreenshotOfElement(page, dp(name), '#__connect-shot', { outDir: dir, trimBottomEmpty: true });
  } finally {
    await page.evaluate(() => {
      const r = (window as any).__connectRestore || [];
      r.forEach((x: any) => { if (x.parent) x.parent.insertBefore(x.el, x.next); });
      document.getElementById('__connect-shot')?.remove();
      delete (window as any).__connectRestore;
      ['app-navbar', 'app-toaster'].forEach((cid) => {
        const el = document.getElementById(cid) as HTMLElement | null;
        if (el) { el.style.display = el.dataset.qaPrevDisplay || ''; delete el.dataset.qaPrevDisplay; }
      });
    }).catch(() => {});
    await page.waitForTimeout(150);
  }
}

async function connectChat2db(page: Page, connectionCode?: string, pickerShot?: string): Promise<void> {
  await page.goto(CHAT2DB_URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const dbSelect = page.locator('#database-selector');
  await dbSelect.waitFor({ state: 'visible', timeout: 10_000 });
  // Select the exact connection by its <option value> (the connection code).
  if (connectionCode) {
    await dbSelect.selectOption({ value: connectionCode }).catch(() => {});
  }
  await page.waitForTimeout(500);
  // Send Tables ON (so Athena sees the schema). It's usually on by default.
  const sendTables = page.locator('#chat-send-tables');
  if (await sendTables.isVisible({ timeout: 1500 }).catch(() => false)) {
    if (!(await sendTables.isChecked().catch(() => true))) {
      await sendTables.check().catch(() => {});
    }
  }
  // Docs: make the "pick this sample + press Connect" step obvious — just those two controls.
  if (pickerShot) {
    await captureConnectPicker(page, pickerShot);
  }
  await page.locator('#btn-connect-database').click({ timeout: 5000 }).catch(() => {});
  // Wait on the status element (#connection-status) showing "Connected to …" — scoped to
  // the ID instead of a whole-body text scan.
  await page
    .waitForFunction(
      () => document.querySelector('#connection-status')?.textContent?.includes('Connected to') ?? false,
      undefined,
      { timeout: 20_000 },
    )
    .catch(() => console.warn('[chat] "Connected to" not detected in #connection-status — continuing'));
  await page.waitForTimeout(800);
}

/**
 * Send one prompt, wait for Athena's reply to finish (by reply type), and report
 * whether she actually answered: TRUE if the thinking indicator appeared (request
 * accepted + processing) AND this turn rendered no NEW error box. The caller uses this
 * to fail the run if Athena effectively never answers.
 */
async function sendPromptAndWaitReply(page: Page, turn: Turn): Promise<boolean> {
  const errorsBefore = await page.locator(CHAT_ERROR_BOXES).count().catch(() => 0);

  const input = page.locator('#chat-input-textarea');
  await input.waitFor({ state: 'visible', timeout: 10_000 });
  await input.fill(turn.prompt);
  await input.press('Enter');

  // Thinking indicator appears while Athena processes…
  const thinking = page.locator('#chat-thinking-indicator');
  const thinkingSeen = await thinking
    .waitFor({ state: 'visible', timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  // …then disappears when the reply is in.
  await thinking.waitFor({ state: 'hidden', timeout: 120_000 }).catch(() => {});

  // Reply-type-specific settle so the diagram/chart/table is fully painted.
  if (turn.reply === 'diagram') {
    await page.locator('#chat-last-plantuml')
      .waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(2500); // kroki/plantuml render
  } else if (turn.reply === 'chart') {
    await page.locator('#chat-last-viz')
      .waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(1500);
  } else if (turn.reply === 'table') {
    await page.locator('#chat-last-table')
      .waitFor({ state: 'visible', timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(800);
  } else {
    await page.waitForTimeout(1200);
  }

  // "Replied" = Athena started processing AND this turn didn't add a new error box.
  const errorsAfter = await page.locator(CHAT_ERROR_BOXES).count().catch(() => 0);
  return thinkingSeen && errorsAfter <= errorsBefore;
}

/** Clear the chat (session boundary). Athena still remembers via Letta memory. */
async function clearChat(page: Page): Promise<void> {
  const clear = page.locator('#btn-chat-clear');
  if (await clear.isVisible({ timeout: 2000 }).catch(() => false)) {
    await clear.click().catch(() => {});
    // The inline "Yes, clear" confirm appears — accept it.
    await page.locator('#btn-chat-clear-confirm').click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(800);
  }
}

/**
 * Capture a Chat2DB question+answer exchange for the docs.
 *  - justQAPair = true (default): screenshot ONLY the latest user question + Athena's answer,
 *    cropped tight to that pair — no app header, connection bar, or browser chrome — for a
 *    clean Q/A card. It wraps the two message elements in one div, un-clips every scrollable
 *    ancestor so a (possibly tall) exchange lays out fully, element-shots the wrapper, then
 *    restores the DOM exactly (nodes moved back, wrapper removed).
 *  - justQAPair = false: full-app screenshot (header + connection bar) to ground the reader —
 *    use for the FIRST exchange so people see where the chat lives.
 * `name` is the -dp basename; `dir` is the optional output subdir (defaults to the docs root).
 */
async function captureQAPair(page: Page, name: string, justQAPair: boolean = true, dir?: string): Promise<void> {
  if (!justQAPair) {
    // A full-app shot must show the app chrome — Athena's answers point at the top menu bar —
    // so first defensively clear any leftover hide left on the navbar / toaster by an earlier
    // element-crop, then lead with the QUESTION (scrollLatestExchangeIntoView leads with the
    // answer, hiding the question) so the reader sees the question + the start of the answer.
    await page.evaluate(() => {
      ['app-navbar', 'app-toaster'].forEach((cid) => {
        const el = document.getElementById(cid) as HTMLElement | null;
        if (el) { el.style.display = ''; delete el.dataset.qaPrevDisplay; }
      });
      (document.querySelector('#chat-user-last') || document.querySelector('#chat-assistant-last'))
        ?.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior });
    });
    await page.waitForTimeout(400);
    await captureDocsScreenshot(page, dp(name), dir);
    return;
  }

  const wrapped = await page.evaluate(() => {
    const u = document.querySelector('#chat-user-last') as HTMLElement | null;
    const a = document.querySelector('#chat-assistant-last') as HTMLElement | null;
    if (!u || !a || !u.parentNode) return false;
    // Order-independent: wrap from the earlier element through the later one.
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
    // Un-clip clipping ancestors so a tall wrapper renders fully for the element screenshot.
    // Track the touched ancestors by reference in a window array so we can restore them
    // without an attribute-selector re-query.
    const clipRestore: Array<{ el: HTMLElement; o: string; oy: string; mh: string; h: string }> = [];
    let p: HTMLElement | null = wrap.parentElement;
    while (p && p !== document.body) {
      clipRestore.push({ el: p, o: p.style.overflow, oy: p.style.overflowY, mh: p.style.maxHeight, h: p.style.height });
      p.style.overflow = 'visible'; p.style.overflowY = 'visible'; p.style.maxHeight = 'none'; p.style.height = 'auto';
      p = p.parentElement;
    }
    (window as any).__qaClipRestore = clipRestore;
    // Hide the app's only fixed chrome (navbar + toast container) by id: a tall element
    // screenshot is stitched by scrolling, so a position:fixed element otherwise re-appears
    // striped across the middle of the image.
    ['app-navbar', 'app-toaster'].forEach((cid) => {
      const el = document.getElementById(cid) as HTMLElement | null;
      if (el) { el.dataset.qaPrevDisplay = el.style.display; el.style.display = 'none'; }
    });
    return true;
  });

  if (!wrapped) {
    await scrollLatestExchangeIntoView(page);
    await captureDocsScreenshot(page, dp(name), dir);
    return;
  }

  try {
    await page.waitForTimeout(400);
    await captureDocsScreenshotOfElement(page, dp(name), '#__qa-shot', { outDir: dir, trimBottomEmpty: true });
  } finally {
    // Always restore: move the messages back out, remove the wrapper, un-do the ancestor styles.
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

/** Read the raw SQL out of the latest answer's "Show SQL" block (`#chat-last-sql-code`) so the
 *  test can paste Athena's OWN query into the Finetune editor (chat == editor). Empty string if
 *  the answer produced no SQL. */
async function readLatestSql(page: Page): Promise<string> {
  const code = page.locator('#chat-last-sql-code');
  if (!(await code.count().catch(() => 0))) return '';
  return (await code.innerText({ timeout: 3_000 }).catch(() => '')).trim();
}

/**
 * Expand the latest answer's "Show SQL" block and screenshot ONLY that SQL card
 * (`<details id="chat-last-sql">` — its rounded panel with the highlighted query, no app or
 * browser chrome), then collapse it again. Used to show that Athena turns natural language
 * into good SQL. No-op if the latest answer has no SQL. `name` is the -dp basename; `dir` the
 * optional output subdir.
 */
async function captureLatestSql(page: Page, name: string, dir?: string): Promise<void> {
  const sql = page.locator('#chat-last-sql');
  if (!(await sql.count().catch(() => 0))) return; // this answer produced no SQL
  await sql.evaluate((el) => { (el as HTMLDetailsElement).open = true; }).catch(() => {});
  await page.waitForTimeout(400);
  // Hide fixed/sticky (the fixed navbar) so a tall SQL block isn't striped by scroll-stitching.
  await page.evaluate(() => {
    ['app-navbar', 'app-toaster'].forEach((cid) => {
      const el = document.getElementById(cid) as HTMLElement | null;
      if (el) { el.dataset.qaPrevDisplay = el.style.display; el.style.display = 'none'; }
    });
  });
  try {
    await captureDocsScreenshotOfElement(page, dp(name), '#chat-last-sql', { outDir: dir, trimBottomEmpty: true });
  } finally {
    await page.evaluate(() => {
      ['app-navbar', 'app-toaster'].forEach((cid) => {
        const el = document.getElementById(cid) as HTMLElement | null;
        if (el) { el.style.display = el.dataset.qaPrevDisplay || ''; delete el.dataset.qaPrevDisplay; }
      });
      const d = document.querySelector('#chat-last-sql') as HTMLDetailsElement | null;
      if (d) d.open = false; // toggle "Show SQL" back off, then continue
    }).catch(() => {});
    await page.waitForTimeout(200);
  }
}

/**
 * Scroll so the latest exchange (the just-sent user message + Athena's reply) leads
 * the chat viewport — the framing the original 250_* shots use (header + one
 * exchange). Best-effort: scroll the last assistant message to the top of the
 * scroller; fall back to scrolling the chat to the bottom.
 */
async function scrollLatestExchangeIntoView(page: Page): Promise<void> {
  await page
    .evaluate(() => {
      const last = document.querySelector('#chat-assistant-last') as HTMLElement | null;
      if (last) {
        last.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior });
      } else {
        const scroller = document.querySelector('#chat-conversation') as HTMLElement | null;
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      }
    })
    .catch(() => {});
  await page.waitForTimeout(600);
}

/** Read the latest assistant reply's rendered text — used for logging so a reviewer (or
 *  Claude, when this flow is driven interactively) can see what Athena actually said. */
async function readLatestAnswer(page: Page): Promise<string> {
  return page.locator('#chat-assistant-last').innerText({ timeout: 5_000 }).catch(() => '');
}

/** Extract the candidate option titles from Athena's free-text "what else?" menu —
 *  numbered ("1. Title — …") or bulleted, stripping theme headers + markdown. Used by the
 *  Leo test to read her menu and pick the top two (her ordering = most common first). */
function extractOptions(text: string): string[] {
  const opts: string[] = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(?:\d+[.)]|[-*•])\s*\*{0,2}([^—:*\n][^—:*\n]{2,70}?)\s*(?:[—:*]|$)/);
    if (m) {
      const title = m[1].replace(/\*/g, '').trim();
      if (title && !/^\d+$/.test(title)) opts.push(title);
    }
  }
  return [...new Set(opts)];
}

/** Grey-out the AI account's key field before a screenshot so the real key NEVER lands in a doc
 *  image (the input is type=password and emptied after Save already, but this is belt-and-suspenders). */
async function redactApiKeyForShot(page: Page): Promise<void> {
  await page.evaluate((id) => {
    const el = document.querySelector(`#ai-account-key-${id}`) as HTMLElement | null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const ov = document.createElement('div');
    ov.id = '__api-key-redaction';
    ov.style.cssText =
      `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;` +
      `background:#9ca3af;border-radius:6px;z-index:99999;display:flex;align-items:center;` +
      `padding:0 10px;box-sizing:border-box;color:#374151;font-size:12px;font-family:monospace;`;
    ov.textContent = '••••••••••••••  (API key hidden)';
    document.body.appendChild(ov);
  }, E2E_AI_ACCOUNT);
}
async function unredactApiKey(page: Page): Promise<void> {
  await page.evaluate(() => document.getElementById('__api-key-redaction')?.remove());
}

// ─────────────────────────────────────────────────────────────────────────────
// Asking Athena
// ─────────────────────────────────────────────────────────────────────────────
// Settle is imported from chat-capture-helper.

/** Send a prompt, wait for the reply + its rendered visual, return her text. */
async function askAthena(page: Page, prompt: string, settle: Settle): Promise<string> {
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
