import { Page } from '@playwright/test';
import { Constants } from '../../utils/constants';
import { AgoraRun, AgoraStart, FluentTesterAgora, agoraTest as test } from '../../helpers/fluent-tester-agora';
import { LEARNING_DB, LEARNING_DB_TINY, LEO, LESSON, MNEMO_SCRIPTS } from './apps-ai-hub-mnemo.scripts';

/**
 * Finding Mnemo, Mnemosyne's page (/chat2mnemo): Leo learns SQL on the DataZeus learning database DataPallas ships
 * (Northwind Co, Small: DuckDB, read-only), as in the Mnemosyne GIF. Her answers are scripted; Leo's query runs for real
 * in the SQL panel, so its rows and its error are the database's.
 */
const AGORA_TEST_MS = 15 * 60_000;

test.describe('Agora: Finding Mnemo (Mnemosyne)', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  let firstPage: Page;
  let run: AgoraRun | null = null;
  const agora = (): FluentTesterAgora => {
    if (!run) throw new Error('The Agora did not start (see beforeAll).');
    return run.agora;
  };
  /** Her page, connected to the learning database, with the SQL panel open. */
  const atTheLesson = () =>
    agora()
      .openChatPage('mnemo')
      .connectOnChatPage(LEARNING_DB)
      .click('#btn-expand-sql-panel')
      .waitOnElementToBecomeVisible('#sql-panel');
  /** Leo runs his query in the SQL panel and waits for its rows. */
  const runs = (steps: FluentTesterAgora, sql: string, rows: number) =>
    steps
      .typeInSqlPanel(sql)
      .click('#btn-sql-panel-run')
      .elementAttributeShouldHaveValue('#sql-panel-status', 'data-state', 'done')
      .waitOnElementToContainText('#sql-panel-status', `${rows} rows`)
      .waitOnElementToBecomeVisible('#sql-panel-results');

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    firstPage = await AgoraStart.dataPallasPage(beforeAfterAll);
    run = await AgoraStart.start(firstPage, MNEMO_SCRIPTS);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await AgoraStart.stop(firstPage, run);
  });

  test('Leo finds the learning databases first on her page and connects the Northwind Co one', async () => {
    await agora()
      .openChatPage('mnemo')
      .waitOnElementToBecomeVisible('#chat-empty')
      .elementAttributeShouldHaveValue(`#database-selector option[value="${LEARNING_DB_TINY}"]`, 'value', LEARNING_DB_TINY)
      .elementAttributeShouldHaveValue(`#database-selector option[value="${LEARNING_DB}"]`, 'value', LEARNING_DB)
      .connectOnChatPage(LEARNING_DB)
      .waitOnElementToContainText('#connection-status', LEARNING_DB)
      .waitOnElementToContainText('[data-testid="chat-message"][data-role="system"]', 'Connected to DataZeus Northwind Co, Small')
      .click('#btn-expand-sql-panel')
      .waitOnElementToBecomeVisible('#sql-panel-tables-count')
      .noOutsideCallsSoFar();
  });

  test('Leo runs the query of a lesson in the SQL panel and asks Mnemosyne which lesson it comes from', async () => {
    await runs(atTheLesson(), LESSON.weekly, LESSON.weeks)
      .click('#btn-sql-panel-ask')
      .waitOnInputValueToContainText('#chat-input-textarea', "date_trunc('week'")
      .addToChatInput(LEO.whichLesson)
      .askOnChatPage()
      .scriptShouldHaveAnswered('which-lesson')
      .chatPageAnswerShouldContain('Learn SQL · Series 2')
      .chatPageAnswerShouldContain('53 rows');
  });

  test('Leo takes her challenge per month, gets an error, reads her explanation and fixes the query himself', async () => {
    let steps = runs(atTheLesson(), LESSON.weekly, LESSON.weeks)
      .askOnChatPage(LEO.weeklyWorks)
      .scriptShouldHaveAnswered('weekly-works')
      .chatPageAnswerShouldContain('per month')
      // his first try: the SELECT says months, line 9 still groups by weeks
      .typeInSqlPanel(LESSON.monthlyForgot)
      .click('#btn-sql-panel-run')
      .elementAttributeShouldHaveValue('#sql-panel-status', 'data-state', 'failed')
      .waitOnElementToContainText('#sql-panel-error', LESSON.groupByError)
      .click('#btn-sql-panel-ask')
      .waitOnInputValueToContainText('#chat-input-textarea', 'It failed with:')
      .addToChatInput(LEO.whatDidIMiss)
      .askOnChatPage()
      .scriptShouldHaveAnswered('what-did-i-miss')
      .chatPageAnswerShouldContain('line 9 still groups by');
    steps = runs(steps, LESSON.monthly, LESSON.months);
    await steps
      .askOnChatPage(LEO.monthlyWorks)
      .scriptShouldHaveAnswered('monthly-works')
      .chatPageAnswerShouldContain('Well done, Leo!');
  });

  test('Leo comes back later: the page starts afresh on the same database list, and Up brings back what he last said', async () => {
    // The page keeps no conversation (its messages live in the page); the lines sent are kept in the browser, per agent.
    await atTheLesson()
      .askOnChatPage(LEO.weeklyWorks)
      .chatPageAnswerShouldContain('per month')
      .gotoAgora('/agents')
      .openChatPage('mnemo')
      .waitOnElementToBecomeVisible('#chat-empty')
      .connectOnChatPage(LEARNING_DB)
      .click('#chat-input-textarea')
      .pressKey('ArrowUp')
      .inputShouldHaveValue('#chat-input-textarea', LEO.weeklyWorks);
  });

  test('Mnemosyne keeps no Kanban board: her card on The Team and her page say so, while Athena has hers', async () => {
    await agora()
      .gotoAgora('/agents')
      .openAgentsTab('team')
      .waitOnElementToContainText('[data-testid="no-board"][data-agent="mnemosyne"]', 'teaches, she does not build')
      .waitOnElementToBecomeVisible('#agent-card-athena-board')
      .click('#agent-chat-mnemosyne')
      .waitOnElementToBecomeVisible('#chat-empty')
      .elementAttributeShouldHaveValue(`#database-selector option[value="${LEARNING_DB}"]`, 'value', LEARNING_DB)
      .gotoAgora('/agents/mnemosyne')
      .elementAttributeShouldHaveValue('#agent-tab-board', 'aria-selected', 'true')
      .waitOnElementToContainText('[data-testid="no-board"][data-agent="mnemosyne"]', 'Mnemosyne has no Kanban board');
  });
});
