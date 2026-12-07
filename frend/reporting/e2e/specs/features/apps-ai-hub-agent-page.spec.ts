import * as fs from 'fs';
import { Constants } from '../../utils/constants';
import { AgoraFile, AgoraStart, FluentTesterAgora, agentsHqFile, agoraTest as test } from '../../helpers/fluent-tester-agora';
import { AGENT_PAGE_SCRIPTS, ASK, BOARD_IN_HQ, CARDS, NOTE, NOTE_INDEX } from './apps-ai-hub-agent-page.scripts';

/**
 * An agent's page (/agents/hermes): its Kanban board, Details (skills, tools, memory files and their history, the model),
 * Debug (the model and context, the messages, the tool calls, the model calls) and Reset memory. Hermes' answers are
 * scripted; his board is written by his own shell call, and the model, messages and tool calls shown are Letta Code's and
 * the key-proxy's. (Mnemosyne's page, with no board, is in apps-ai-hub-mnemo.spec.ts.)
 */
const AGORA_TEST_MS = 15 * 60_000;
const BOX = '[data-testid="hub-chat-box"]';
const OTHER_MODEL = 'scripted-model-03';
const HIS_NOTE = `#agent-memory-files [data-testid="agent-memory-file"][data-file="${NOTE}"]`;
/** His persona among his memory files (his role file starts "I am Hermes" too). */
const HIS_PERSONA = '#agent-memory-files [data-testid="agent-memory-file"][data-file="persona.md"]';

test.describe('Agora: an agent\'s page (Hermes)', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  // his board's file, removed before the file's journeys and after them
  const theAgora = new AgoraFile(AGENT_PAGE_SCRIPTS, {
    setUp: () => fs.rmSync(agentsHqFile(BOARD_IN_HQ), { force: true }),
    tearDown: () => fs.rmSync(agentsHqFile(BOARD_IN_HQ), { force: true }),
  });
  const agora = (): FluentTesterAgora => theAgora.agora();
  /** His page, on one of its tabs. */
  const hisPage = (tab: 'board' | 'details' | 'debug') => agora().openAgentPage('hermes', tab);
  /** From his page's Chat, asked in his chat box; the box minimized after his answer (it covers the page's bottom right). */
  const askHim = (steps: FluentTesterAgora, text: string, script: string, turn?: number) =>
    steps
      .click('#agent-page-chat')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'hermes')
      .askInChatBox(text)
      .scriptShouldHaveAnswered(script, turn)
      .pressKey('Alt+2');
  /** His board's card, put there once (the first journey asks him; a later one asks only when it is not there). */
  const withHisCard = (tab: 'board' | 'details' | 'debug') =>
    fs.existsSync(agentsHqFile(BOARD_IN_HQ)) ? hisPage(tab) : askHim(hisPage(tab), ASK.board, 'hermes-board-card', 2);

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await theAgora.setUp(beforeAfterAll);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await theAgora.tearDown();
  });

  test('On Hermes\' page a user sees he has no board yet, asks him from Chat to take a task, and finds it on his Board tab', async () => {
    await askHim(
      hisPage('board')
        .waitOnElementToContainText('#agent-page-heading', 'Hermes')
        .waitOnElementToContainText('[data-testid="agent-board"] [data-testid="board-missing"]', 'No Kanban board yet'),
      ASK.board, 'hermes-board-card', 2,
    )
      .fileContentShouldContain(agentsHqFile(BOARD_IN_HQ), CARDS.doing)
      .openAgentPage('hermes', 'board')
      .waitOnElementToContainText('[data-testid="agent-board"] [data-testid="kb-col-doing"]', CARDS.doing)
      .waitOnElementToContainText('[data-testid="agent-board"] [data-testid="kb-col-todo"]', CARDS.todo)
      .noOutsideCallsSoFar();
  });

  test('In Details a user reads one of his skills, sees the tools he called with, and reads a memory file and its history', async () => {
    await withHisCard('details')
      .click('[data-testid="agent-skill"][data-skill="kanban-board"]')
      .elementAttributeShouldHaveValue('#agent-skill-open', 'data-skill', 'kanban-board')
      .waitOnElementToContainText('#agent-skill-text', 'Kanban')
      .click('#agent-skill-close')
      .elementShouldNotBeVisible('#agent-skill-open')
      // his tools, read from his last request to the model
      .waitOnElementToBecomeVisible('#agent-tools [data-testid="agent-tool"][data-tool="Bash"]')
      .waitOnElementToContainText(HIS_PERSONA, 'I am Hermes')
      .waitOnElementToBecomeVisible('#agent-memory-history [data-testid="agent-memory-commit"]:first-child')
      .noOutsideCallsSoFar();
  });

  test('A user gives Hermes another model on his page, his next answer comes from it, and the user puts his model back', async () => {
    await askHim(
      withHisCard('details')
        .waitOnElementToContainText('[data-testid="debug-model"]', AgoraStart.MODEL)
        .click('[data-testid="model-change"]')
        .pickModelInWindow(OTHER_MODEL)
        .waitOnElementToContainText('[data-testid="debug-model"]', OTHER_MODEL),
      ASK.model, 'hermes-on-model',
    )
      .scriptShouldHaveAnsweredOnModel('hermes-on-model', OTHER_MODEL)
      .click('[data-testid="model-change"]')
      .pickModelInWindow(AgoraStart.MODEL)
      .waitOnElementToContainText('[data-testid="debug-model"]', AgoraStart.MODEL);
  });

  test('In Debug a user reads his model and context, finds and pages through his messages, and opens the tool call that wrote his board', async () => {
    // the messages it pages through are its own, more than a page holds (5) without the tests before it: his board's exchange
    // (3 listed: the question and his 2 answers) and two more of its own (2 each); its own questions: the test before asked
    // him his model (round 6: the same question twice on the page)
    await askHim(askHim(withHisCard('debug'), ASK.messages, 'hermes-on-messages'), ASK.context, 'hermes-on-context')
      .click('[data-testid="debug-refresh"]')
      .waitOnElementToContainText('[data-testid="debug-model"]', AgoraStart.MODEL)
      .waitOnElementToContainText('[data-testid="debug-context-size"]', 'Actual')
      .waitOnElementToBecomeVisible(`[data-testid="debug-message"]:has-text("${ASK.context}")`)
      .waitOnElementToContainText('[data-testid="messages-page"]', 'Page 1 of')
      .click('[data-testid="messages-next"]')
      .waitOnElementToContainText('[data-testid="messages-page"]', 'Page 2 of')
      .click('[data-testid="messages-prev"]')
      .setValue('[data-testid="messages-search"]', 'Kanban board')
      .waitOnElementToBecomeVisible(`[data-testid="debug-message"]:has-text("${ASK.board}")`)
      .elementShouldNotBeVisible(`[data-testid="debug-message"]:has-text("${ASK.context}")`)
      // the call that wrote his board, with its command
      .waitOnElementToBecomeVisible('[data-testid="debug-tool-calls-table-row"]:has-text("Bash")')
      .click('[data-testid="debug-tool-calls-table-row"]:has-text("Bash") [data-testid="debug-tool-calls-table-open"]')
      .waitOnElementToContainText('[data-testid="tool-call-modal"]', 'board-hermes.org')
      .pressKey('Escape')
      .elementShouldNotBeVisible('[data-testid="tool-call-modal"]')
      // the model calls the key-proxy saw
      .waitOnElementToBecomeVisible('[data-testid="right-now-calls"]')
      .noOutsideCallsSoFar();
  });

  test('Hermes keeps a note in his memory; a user resets his memory after confirming, and the note is gone, his own files stay', async () => {
    await askHim(hisPage('details'), ASK.note, 'hermes-memory-note', 2)
      .openAgentPage('hermes', 'details')
      .waitOnElementToContainText(HIS_NOTE, 'GSP view')
      .openAgentPage('hermes', 'debug')
      .click('[data-testid="reset-memory"]')
      // his note and its folder's index, all he added on top of his definition
      .waitOnElementToContainText('[data-testid="reset-memory-plan"]', `2 removed: ${NOTE_INDEX}, ${NOTE}`)
      .click('[data-testid="reset-memory-yes"]')
      .waitOnElementToContainText('[data-testid="reset-memory-done"]', 'Done:')
      .click('[data-testid="reset-memory-done-close"]')
      .elementShouldNotBeVisible('[data-testid="reset-memory-done"]')
      .openAgentPage('hermes', 'details')
      .waitOnElementToContainText(HIS_PERSONA, 'I am Hermes')
      .elementShouldNotBeVisible(HIS_NOTE);
  });
});
