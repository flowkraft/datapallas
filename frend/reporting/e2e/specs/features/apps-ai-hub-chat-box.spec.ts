import { Page } from '@playwright/test';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';
import { ConnectionsTestHelper } from '../../helpers/areas/connections-test-helper';
import { ScriptedAiProvider } from '../../helpers/scripted-ai-provider';
import { AgoraRun, AgoraStart, FluentTesterAgora, agoraTest as test } from '../../helpers/fluent-tester-agora';
import { ASK, CHAT_BOX_SCRIPTS, FREIGHT_WIDGET_ID, HEADLINE, LONG_NOTES, dashboardScript } from './apps-ai-hub-chat-box.scripts';

/**
 * The chat box (the chat widget at the bottom right, Alt+2): a user asks an agent from any page of the Agora, switches
 * agents, stops an answer on its way, sizes the box, and has Athena build a dashboard on a Data Canvas. The agents' answers are scripted; Athena's
 * dashboard turn calls her real canvas script in Letta Code, so the canvas the page shows again is the backend's. The
 * canvas's database is a DataPallas connection made for the file ("Northwind Test", the sample Northwind SQLite).
 */
const AGORA_TEST_MS = 15 * 60_000;
const DB_NAME = 'Northwind Test';
const DB_CODE = 'db-northwind-test-sqlite';
const DB_FILE = 'db-northwind-test-sqlite\\.xml';
const BOX = '[data-testid="hub-chat-box"]';
const ANSWER = '[data-testid="hub-chat-line"][data-role="assistant"]';
/** One + or - makes the box this much bigger or smaller, both ways (HubWindowHost.tsx). */
const STEP = 60;

test.describe('Agora: the chat box', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  let firstPage: Page;
  let run: AgoraRun | null = null;
  let dbCreated = false;
  const agora = (): FluentTesterAgora => {
    if (!run) throw new Error('The Agora did not start (see beforeAll).');
    return run.agora;
  };

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    firstPage = await AgoraStart.dataPallasPage(beforeAfterAll);
    await ConnectionsTestHelper.createAndAssertNewDatabaseConnection(new FluentTester(firstPage), DB_NAME, 'sqlite');
    dbCreated = true;
    run = await AgoraStart.start(firstPage, CHAT_BOX_SCRIPTS);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    try {
      await AgoraStart.stop(firstPage, run);
    } finally {
      if (dbCreated) await ConnectionsTestHelper.deleteAndAssertDatabaseConnection(new FluentTester(firstPage), DB_FILE, 'sqlite');
    }
  });

  test('On any page a user opens the chat box with Alt+2, asks Athena, minimizes it to its button and finds the answer again', async () => {
    await agora()
      .gotoAgora('/workspaces')
      .pressKey('Alt+2')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'athena')
      .askInChatBox(ASK.athena)
      .scriptShouldHaveAnswered('athena-from-this-page')
      .chatBoxAnswerShouldContain('dashboard on a Data Canvas')
      .click('[data-testid="hub-chat-hide"]')
      .elementShouldNotBeVisible(BOX)
      .waitOnElementToContainText('[data-testid="hub-chat-bar"]', 'Athena')
      .click('[data-testid="hub-chat-bar"]')
      .waitOnElementToContainText(ANSWER, 'dashboard on a Data Canvas')
      .pressKey('Alt+2')
      .waitOnElementToBecomeVisible('[data-testid="hub-chat-bar"]')
      .pressKey('Alt+2')
      .waitOnElementToBecomeVisible(BOX)
      // closed, the conversation stays: Alt+2 opens it again
      .click('[data-testid="hub-chat-close"]')
      .elementShouldNotBeVisible(BOX)
      .elementShouldNotBeVisible('[data-testid="hub-chat-bar"]')
      .pressKey('Alt+2')
      .waitOnElementToContainText(ANSWER, 'dashboard on a Data Canvas')
      .noOutsideCallsSoFar();
  });

  test('A user switches between Athena and Hermes and finds each conversation where it was left', async () => {
    await agora()
      .gotoAgora('/agents')
      .openAgentsTab('team')
      .click('#agent-chat-athena')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'athena')
      .askInChatBox(ASK.athena)
      .chatBoxAnswerShouldContain('dashboard on a Data Canvas')
      // minimized first: the box covers the cards at the bottom right
      .pressKey('Alt+2')
      .click('#agent-chat-hermes')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'hermes')
      .askInChatBox(ASK.hermes)
      .scriptShouldHaveAnswered('hermes-portal-page')
      .chatBoxAnswerShouldContain('grails-app/views/portal')
      .pressKey('Alt+2')
      .click('#agent-chat-athena')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'athena')
      .waitOnElementToContainText('[data-testid="hub-chat-line"][data-role="user"]', ASK.athena)
      .waitOnElementToContainText(ANSWER, 'dashboard on a Data Canvas')
      .pressKey('Alt+2')
      .click('#agent-chat-hermes')
      .waitOnElementToContainText('[data-testid="hub-chat-line"][data-role="user"]', ASK.hermes)
      .waitOnElementToContainText(ANSWER, 'grails-app/views/portal');
  });

  test('A user stops Hermes\' long answer while it is on its way, asks him for less, and gets the short answer', async () => {
    await agora()
      .gotoAgora('/agents')
      .openAgentsTab('team')
      .click('#agent-chat-hermes')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'hermes')
      .setValue('[data-testid="hub-chat-input"]', ASK.notes)
      .click('[data-testid="hub-chat-send"]')
      // his model was asked (it takes its time): the user stops the answer
      .scriptShouldHaveAnswered('hermes-long-notes')
      .click('[data-testid="hub-chat-stop"]')
      .waitOnElementToContainText(`${ANSWER}[data-status="stopped"]`, 'Stopped.')
      .elementShouldNotBeVisible('[data-testid="hub-chat-stop"]')
      .askInChatBox(ASK.headline)
      .scriptShouldHaveAnswered('hermes-headline')
      .chatBoxAnswerShouldContain(HEADLINE)
      // the stopped answer never comes
      .elementShouldNotBeVisible(`${ANSWER}:has-text("${LONG_NOTES}")`)
      .noOutsideCallsSoFar();
  });

  test('A user makes the chat box bigger with + and finds it as big after a reload, then makes it smaller again with -', async () => {
    // The box sits at the bottom right (it is not moved); + and - size it while the Agora window is shown.
    await agora()
      .gotoAgora('/workspaces')
      .pressKey('Alt+2')
      .waitOnElementToBecomeVisible(BOX)
      .noteChatBoxSize()
      .pressOutsideFields('p')
      .waitOnElementToBecomeVisible('[data-testid="hub-window"]')
      .pressOutsideFields('+')
      .pressOutsideFields('+')
      .chatBoxShouldMeasureNoted(2 * STEP, 2 * STEP)
      .gotoAgora('/workspaces')
      .pressKey('Alt+2')
      .waitOnElementToBecomeVisible(BOX)
      .chatBoxShouldMeasureNoted(2 * STEP, 2 * STEP)
      .pressOutsideFields('p')
      .waitOnElementToBecomeVisible('[data-testid="hub-window"]')
      .pressOutsideFields('-')
      .pressOutsideFields('-')
      .chatBoxShouldMeasureNoted(0, 0);
  });

  test('On a new Data Canvas a user asks Athena from her avatar for a small dashboard, and the canvas shows her chart, after a reload too', async () => {
    await agora()
      .gotoAgora('/explore-data')
      .click('#btnNewCanvas')
      .waitOnElementToBecomeVisible('#selectConnection')
      .dropDownSelectOptionHavingValue('#selectConnection', DB_CODE);
    if (!run) throw new Error('The Agora did not start (see beforeAll).');
    const canvasId = decodeURIComponent(new URL(run.page.url()).pathname.split('/').pop() ?? '');
    // her turn calls her canvas script on this canvas, made now
    ScriptedAiProvider.useScripts({ ...CHAT_BOX_SCRIPTS, scripts: [...CHAT_BOX_SCRIPTS.scripts, dashboardScript(canvasId, DB_CODE)] });
    await agora()
      .click('[data-testid="hub-athena-bubble"]')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'athena')
      .askInChatBox(ASK.dashboard)
      .scriptShouldHaveAnswered('athena-dashboard', 2)
      .chatBoxAnswerShouldContain('Publish it when you like it')
      .waitOnElementToBecomeVisible(`[id="widgetViz-${FREIGHT_WIDGET_ID}"]`)
      .gotoAgora(`/explore-data/${encodeURIComponent(canvasId)}`)
      .waitOnElementToBecomeVisible(`[id="widgetViz-${FREIGHT_WIDGET_ID}"]`)
      .inputShouldHaveValue('#selectConnection', DB_CODE)
      .noOutsideCallsSoFar();
  });
});
