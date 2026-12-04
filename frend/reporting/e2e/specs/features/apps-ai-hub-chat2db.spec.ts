import { Page } from '@playwright/test';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';
import { ConnectionsTestHelper } from '../../helpers/areas/connections-test-helper';
import { AgoraRun, AgoraStart, FluentTesterAgora, agoraTest as test } from '../../helpers/fluent-tester-agora';
import { CHAT2DB_SCRIPTS, NORTHWIND, QUESTION, SQL } from './apps-ai-hub-chat2db.scripts';

/**
 * Chat2DB, Athena's page: a user connects a database and asks in plain words. Athena's answers are scripted (the scripted
 * AI provider), but everything after them is real: Chat2DB runs her SQL on the Northwind SQLite test database, draws her
 * charts from the rows, and the page shows her diagrams (kroki.io answered in the browser). The database is a DataPallas
 * connection made for the file ("Northwind Test", on the sample Northwind SQLite) and removed at the end.
 */
const AGORA_TEST_MS = 15 * 60_000;
const DB_NAME = 'Northwind Test';
const DB_CODE = 'db-northwind-test-sqlite';
const DB_FILE = 'db-northwind-test-sqlite\\.xml';
const LAST_ANSWER = '#chat-assistant-last';

test.describe('Agora: Chat2DB (Athena)', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  let firstPage: Page;
  let run: AgoraRun | null = null;
  let dbCreated = false;
  const agora = (): FluentTesterAgora => {
    if (!run) throw new Error('The Agora did not start (see beforeAll).');
    return run.agora;
  };
  /** Athena's page, connected to the test database, with Send Tables on. */
  const connected = () => agora().connectChat2db(DB_CODE);

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    firstPage = await AgoraStart.dataPallasPage(beforeAfterAll);
    await ConnectionsTestHelper.createAndAssertNewDatabaseConnection(new FluentTester(firstPage), DB_NAME, 'sqlite');
    dbCreated = true;
    run = await AgoraStart.start(firstPage, CHAT2DB_SCRIPTS);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    try {
      await AgoraStart.stop(firstPage, run);
    } finally {
      if (dbCreated) await ConnectionsTestHelper.deleteAndAssertDatabaseConnection(new FluentTester(firstPage), DB_FILE, 'sqlite');
    }
  });

  test('A user connects the database, asks who the best customers are, and reads the SQL, the table and its count', async () => {
    await connected()
      .waitOnElementToContainText('[data-testid="chat-message"][data-role="system"]', `Connected to ${DB_NAME}`)
      .askOnChatPage(QUESTION.best)
      .scriptShouldHaveAnswered('best-customers')
      .chatPageAnswerShouldContain('five customers with the most revenue')
      .elementAttributeShouldHaveValue('#chat-last-table-count', 'data-rows', '5')
      .waitOnElementToContainText('#chat-last-table-count', '5 rows')
      .waitOnElementToContainText('#chat-last-table tbody tr:first-child', NORTHWIND.bestCustomer)
      .click('#chat-last-sql [data-testid="chat-sql-toggle"]')
      .waitOnElementToContainText('#chat-last-sql-code', 'ORDER BY Revenue DESC')
      .noOutsideCallsSoFar();
  });

  test('A user narrows the answer in a follow-up question and gets only the customers in Germany', async () => {
    await connected()
      .askOnChatPage(QUESTION.best)
      .elementAttributeShouldHaveValue('#chat-last-table-count', 'data-rows', '5')
      .askOnChatPage(QUESTION.germany)
      .scriptShouldHaveAnswered('only-germany')
      .chatPageAnswerShouldContain('narrowed to Germany')
      .elementAttributeShouldHaveValue('#chat-last-table-count', 'data-rows', String(NORTHWIND.germanCustomers))
      .waitOnElementToContainText('#chat-last-table thead', 'City')
      .click('#chat-last-sql [data-testid="chat-sql-toggle"]')
      .waitOnElementToContainText('#chat-last-sql-code', "Country = 'Germany'");
  });

  test('A user asks for the best customers, then for a chart of them, and sees the bars drawn from the rows', async () => {
    await connected()
      .askOnChatPage(QUESTION.best)
      .elementAttributeShouldHaveValue('#chat-last-table-count', 'data-rows', '5')
      .askOnChatPage(QUESTION.chart)
      .scriptShouldHaveAnswered('chart-that')
      .chatPageAnswerShouldContain('revenue of each of them as bars')
      .waitOnElementToBecomeVisible('#chat-last-viz img[alt="Visualization"]')
      .waitOnElementToBecomeVisible('#btn-chat-viz-fullscreen')
      .noOutsideCallsSoFar();
  });

  test('A user asks for an ER diagram of customers and orders and sees it drawn in the answer', async () => {
    await connected()
      .askOnChatPage(QUESTION.er)
      .scriptShouldHaveAnswered('er-diagram')
      .chatPageAnswerShouldContain('Customers place Orders')
      .elementAttributeShouldHaveValue('#chat-last-plantuml [data-testid="plantuml-diagram"]', 'data-state', 'drawn')
      .waitOnElementToBecomeVisible('#chat-last-plantuml svg')
      .waitOnElementToBecomeVisible('#btn-chat-plantuml-fullscreen')
      .noOutsideCallsSoFar();
  });

  test('A user runs their own SQL in the SQL panel, changes it, runs it again, and asks Athena what it does', async () => {
    await connected()
      .click('#btn-expand-sql-panel')
      .waitOnElementToBecomeVisible('#sql-panel')
      .waitOnElementToContainText('#sql-panel-tables-count', 'Tables (')
      .typeInSqlPanel(SQL.panelGermany)
      .click('#btn-sql-panel-run')
      .elementAttributeShouldHaveValue('#sql-panel-status', 'data-state', 'done')
      .waitOnElementToContainText('#sql-panel-status', `${NORTHWIND.germanCustomers} rows`)
      .waitOnElementToBecomeVisible('#sql-panel-results')
      .typeInSqlPanel(SQL.panelFrance)
      .click('#btn-sql-panel-run')
      .waitOnElementToContainText('#sql-panel-status', `${NORTHWIND.frenchCustomers} rows`)
      .click('#btn-sql-panel-ask')
      .waitOnInputValueToContainText('#chat-input-textarea', "Country = 'France'")
      .askOnChatPage()
      .scriptShouldHaveAnswered('explain-panel-sql')
      .chatPageAnswerShouldContain('lists the French customers')
      .click('#btn-sql-panel-collapse')
      .waitOnElementToBecomeVisible('#btn-expand-sql-panel');
  });

  test('A user leaves the page and comes back: the page starts afresh, Up brings the question back, and Clear starts over', async () => {
    // The page keeps no conversation (its messages live in the page); the questions sent are kept in the browser.
    await connected()
      .askOnChatPage(QUESTION.best)
      .elementAttributeShouldHaveValue('#chat-last-table-count', 'data-rows', '5')
      .gotoAgora('/agents')
      .openChatPage('db')
      .waitOnElementToBecomeVisible('#chat-empty')
      .connectChat2db(DB_CODE)
      .click('#chat-input-textarea')
      .pressKey('ArrowUp')
      .inputShouldHaveValue('#chat-input-textarea', QUESTION.best)
      .askOnChatPage()
      .elementAttributeShouldHaveValue('#chat-last-table-count', 'data-rows', '5')
      .click('#btn-chat-clear')
      .click('#btn-chat-clear-confirm')
      .elementShouldNotBeVisible('[data-testid="chat-message"][data-role="assistant"]')
      .waitOnElementToContainText('[data-testid="chat-message"][data-role="system"]', `Connected to ${DB_NAME}`);
  });

  test('A user copies one of Athena\'s ready-made prompts from her prompts panel, pastes it and sends it', async () => {
    const prompt = 'athena-explore-my-data';
    await connected()
      .click('#btn-agent-prompts')
      .elementAttributeShouldHaveValue('#agent-prompts-panel', 'data-open', 'true')
      .click(`#btn-agent-prompt-${prompt}`)
      .waitOnElementToContainText(`#agent-prompt-text-${prompt}`, 'explore my data just by asking questions')
      .click(`#btn-copy-agent-prompt-${prompt}`)
      .waitOnElementToContainText(`#btn-copy-agent-prompt-${prompt}`, 'Copied!')
      .click('#btn-agent-prompts-close')
      .elementAttributeShouldHaveValue('#agent-prompts-panel', 'data-open', 'false')
      .pasteInChatInput()
      .waitOnInputValueToContainText('#chat-input-textarea', 'explore my data just by asking questions')
      .askOnChatPage()
      .scriptShouldHaveAnswered('explore-my-data-prompt')
      .chatPageAnswerShouldContain('Ask me about your data in plain words');
  });

  test('A user likes an answer and corrects the words of their own question', async () => {
    const corrected = 'Who are our five best customers by revenue, all time?';
    await connected()
      .askOnChatPage(QUESTION.best)
      .elementAttributeShouldHaveValue('#chat-last-table-count', 'data-rows', '5')
      .click(`${LAST_ANSWER} [data-testid="chat-feedback-open"]`)
      .click(`${LAST_ANSWER} [data-testid="chat-feedback-react-up"]`)
      .waitOnElementToContainText(`${LAST_ANSWER} [data-testid="chat-feedback-mark"][data-emoji="👍"]`, 'You')
      .click('#chat-user-last [data-testid="chat-feedback-open"]')
      .click('#chat-user-last [data-testid="chat-feedback-edit"]')
      .setValue('#chat-user-last [data-testid="chat-feedback-edit-text"]', corrected)
      .click('#chat-user-last [data-testid="chat-feedback-edit-save"]')
      .waitOnElementToBecomeVisible('#chat-user-last [data-testid="chat-feedback-edited"]')
      .waitOnElementToContainText('#chat-user-last [data-testid="chat-message-text"]', 'all time');
  });

  test('Athena\'s SQL names a column the database does not have: the answer says the query failed and shows the technical details', async () => {
    await connected()
      .askOnChatPage(QUESTION.wrongColumn)
      .scriptShouldHaveAnswered('wrong-column')
      .elementAttributeShouldHaveValue('#chat-last-error', 'data-kind', 'error')
      .waitOnElementToContainText('#chat-last-error', 'The query failed against the database')
      .click('#chat-last-error [data-testid="chat-error-details-toggle"]')
      .waitOnElementToContainText('#chat-last-error [data-testid="chat-error-details-text"]', 'no such column')
      .waitOnElementToBecomeVisible('#btn-chat-copy-error');
  });
});
