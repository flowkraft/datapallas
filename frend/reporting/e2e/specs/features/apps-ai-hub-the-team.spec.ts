import * as fs from 'fs';
import { Page } from '@playwright/test';
import { Constants } from '../../utils/constants';
import { AgoraRun, AgoraStart, FluentTesterAgora, agentsHqFile, agoraTest as test } from '../../helpers/fluent-tester-agora';
import { ASK, CARDS, COUNTRIES, PLANS_DIR_IN_HQ, TEAM_SCRIPTS, boardInHq, planPath } from './apps-ai-hub-the-team.scripts';

/**
 * Data Greeks (AI Crew), The Team tab: a user meets the agents on their cards, chats with them from there, follows their
 * Kanban boards and plans, calls one, and opens an agent's page. Athena and Hephaestus write their plans and boards in
 * their offices with real shell commands (their answers are scripted); the page shows what the files say.
 * Not here: the ⚡ Actions button (several agents, one send) is switched off in the page (SHOW_ACTIONS), so no user
 * reaches it.
 */
const AGORA_TEST_MS = 15 * 60_000;
const BOX = '[data-testid="hub-chat-box"]';
const AGENTS_API = /\/api\/agents-lc(\?|$)/;
const count = (agent: string, column: string) => `#agent-card-${agent}-board [data-testid="board-count"][data-column="${column}"]`;
const kbCard = (title: string) => `[data-testid="kb-card"]:has-text("${title}")`;
const teamPlan = (country: string) => `[data-testid="team-plan"][data-path="${planPath(country)}"]`;

/** Removes what the agents wrote for this file: Athena's plans and both boards (none ship with the Agora). */
function removeTheirFiles(): void {
  fs.rmSync(agentsHqFile(PLANS_DIR_IN_HQ), { recursive: true, force: true });
  for (const a of ['athena', 'hephaestus']) fs.rmSync(agentsHqFile(boardInHq(a)), { force: true });
}

test.describe('Agora: Data Greeks (AI Crew), The Team', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  let firstPage: Page;
  let run: AgoraRun | null = null;
  const agora = (): FluentTesterAgora => {
    if (!run) throw new Error('The Agora did not start (see beforeAll).');
    return run.agora;
  };
  /** The Team tab; Athena plans and Hephaestus takes the France load, each asked in the chat box its card's Chat opens. */
  const theyPlan = () =>
    agora()
      .gotoAgora('/agents')
      .openAgentsTab('team')
      .click('#agent-chat-athena')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'athena')
      .askInChatBox(ASK.athena)
      .scriptShouldHaveAnswered('athena-plans-dashboards', 2)
      .chatBoxAnswerShouldContain(`${COUNTRIES.length} dashboard plans`)
      // minimized: the box covers the cards at the bottom right
      .pressKey('Alt+2')
      .click('#agent-chat-hephaestus')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'hephaestus')
      .askInChatBox(ASK.hephaestus)
      .scriptShouldHaveAnswered('hephaestus-takes-the-load', 2)
      .chatBoxAnswerShouldContain('linked to TODO 1 of the France dashboard plan')
      // the Agora reads the plans' folders at most every 15 s
      .sleep(16_000)
      .gotoAgora('/agents')
      .openAgentsTab('team');
  /** Their plans and boards, written once (the first journey asks them; a later one asks only when they are not there). */
  const withTheirWork = () =>
    fs.existsSync(agentsHqFile(boardInHq('hephaestus'))) ? agora().gotoAgora('/agents').openAgentsTab('team') : theyPlan();

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    removeTheirFiles();
    firstPage = await AgoraStart.dataPallasPage(beforeAfterAll);
    run = await AgoraStart.start(firstPage, TEAM_SCRIPTS);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    try {
      await AgoraStart.stop(firstPage, run);
    } finally {
      removeTheirFiles();
    }
  });

  test('A user meets the team on its cards, chats with Athena and Hephaestus from theirs, and sees their Kanban boards in short', async () => {
    await theyPlan()
      .waitOnElementToContainText('#agent-card-athena-name', 'Athena (Data Lead)')
      .waitOnElementToContainText('#agent-card-hephaestus-name', 'Hephaestus (Backend Apps & Jobs)')
      .waitOnElementToContainText('#agent-card-hermes-name', 'Hermes (UI Apps - Grails)')
      .waitOnElementToContainText('#agent-card-apollo-name', 'Apollo (UI Apps - Next.js)')
      .waitOnElementToContainText('#agent-card-mnemosyne-name', 'Mnemosyne (Learning Tutor)')
      .elementAttributeShouldHaveValue(count('athena', 'todo'), 'data-count', '2')
      .elementAttributeShouldHaveValue(count('athena', 'doing'), 'data-count', '1')
      .elementAttributeShouldHaveValue(count('athena', 'done'), 'data-count', '1')
      .waitOnElementToContainText('#agent-card-athena-board [data-testid="board-doing"]', CARDS.athena.doing)
      .elementAttributeShouldHaveValue(count('hephaestus', 'todo'), 'data-count', '1')
      .elementAttributeShouldHaveValue(count('hephaestus', 'doing'), 'data-count', '0')
      .waitOnElementToContainText('#agent-card-hermes-board [data-testid="board-missing"]', 'No Kanban board yet')
      .waitOnElementToContainText('[data-testid="no-board"][data-agent="mnemosyne"]', 'teaches, she does not build')
      .noOutsideCallsSoFar();
  });

  test('A user picks whose cards to see with the chips: none, Hermes and Apollo, then all again', async () => {
    await withTheirWork()
      .click('#team-chips-none')
      .waitOnElementToContainText('#agent-cards-none', 'No agent selected.')
      .click('#team-chip-hermes')
      .elementAttributeShouldHaveValue('#team-chip-hermes', 'aria-pressed', 'true')
      .waitOnElementToBecomeVisible('#agent-card-hermes')
      .elementShouldNotBeVisible('#agent-card-athena')
      .click('#team-chip-apollo')
      .waitOnElementToBecomeVisible('#agent-card-apollo')
      .elementShouldNotBeVisible('#agent-card-mnemosyne')
      .click('#team-chips-all')
      .waitOnElementToBecomeVisible('#agent-card-athena')
      .waitOnElementToBecomeVisible('#agent-card-mnemosyne')
      .elementAttributeShouldHaveValue('#team-chip-athena', 'aria-pressed', 'true');
  });

  test('A user looks at the boards side by side in the Kanban View, opens a card, and leaves Athena\'s out', async () => {
    await withTheirWork()
      .click('#team-view-kanban')
      .waitOnElementToBecomeVisible('[data-testid="team-kanban"]')
      .waitOnElementToContainText('[data-testid="kb-col-doing"]', CARDS.athena.doing)
      .waitOnElementToContainText('[data-testid="kb-col-todo"]', CARDS.hephaestus.todo)
      .elementAttributeShouldHaveValue(`${kbCard(CARDS.hephaestus.todo)} [data-testid="kb-agent"]`, 'data-agent', 'hephaestus')
      // its plan tag links TODO 1 of the France plan
      .elementAttributeShouldHaveValue(`${kbCard(CARDS.hephaestus.todo)} [data-testid="kb-plan"]`, 'data-path', planPath('France'))
      .click(`${kbCard(CARDS.hephaestus.todo)} [data-testid="kb-card-toggle"]`)
      .elementAttributeShouldHaveValue(`${kbCard(CARDS.hephaestus.todo)} [data-testid="kb-card-toggle"]`, 'aria-expanded', 'true')
      .waitOnElementToContainText(`${kbCard(CARDS.hephaestus.todo)} [data-testid="kb-detail"]`, 'the Orders table of Northwind')
      .click('#team-chip-athena')
      .elementShouldNotContainText('[data-testid="kb-col-doing"]', CARDS.athena.doing)
      .waitOnElementToContainText('[data-testid="kb-col-todo"]', CARDS.hephaestus.todo)
      .click('#team-chip-athena')
      .waitOnElementToContainText('[data-testid="kb-col-doing"]', CARDS.athena.doing);
  });

  test('A user pages through the plans in the Plans view, searches one, and opens it on the Agora window', async () => {
    await withTheirWork()
      .click('#team-view-plans')
      .waitOnElementToContainText('[data-testid="team-plans-total"]', `${COUNTRIES.length} plans`)
      .waitOnElementToContainText('[data-testid="team-plans-page"]', 'Page 1 of 2')
      .click('[data-testid="team-plans-next"]')
      .waitOnElementToContainText('[data-testid="team-plans-page"]', 'Page 2 of 2')
      .waitOnElementToBecomeVisible(teamPlan('Spain'))
      .setValue('#team-plans-search', 'france')
      .waitOnElementToContainText('[data-testid="team-plans-total"]', '1 plan')
      .elementAttributeShouldHaveValue(`${teamPlan('France')} [data-testid="team-plan-writer"]`, 'data-agent', 'athena')
      .waitOnElementToContainText(`${teamPlan('France')} [data-testid="team-plan-done"]`, '0/3')
      .click(`${teamPlan('France')} [data-testid="team-plan-open"]`)
      .elementAttributeShouldHaveValue('[data-testid="hub-window"]', 'data-tab', 'plans')
      .elementAttributeShouldHaveValue('[data-testid="plan"]', 'data-path', planPath('France'))
      .pressOutsideFields('Escape')
      .elementShouldNotBeVisible('[data-testid="hub-window"]')
      // her office's plans are hers: without her, none is left
      .clearValue('#team-plans-search')
      .click('#team-chip-athena')
      .waitOnElementToBecomeVisible('[data-testid="team-plans-none"]')
      .click('#team-chip-athena')
      .waitOnElementToContainText('[data-testid="team-plans-total"]', `${COUNTRIES.length} plans`);
  });

  test('A user talks to Hermes from his card: the Meetings tab opens on the call, typed, and ending it closes it', async () => {
    await agora()
      .gotoAgora('/agents')
      .openAgentsTab('team')
      .click('#agent-talk-hermes')
      .elementAttributeShouldHaveValue('#agents-tab-meetings', 'aria-selected', 'true')
      .waitOnElementToBecomeVisible('#meeting-live')
      .waitOnElementToBecomeVisible('#meeting-tile-hermes')
      .elementAttributeShouldHaveValue('#meeting-state', 'data-state', 'on')
      .click('#meeting-live-mode-text')
      .waitOnElementToContainText('#meeting-mode', 'text mode')
      .setValue('#meeting-input', ASK.hermesCall)
      .click('#meeting-send')
      .scriptShouldHaveAnswered('hermes-in-a-call')
      .waitOnElementToContainText('[data-testid="meeting-line"][data-who="hermes"]', 'invoices.gsp')
      .click('#meeting-end')
      .elementAttributeShouldHaveValue('#meeting-state', 'data-state', 'over')
      .click('#meeting-close')
      .elementShouldNotBeVisible('#meeting-live')
      .noOutsideCallsSoFar();
  });

  test('A user opens Apollo\'s page from the … of his card, in a new tab', async () => {
    await agora()
      .gotoAgora('/agents')
      .openAgentsTab('team')
      .click('#agent-more-apollo')
      .clickOpensNewTab('#agent-page-link-apollo', '/agents/apollo', '#agent-page-heading', 'Apollo');
  });

  test('With no AI account for the agents, the page says so and Configure AI Provider(s) opens AI Providers', async () => {
    // a running Agora always has the account of its agents' model (that one cannot be removed): its answer says it has none
    await agora()
      .changeAgoraApi(AGENTS_API, (j) => ({ ...j, hasMainModel: false }))
      .gotoAgora('/agents')
      .waitOnElementToContainText('#agents-no-ai-account', 'The agents need an AI account to answer')
      .click('#agents-configure-ai')
      .waitOnElementToBecomeVisible('[data-testid="team-settings-panel-providers"]')
      .elementAttributeShouldHaveValue('#ai-account-status-other', 'data-connected', 'true')
      .closeTeamSettings()
      .unchangeAgoraApi(AGENTS_API)
      .gotoAgora('/agents')
      .waitOnElementToBecomeVisible('#agent-card-athena')
      .elementShouldNotBeVisible('#agents-no-ai-account');
  });
});
