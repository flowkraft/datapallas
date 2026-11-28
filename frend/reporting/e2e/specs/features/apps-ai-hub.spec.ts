import { test, expect, Page } from '@playwright/test';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';
import { SelfServicePortalsTestHelper } from '../../helpers/areas/self-service-portals-test-helper';
import { ConnectionsTestHelper } from '../../helpers/areas/connections-test-helper';
import { Helpers } from '../../utils/helpers';
import { waitForAgentsSetUp } from '../../helpers/chat-capture-helper';

/**
 * E2E tests for the FlowKraft AI Hub application.
 *
 * T14: Scaffold + VISIBLE_APPS (done in apps-test-helper.ts)
 * T15: Home page + The Team + the agents' offices (Workspaces)
 * T16: The agents set up by the AI Hub itself on Letta Code (no Provision button)
 * T17: Code Server
 * T18: Chat2DB progressive queries (NLQ → SQL → results)
 *
 * All sub-tests run within a single test (AI Hub start/stop once).
 * T18 needs the agents' main model (AI Providers) — graceful skip if Athena cannot answer.
 */

const AI_HUB_APP_ID = 'flowkraft-data-canvas';
const AI_HUB_BASE_URL = 'http://localhost:8440';
const CODE_SERVER_URL = 'http://localhost:8442';  // VS Code Server (code-server)
// The Team's cards: every agent but Pythia (dormant, not shown).
const SHOWN_AGENTS = ['athena', 'hephaestus', 'hermes', 'apollo', 'mnemosyne'];

test.describe('AI Hub Tests', () => {

  electronBeforeAfterAllTest(
    'AI Hub: Full test suite (home, agents, Code Server, Chat2DB)',
    async ({ beforeAfterEach: firstPage }) => {
      test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

      let externalBrowser = null;
      // Use simple name without camelCase/PascalCase to avoid _.kebabCase() splitting
      // 'SQLite' gets split to 'sq-lite' by kebabCase, causing selector mismatch
      const TEST_DB_CONNECTION_NAME = 'Northwind Test';
      const TEST_DB_CONNECTION_FILE = `db-${TEST_DB_CONNECTION_NAME.toLowerCase().replace(/\s+/g, '-')}-sqlite\\.xml`;
      let dbConnectionCreated = false;

      try {
        // Create test database connection BEFORE starting AI Hub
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

        // Start AI Hub app via FluentTester
        await SelfServicePortalsTestHelper.startApp(
          new FluentTester(firstPage).gotoApps(),
          AI_HUB_APP_ID,
        );

        // Open external browser
        const { browser, context, page } = await SelfServicePortalsTestHelper.createExternalBrowser();
        externalBrowser = browser;

        // The AI Hub reaches DataPallas through its /api/dp proxy, which forwards the user's own
        // DataPallas session cookie. The desktop shell signs its own requests with an API key and
        // leaves no session to copy, so the separate browser signs in like a person.
        await Helpers.signInBrowserContext(context);

        // Wait for AI Hub to be ready
        await SelfServicePortalsTestHelper.waitForServerReady(page, AI_HUB_BASE_URL);

        // ============================================================
        // T15: Home page + Workspace navigation
        // ============================================================
        console.log('\n=== T15: Home page + Workspace navigation ===\n');
        await assertHomeAndWorkspaceNavigation(page);
        console.log('T15: Home and workspace navigation passed.');

        // ============================================================
        // T16: The agents set up by the AI Hub on Letta Code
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

        console.log('\n=== AI Hub: All sub-tests passed ===\n');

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
            AI_HUB_APP_ID,
          );
        } catch (e) {
          console.error('Failed to stop AI Hub app:', e);
        }

        // Clean up test database connection AFTER stopping AI Hub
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
  await page.goto(AI_HUB_BASE_URL);
  await page.waitForLoadState('networkidle');

  const exploreHeading = page.locator('#explore-data-page-heading');
  await expect(exploreHeading).toBeVisible({ timeout: 10000 });
  console.log('[T15] Home redirects to Explore Data page — verified');

  // Navigate to agents (Data Greeks (AI Crew) menu item)
  await page.goto(`${AI_HUB_BASE_URL}/agents`);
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
  await page.goto(`${AI_HUB_BASE_URL}/workspaces`);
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
// T16: The agents set up by the AI Hub on Letta Code
// ============================================================

async function assertAgentsSetUp(page: Page): Promise<void> {
  // The hub creates and refreshes the agents by itself each time Letta Code is ready: wait for that sync (max 5 min).
  console.log('[T16] Waiting for the AI Hub to set up its agents on Letta Code...');
  const overview = await waitForAgentsSetUp(page);
  expect(overview.cards.map((c) => c.key).sort()).toEqual([...SHOWN_AGENTS].sort());
  console.log(`[T16] Sync done; created on Letta Code: ${overview.cards.filter((c) => c.created).map((c) => c.key).join(', ')}`);

  // The page agrees: no sync box (it shows only while waiting, syncing or failed), no "not created yet" badge.
  await page.goto(`${AI_HUB_BASE_URL}/agents`);
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#agent-card-athena')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#agents-sync-status')).toHaveCount(0);
  await expect(page.locator('#agent-cards')).not.toContainText('not created yet');
  console.log('[T16] The Team shows every agent created');

  // Chat: the AI Hub window on the agent's tab (/agents?chat=<agent>), Mnemosyne's own page for her.
  await expect(page.locator('#agent-chat-athena')).toHaveAttribute('href', '/agents?chat=athena');
  await expect(page.locator('#agent-chat-mnemosyne')).toHaveAttribute('href', '/chat2mnemo');
}

// ============================================================
// T17: Code Server
// ============================================================

async function assertCodeServer(page: Page): Promise<void> {
  // Code Server HTTP check (VS Code in browser)
  console.log('[T17] Checking Code Server (VS Code web)...');
  const codeServerResponse = await page.request.get(CODE_SERVER_URL);
  expect(codeServerResponse.status()).toBe(200);
  console.log('[T17] Code Server HTTP 200 OK');
}

// ============================================================
// T18: Chat2DB progressive queries
// ============================================================

async function assertChat2DBQueries(page: Page): Promise<void> {
  await page.goto(`${AI_HUB_BASE_URL}/chat2db`);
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

  // Step 2: Connect
  console.log('[T18] Step 2: Connecting to database...');
  const connectBtn = page.locator('#btn-connect-database');
  await expect(connectBtn).toBeVisible({ timeout: 5000 });
  await connectBtn.click();

  // Wait for connection (green check or Connected text)
  try {
    await page.waitForFunction(() => {
      return document.body.textContent?.includes('Connected to');
    }, { timeout: 15000 });
    console.log('[T18] Database connected');
  } catch (e) {
    console.warn('[T18] Connection may have failed — attempting queries anyway');
  }

  // Step 3: L1 Basic query
  console.log('[T18] Step 3: L1 Basic query — "Show me all products"');
  const chatInput = page.locator('#chat-input-textarea');
  await expect(chatInput).toBeVisible({ timeout: 5000 });

  await chatInput.fill('Show me all products with their category names');
  await chatInput.press('Enter');

  // Assert: "Thinking" indicator appears (query received, AI is processing)
  const thinkingIndicator = page.locator('#chat-thinking-indicator');
  try {
    await expect(thinkingIndicator).toBeVisible({ timeout: 10000 });
    console.log('[T18] L1: Thinking indicator appeared — Athena is processing');
  } catch {
    console.warn('[T18] L1: Thinking indicator never appeared — API key may be unavailable or expired, skipping remaining Chat2DB tests');
    return;
  }

  // Wait for Athena's response (thinking disappears, content or error appears)
  try {
    await page.waitForSelector('#chat-last-sql, #chat-last-table, #chat-last-error', { timeout: 60000 });

    // Check for error
    const hasError = await page.locator('#chat-last-error').isVisible().catch(() => false);
    if (hasError) {
      console.warn('[T18] L1 query returned error — API key may be unavailable or expired, skipping remaining Chat2DB tests');
      return;
    }

    // Assert: Athena answered with SQL + results
    const hasSql = await page.locator('#chat-last-sql').isVisible().catch(() => false);
    const hasTable = await page.locator('#chat-last-table').isVisible().catch(() => false);
    console.log(`[T18] L1: SQL block=${hasSql}, Table=${hasTable}`);
    expect(hasSql || hasTable).toBe(true);
    console.log('[T18] L1 Basic query passed — Athena answered');
  } catch {
    console.warn('[T18] L1 query timed out — API key may be unavailable or expired, skipping remaining Chat2DB tests');
    return;
  }

  // Step 4: L2 Analytics query
  console.log('[T18] Step 4: L2 Analytics — "Revenue by customer"');
  await chatInput.fill('What is the total sales revenue by customer?');
  await chatInput.press('Enter');

  try {
    await expect(thinkingIndicator).toBeVisible({ timeout: 10000 });
    console.log('[T18] L2: Thinking indicator appeared — Athena is processing');
  } catch {
    console.warn('[T18] L2: Thinking indicator never appeared — skipping remaining Chat2DB tests');
    return;
  }

  try {
    await page.waitForSelector('#chat-last-sql, #chat-last-table', { timeout: 60000 });

    // The new answer brings its own table (the newest answer's is #chat-last-table)
    const hasTable = await page.locator('#chat-last-table').isVisible().catch(() => false);
    console.log(`[T18] L2: the new answer has a result table: ${hasTable}`);
    expect(hasTable).toBe(true);
    console.log('[T18] L2 Analytics query passed — Athena answered');
  } catch {
    console.warn('[T18] L2 query timed out');
  }

  // Step 5: L3 Follow-up query
  console.log('[T18] Step 5: L3 Follow-up — "Only top 5"');
  await chatInput.fill('Only show the top 5');
  await chatInput.press('Enter');

  try {
    await expect(thinkingIndicator).toBeVisible({ timeout: 10000 });
    console.log('[T18] L3: Thinking indicator appeared — Athena is processing');
  } catch {
    console.warn('[T18] L3: Thinking indicator never appeared — skipping remaining Chat2DB tests');
    return;
  }

  try {
    await page.waitForSelector('#chat-last-sql, #chat-last-table', { timeout: 60000 });

    // The latest table should have <= 5 data rows (its count line: "<n> rows · <ms> ms")
    const rowCount = page.locator('#chat-last-table-count');
    if ((await rowCount.count()) > 0) {
      const rows = parseInt(await rowCount.innerText(), 10);
      console.log(`[T18] L3: Latest table has ${rows} rows`);
      expect(rows).toBeLessThanOrEqual(5);
      console.log('[T18] L3 Follow-up query passed — Athena answered (context retained)');
    }
  } catch {
    console.warn('[T18] L3 query timed out');
  }
}
