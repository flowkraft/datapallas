import { test, expect, Page } from '@playwright/test';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';
import { SelfServicePortalsTestHelper } from '../../helpers/areas/self-service-portals-test-helper';
import { ConnectionsTestHelper } from '../../helpers/areas/connections-test-helper';
import { Helpers } from '../../utils/helpers';
import { configureAiProvider, E2E_AI_API_KEY, openSettingsDialog, waitForAgentsSetUp } from '../../helpers/chat-capture-helper';

/**
 * E2E tests for the FlowKraft Agora application.
 *
 * T14: Scaffold + VISIBLE_APPS (done in apps-test-helper.ts)
 * T15: Home page + The Team + the agents' offices (Workspaces)
 * T16: The agents set up by the Agora itself on Letta Code (no Provision button)
 * T17: Code Server
 * T18: Chat2DB progressive queries (NLQ → SQL → results)
 *
 * All sub-tests run within a single test (Agora start/stop once).
 * T18 sets the run's AI account (E2E_AI_API_KEY, E2E_AI_MODEL) as the agents' main model in AI Providers, then asks Athena
 * through Chat2DB: every failure on the way fails it. Without a key there is nobody to ask, and T18 is skipped, said plainly.
 */

const AGORA_APP_ID = 'flowkraft-data-canvas';
const AGORA_BASE_URL = 'http://localhost:8440';
const CODE_SERVER_URL = 'http://localhost:8442';  // VS Code Server (code-server)
// Its background setup: seconds when its image is there, as in the e2e runs; a build of it takes minutes.
const CODE_SERVER_SETUP_TIMEOUT = 15 * 60_000;
// The Team's cards: every agent but Pythia (dormant, not shown).
const SHOWN_AGENTS = ['athena', 'hephaestus', 'hermes', 'apollo', 'mnemosyne'];
// One real answer of Athena on Letta Code (she may read her skills, then writes the SQL).
const ATHENA_ANSWER_TIMEOUT = 300_000;

test.describe('Agora Tests', () => {

  electronBeforeAfterAllTest(
    'Agora: Full test suite (home, agents, Code Server, Chat2DB)',
    async ({ beforeAfterEach: firstPage }) => {
      test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

      let externalBrowser = null;
      // Use simple name without camelCase/PascalCase to avoid _.kebabCase() splitting
      // 'SQLite' gets split to 'sq-lite' by kebabCase, causing selector mismatch
      const TEST_DB_CONNECTION_NAME = 'Northwind Test';
      const TEST_DB_CONNECTION_FILE = `db-${TEST_DB_CONNECTION_NAME.toLowerCase().replace(/\s+/g, '-')}-sqlite\\.xml`;
      let dbConnectionCreated = false;

      try {
        // Create test database connection BEFORE starting Agora
        console.log('\n=== Creating test database connection for Chat2DB ===\n');
        try {
          // FluentTester implements PromiseLike<void> - must be awaited to execute queued actions
          await ConnectionsTestHelper.createAndAssertNewDatabaseConnection(
            new FluentTester(firstPage),
            TEST_DB_CONNECTION_NAME,
            'sqlite'
          );
          dbConnectionCreated = true;
          console.log('[Setup] Test database connection created successfully');
        } catch (e) {
          console.error('[Setup] Failed to create test database connection:', e);
          throw e;
        }

        // Start Agora app via FluentTester
        await SelfServicePortalsTestHelper.startApp(
          new FluentTester(firstPage).gotoApps(),
          AGORA_APP_ID,
        );

        // Open external browser
        const { browser, context, page } = await SelfServicePortalsTestHelper.createExternalBrowser();
        externalBrowser = browser;

        // The Agora reaches DataPallas through its /api/dp proxy, which forwards the user's own
        // DataPallas session cookie. The desktop shell signs its own requests with an API key and
        // leaves no session to copy, so the separate browser signs in like a person.
        await Helpers.signInBrowserContext(context);

        // Wait for Agora to be ready
        await SelfServicePortalsTestHelper.waitForServerReady(page, AGORA_BASE_URL);

        // ============================================================
        // T15: Home page + Workspace navigation
        // ============================================================
        console.log('\n=== T15: Home page + Workspace navigation ===\n');
        await assertHomeAndWorkspaceNavigation(page);
        console.log('T15: Home and workspace navigation passed.');

        // ============================================================
        // T16: The agents set up by the Agora on Letta Code
        // ============================================================
        console.log('\n=== T16: The agents set up on Letta Code ===\n');
        await assertAgentsSetUp(page);
        console.log('T16: The agents are set up.');

        // ============================================================
        // T17: Code Server
        // ============================================================
        console.log('\n=== T17: Code Server ===\n');
        await assertCodeServer(page);
        console.log('T17: Code Server verification passed.');

        // ============================================================
        // T18: Chat2DB progressive queries
        // ============================================================
        console.log('\n=== T18: Chat2DB progressive queries ===\n');
        await assertChat2DBQueries(page);
        console.log('T18: Chat2DB queries passed.');

        console.log('\n=== Agora: All sub-tests passed ===\n');

      } finally {
        if (externalBrowser) {
          try {
            await SelfServicePortalsTestHelper.closeExternalBrowser(externalBrowser);
          } catch (e) {
            console.error('Failed to close external browser:', e);
          }
        }
        try {
          await SelfServicePortalsTestHelper.stopApp(
            new FluentTester(firstPage).gotoApps(),
            AGORA_APP_ID,
          );
        } catch (e) {
          console.error('Failed to stop Agora app:', e);
        }

        // Clean up test database connection AFTER stopping Agora
        if (dbConnectionCreated) {
          try {
            console.log('\n=== Cleaning up test database connection ===\n');
            // FluentTester implements PromiseLike<void> - must be awaited to execute queued actions
            await ConnectionsTestHelper.deleteAndAssertDatabaseConnection(
              new FluentTester(firstPage),
              TEST_DB_CONNECTION_FILE,
              'sqlite'
            );
            console.log('[Cleanup] Test database connection deleted successfully');
          } catch (e) {
            console.error('[Cleanup] Failed to delete test database connection:', e);
            // Don't throw - cleanup failure shouldn't fail the test
          }
        }
      }
    },
  );

});

// ============================================================
// T15: Home page + Workspace navigation
// ============================================================

async function assertHomeAndWorkspaceNavigation(page: Page): Promise<void> {
  // Home now redirects to /explore-data
  await page.goto(AGORA_BASE_URL);
  await page.waitForLoadState('networkidle');

  const exploreHeading = page.locator('#explore-data-page-heading');
  await expect(exploreHeading).toBeVisible({ timeout: 10000 });
  console.log('[T15] Home redirects to Explore Data page — verified');

  // Navigate to agents (Data Greeks (AI Crew) menu item)
  await page.goto(`${AGORA_BASE_URL}/agents`);
  await page.waitForLoadState('networkidle');

  const heading = page.locator('#agents-page-heading');
  await expect(heading).toBeVisible({ timeout: 10000 });
  const headingText = await heading.textContent();
  console.log(`[T15] Agents heading: "${headingText}"`);

  // The Team: a card per shown agent from the first load (the cards come from the agents' definitions; one not
  // created on Letta Code yet says so), Pythia not among them, and no Provision button.
  for (const agent of SHOWN_AGENTS) {
    await expect(page.locator(`#agent-card-${agent}`)).toBeVisible({ timeout: 10000 });
  }
  await expect(page.locator('#agent-card-pythia')).toHaveCount(0);
  await expect(page.locator('#btn-provision-agents')).toHaveCount(0);
  console.log('[T15] The Team: five agent cards, no Pythia, no Provision button');

  // Navigate to workspaces (accessible directly, back link returns to agents)
  await page.goto(`${AGORA_BASE_URL}/workspaces`);
  await page.waitForLoadState('networkidle');

  const wsHeading = page.locator('#workspaces-page-heading');
  await expect(wsHeading).toContainText("The Agents' Offices", { timeout: 10000 });
  console.log('[T15] Workspaces heading verified: "The Agents\' Offices"');

  const filePanel = page.locator('#file-explorer-panel');
  await expect(filePanel).toBeVisible({ timeout: 5000 });
  console.log('[T15] File tree panel present');

  const backLink = page.locator('#btn-back-to-agents');
  await expect(backLink).toBeVisible();
  await backLink.click();

  // Should be back on agents page (no networkidle — client-side nav keeps HMR WebSocket open)
  await expect(page.locator('#agents-page-heading')).toBeVisible({ timeout: 10000 });
  console.log('[T15] Back link navigation works');
}

// ============================================================
// T16: The agents set up by the Agora on Letta Code
// ============================================================

async function assertAgentsSetUp(page: Page): Promise<void> {
  // The hub creates the agents by itself when Letta Code is ready, which DataPallas sets up after the Agora opens: wait
  // for that group, then for the sync (waitForAgentsSetUp).
  // An agent's memory is written once, when it is created; no later start writes it again (seedPlan.ts).
  console.log('[T16] Waiting for the Agora to set up its agents on Letta Code...');
  const overview = await waitForAgentsSetUp(page);
  expect(overview.cards.map((c) => c.key).sort()).toEqual([...SHOWN_AGENTS].sort());
  console.log(`[T16] Sync done; created on Letta Code: ${overview.cards.filter((c) => c.created).map((c) => c.key).join(', ')}`);

  // The page agrees: no sync box (it shows only while waiting, syncing or failed), no "not created yet" badge.
  await page.goto(`${AGORA_BASE_URL}/agents`);
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#agent-card-athena')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#agents-sync-status')).toHaveCount(0);
  await expect(page.locator('#agent-cards')).not.toContainText('not created yet');
  console.log('[T16] The Team shows every agent created');

  // The first start seeds each agent's memory in one commit (agentSync.ts, Letta Code's write_memory_files), not one commit
  // per file, and no later start writes it again: its memory history holds one seed commit. With E2E_KEEP_DATA the agents
  // may be older than this run (the teardown keeps the volumes; an older version wrote again at each start), so the count
  // is only printed.
  const kd = process.env.E2E_KEEP_DATA;
  const keepData = !!kd && kd !== '0' && kd.toLowerCase() !== 'false';
  for (const key of SHOWN_AGENTS) {
    const r = await page.request.get(`${AGORA_BASE_URL}/api/agents-lc/${key}`);
    expect(r.ok(), `GET /api/agents-lc/${key}`).toBe(true);
    const history: { message: string }[] = (await r.json()).history ?? [];
    const seeds = history.filter((h) => /^seed \d+ memory files? from the agent definition/.test(h.message));
    console.log(`[T16] ${key}: ${seeds.length} seed commit(s) in its memory history (${history.length} commits)`);
    if (!keepData) expect(seeds.length, `${key}'s seed commits`).toBe(1);
  }

  // Chat: the agent's chat box (/agents?chat=<agent>), Mnemosyne's own page for her.
  await expect(page.locator('#agent-chat-athena')).toHaveAttribute('href', '/agents?chat=athena');
  await expect(page.locator('#agent-chat-mnemosyne')).toHaveAttribute('href', '/chat2mnemo');
}

// ============================================================
// T17: Code Server
// ============================================================

async function assertCodeServer(page: Page): Promise<void> {
  // Code Server HTTP check (VS Code in browser). The Agora does not wait for it: DataPallas sets it up in the background
  // after the Agora starts, once the agents' services are up (building it first when its image is missing), so it may
  // still be starting here.
  console.log('[T17] Checking Code Server (VS Code web)...');
  await expect
    .poll(async () => (await page.request.get(CODE_SERVER_URL, { timeout: 10_000 }).catch(() => null))?.status() ?? 0, {
      message: 'the Code Server answers (it is set up in the background after the Agora starts)',
      timeout: CODE_SERVER_SETUP_TIMEOUT,
      intervals: [2_000],
    })
    .toBe(200);
  console.log('[T17] Code Server HTTP 200 OK');
}

// ============================================================
// T18: Chat2DB progressive queries
// ============================================================

async function assertChat2DBQueries(page: Page): Promise<void> {
  if (!E2E_AI_API_KEY) {
    console.warn('[T18] E2E_AI_API_KEY empty — no AI account for this run: Chat2DB with Athena skipped.');
    return;
  }

  // Athena's model: the run's AI account and model as the agents' main model, set in AI Providers as a user does.
  console.log('[T18] Setting up the AI account (AI Providers)...');
  await page.goto(`${AGORA_BASE_URL}/agents`, { waitUntil: 'networkidle' });
  await expect(page.locator('#agents-page-heading')).toBeVisible({ timeout: 15_000 });
  if (!(await openSettingsDialog(page))) {
    throw new Error('[T18] Team & AI Settings did not open on /agents — cannot give Athena a model.');
  }
  await configureAiProvider(page);
  await page.keyboard.press('Escape').catch(() => {});
  await waitForAgentsSetUp(page);

  await page.goto(`${AGORA_BASE_URL}/chat2db`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);

  // Step 1: Verify database connection is available
  console.log('[T18] Step 1: Verifying database connection is available...');
  const dbDropdown = page.locator('#database-selector');
  await expect(dbDropdown).toBeVisible({ timeout: 10000 });

  // Wait for options to populate
  await page.waitForTimeout(2000);
  const options = await dbDropdown.locator('option').all();
  console.log(`[T18] Found ${options.length} database options`);

  // CRITICAL: Chat2DB requires at least one database connection to function
  // The test setup should have created a test database connection
  if (options.length <= 1) {
    throw new Error('[T18] FAIL: No database connections available. Chat2DB requires at least one database connection to be functional.');
  }

  console.log('[T18] Database connection verified - proceeding with Chat2DB tests');

  // Select the first real database (not the placeholder)
  await dbDropdown.selectOption({ index: 1 });
  await page.waitForTimeout(500);

  // Step 2: Connect (Athena's SQL runs on this connection: without it there is no result to check)
  console.log('[T18] Step 2: Connecting to database...');
  const connectBtn = page.locator('#btn-connect-database');
  await expect(connectBtn).toBeVisible({ timeout: 5000 });
  await connectBtn.click();
  await expect(page.locator('body'), '[T18] the database connects').toContainText('Connected to', { timeout: 15000 });
  console.log('[T18] Database connected');

  // Step 3: L1 Basic query
  console.log('[T18] Step 3: L1 Basic query — "Show me all products"');
  await expect(page.locator('#chat-input-textarea')).toBeVisible({ timeout: 5000 });
  await askAthena(page, 'Show me all products with their category names', 'L1');
  const hasSql = await page.locator('#chat-last-sql').isVisible();
  const hasTable = await page.locator('#chat-last-table').isVisible();
  console.log(`[T18] L1: SQL block=${hasSql}, Table=${hasTable}`);
  expect(hasSql || hasTable, '[T18] L1: Athena answers with SQL or its result').toBe(true);
  console.log('[T18] L1 Basic query passed — Athena answered');

  // Step 4: L2 Analytics query
  console.log('[T18] Step 4: L2 Analytics — "Revenue by customer"');
  await askAthena(page, 'What is the total sales revenue by customer?', 'L2');
  // The new answer brings its own table (the newest answer's is #chat-last-table)
  await expect(page.locator('#chat-last-table'), '[T18] L2: the answer has a result table').toBeVisible();
  console.log('[T18] L2 Analytics query passed — Athena answered');

  // Step 5: L3 Follow-up query
  console.log('[T18] Step 5: L3 Follow-up — "Only top 5"');
  await askAthena(page, 'Only show the top 5', 'L3');
  // The latest table should have <= 5 data rows (its count line: "<n> rows · <ms> ms")
  const rowCount = page.locator('#chat-last-table-count');
  if ((await rowCount.count()) > 0) {
    const rows = parseInt(await rowCount.innerText(), 10);
    console.log(`[T18] L3: Latest table has ${rows} rows`);
    expect(rows, '[T18] L3: the follow-up keeps to the top 5').toBeLessThanOrEqual(5);
  }
  console.log('[T18] L3 Follow-up query passed — Athena answered (context retained)');
}

/**
 * One question to Athena in Chat2DB: its turn starts (#chat-thinking-indicator is there for the whole turn), ends, and the answer is
 * not an error. The chat-last-* ids are on the newest message only, so the checks after this read this answer, never an older one.
 * An error box (no AI account, Athena refused or unreachable, no model) fails the test with its own words.
 */
async function askAthena(page: Page, question: string, label: string): Promise<void> {
  const input = page.locator('#chat-input-textarea');
  await input.fill(question);
  await input.press('Enter');
  const thinking = page.locator('#chat-thinking-indicator');
  await expect(thinking, `[T18] ${label}: the question reaches Athena`).toBeVisible({ timeout: 10000 });
  await expect(thinking, `[T18] ${label}: Athena answers`).toHaveCount(0, { timeout: ATHENA_ANSWER_TIMEOUT });
  const error = page.locator('#chat-last-error');
  if (await error.isVisible()) {
    throw new Error(`[T18] ${label}: Chat2DB showed an error instead of Athena's answer: ${(await error.innerText()).trim().slice(0, 300)}`);
  }
}
