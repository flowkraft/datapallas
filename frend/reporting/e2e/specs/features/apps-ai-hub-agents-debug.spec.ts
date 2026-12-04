import * as fs from 'fs';
import { Page } from '@playwright/test';
import { Constants } from '../../utils/constants';
import { AgoraRun, AgoraStart, FluentTesterAgora, agentsHqFile, agoraTest as test } from '../../helpers/fluent-tester-agora';
import { ScriptedAiProvider } from '../../helpers/scripted-ai-provider';
import { A2A_TEXT, AGENTS_DEBUG_SCRIPTS, ASK, FOLDERS_IN_HQ, HERMES_REPLY } from './apps-ai-hub-agents-debug.scripts';

/**
 * Agents Events & Debug (/agents-debug), for administrators: every agent's latest at a glance, the other events (tool calls and
 * compactions of all agents), the agents' messages to each other, the skills map, and the system clean. The agents' answers are
 * scripted; their tool calls are real (Hephaestus' folders, Athena's message to Hermes through her agent2agent skill), and
 * what the page shows is what Letta Code and the hub recorded.
 */
const AGORA_TEST_MS = 15 * 60_000;
const BOX = '[data-testid="hub-chat-box"]';
const row = (agent: string) => `[data-testid="glance-row"][data-agent="${agent}"]`;
const SKILL_FOR_HERMES = '[data-testid="skill-cell-hermes-datapallas-scripting"]';

test.describe('Agora: Agents Events & Debug', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  let firstPage: Page;
  let run: AgoraRun | null = null;
  const agora = (): FluentTesterAgora => {
    if (!run) throw new Error('The Agora did not start (see beforeAll).');
    return run.agora;
  };
  /** Asked from the agent's page Chat, in the chat box; the box minimized after the answer. */
  const ask = (steps: FluentTesterAgora, agent: string, text: string) =>
    steps
      .openAgentPage(agent, 'details')
      .click('#agent-page-chat')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', agent)
      .askInChatBox(text);
  /** Hephaestus makes his folders; Athena asks Hermes, he answers, his answer reaches her. */
  const theyWork = () =>
    ask(ask(agora(), 'hephaestus', ASK.folders)
      .scriptShouldHaveAnswered('hephaestus-month-folders', 13)
      .chatBoxAnswerShouldContain('The twelve folders of 2026 are there')
      .fileShouldExist(agentsHqFile(FOLDERS_IN_HQ, '2026-12'))
      .pressKey('Alt+2'), 'athena', ASK.hermes)
      .scriptShouldHaveAnswered('athena-asks-hermes', 2)
      .scriptShouldHaveAnswered('hermes-answers-athena')
      .scriptShouldHaveAnswered('athena-gets-reply')
      .pressKey('Alt+2');
  /** Their work, done once (the first journey asks them; a later one asks only when it was not done). */
  const withTheirWork = () =>
    (ScriptedAiProvider.log().some((r) => r.script === 'athena-gets-reply') && fs.existsSync(agentsHqFile(FOLDERS_IN_HQ, '2026-12'))
      ? agora()
      : theyWork()
    ).openAgentsDebug();

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    fs.rmSync(agentsHqFile(FOLDERS_IN_HQ), { recursive: true, force: true });
    firstPage = await AgoraStart.dataPallasPage(beforeAfterAll);
    run = await AgoraStart.start(firstPage, AGENTS_DEBUG_SCRIPTS);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    try {
      await AgoraStart.stop(firstPage, run);
    } finally {
      fs.rmSync(agentsHqFile(FOLDERS_IN_HQ), { recursive: true, force: true });
    }
  });

  test('After a user works with Hephaestus and Athena, the page shows each one\'s latest at a glance and opens Athena\'s Debug tab', async () => {
    await withTheirWork()
      .waitOnElementToContainText('#agents-debug-heading', 'Agents Events & Debug')
      .waitOnElementToBecomeVisible('[data-testid="glance-summary"]')
      .elementAttributeShouldHaveValue(`${row('hephaestus')} [data-testid="glance-status"]`, 'data-state', 'idle')
      .waitOnElementToContainText(`${row('hephaestus')} [data-testid="glance-last-action"]`, '2026-12')
      .waitOnElementToContainText(`${row('hephaestus')} [data-testid="glance-model"]`, AgoraStart.MODEL)
      .waitOnElementToContainText(`${row('hephaestus')} [data-testid="glance-actual"]`, 'Actual')
      .elementAttributeShouldHaveValue(`${row('athena')} [data-testid="glance-status"]`, 'data-state', 'idle')
      .waitOnElementToBecomeVisible(`${row('athena')} [data-testid="glance-last-action"]`)
      .click(`${row('athena')} [data-testid="glance-debug-link"]`)
      .waitOnElementToContainText('#agent-page-heading', 'Athena')
      .elementAttributeShouldHaveValue('#agent-tab-debug', 'aria-selected', 'true')
      .waitOnElementToBecomeVisible(`[data-testid="debug-message"]:has-text("${ASK.hermes}")`)
      .noOutsideCallsSoFar();
  });

  test('A user pages through the other events, finds one tool call and opens it, then reads Athena\'s message to Hermes and his answer', async () => {
    await withTheirWork()
      .waitOnElementToContainText('[data-testid="other-events-page"]', 'Page 1 of')
      .click('[data-testid="other-events-next"]')
      .waitOnElementToContainText('[data-testid="other-events-page"]', 'Page 2 of')
      .click('[data-testid="other-events-prev"]')
      .waitOnElementToContainText('[data-testid="other-events-page"]', 'Page 1 of')
      .setValue('[data-testid="other-events-search"]', 'e2e-reports/2026-07')
      .waitOnElementToContainText('[data-testid="other-events-page"]', 'Page 1 of 1 · 1 event')
      .click('[data-testid="other-events-row"] [data-testid="other-events-open"]')
      .waitOnElementToContainText('[data-testid="tool-call-modal"]', 'e2e-reports/2026-07')
      .pressKey('Escape')
      .elementShouldNotBeVisible('[data-testid="tool-call-modal"]')
      // the agents' messages to each other: Athena's question, Hermes' answer, delivered back to her
      .setValue('[data-testid="a2a-log-search"]', 'invoices controller')
      .waitOnElementToBecomeVisible('[data-testid="a2a-log-row"][data-status="answered"]')
      .elementAttributeShouldHaveValue('[data-testid="a2a-log-who"]', 'data-from', 'athena')
      .elementAttributeShouldHaveValue('[data-testid="a2a-log-who"]', 'data-to', 'hermes')
      .click('[data-testid="a2a-log-row"]')
      .waitOnElementToContainText('[data-testid="a2a-message-text"]', A2A_TEXT)
      .waitOnElementToContainText('[data-testid="a2a-answer-text"]', HERMES_REPLY)
      .elementAttributeShouldHaveValue('[data-testid="a2a-delivery"]', 'data-state', 'delivered')
      .pressKey('Escape')
      .elementShouldNotBeVisible('[data-testid="a2a-modal"]')
      .noOutsideCallsSoFar();
  });

  test('A user explores the skills map, wishes Hermes a skill, reviews it, and comes back without changing anything', async () => {
    await agora()
      .openAgentsDebug()
      .click('[data-testid="system-clean-button"]')
      .click('[data-testid="system-clean-skills"]')
      .waitOnElementToBecomeVisible('[data-testid="skills-grid"]')
      .elementAttributeShouldHaveValue('[data-testid="skill-cell-athena-agent2agent-communication"]', 'data-state', 'ok')
      .elementAttributeShouldHaveValue(SKILL_FOR_HERMES, 'data-state', 'none')
      .click(SKILL_FOR_HERMES)
      .elementAttributeShouldHaveValue(SKILL_FOR_HERMES, 'data-pending', 'add')
      .waitOnElementToContainText('[data-testid="skills-pending"]', '1 to give')
      .click('[data-testid="skills-review-button"]')
      .waitOnElementToContainText('[data-testid="skills-review-agent"][data-agent="hermes"]', 'datapallas-scripting')
      .click('[data-testid="skills-back"]')
      .click(SKILL_FOR_HERMES)
      .elementAttributeShouldHaveValue(SKILL_FOR_HERMES, 'data-pending', '')
      .click('[data-testid="skills-close"]')
      .elementShouldNotBeVisible('[data-testid="skills-modal"]')
      .openAgentPage('hermes', 'details')
      .waitOnElementToBecomeVisible('[data-testid="agent-skill"][data-skill="kanban-board"]')
      .elementShouldNotBeVisible('[data-testid="agent-skill"][data-skill="datapallas-scripting"]');
  });

  test('After confirming, a user deletes the agents\' messages to each other, then cleans every agent\'s message history', async () => {
    await withTheirWork()
      .click('[data-testid="system-clean-button"]')
      .click('[data-testid="system-clean-a2a"]')
      .waitOnElementToContainText('[data-testid="a2a-clean-info"]', 'message(s) in the log')
      .click('[data-testid="a2a-clean-yes"]')
      .waitOnElementToContainText('[data-testid="a2a-clean-done"]', 'Done:')
      .click('[data-testid="a2a-clean-close"]')
      .waitOnElementToBecomeVisible('[data-testid="a2a-log-none"]')
      // every agent's stored messages
      .click('[data-testid="system-clean-button"]')
      .click('[data-testid="system-clean-history"]')
      .waitOnElementToBecomeVisible('[data-testid="system-clean-info"]')
      .click('[data-testid="system-clean-yes"]')
      .waitOnElementToContainText('[data-testid="system-clean-done"]', 'Done for all')
      .click('[data-testid="system-clean-close"]')
      .elementShouldNotBeVisible('[data-testid="system-clean-modal"]')
      .openAgentPage('hephaestus', 'debug')
      // his messages read again (the section's title counts them), without the ones of before
      .waitOnElementToContainText('#debug-messages', 'Messages in context (')
      .elementShouldNotBeVisible(`[data-testid="debug-message"]:has-text("${ASK.folders}")`);
  });
});
