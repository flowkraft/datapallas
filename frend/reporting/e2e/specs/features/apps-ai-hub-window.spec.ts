import * as fs from 'fs';
import { Page } from '@playwright/test';
import { Constants } from '../../utils/constants';
import { AgoraRun, AgoraStart, FluentTesterAgora, agentsHqFile, agoraTest as test } from '../../helpers/fluent-tester-agora';
import {
  ASK, BOARD_CARDS, BOARD_FILE_IN_HQ, COUNTRIES, PLANS_DIR_IN_HQ, TODOS, WINDOW_SCRIPTS, planFile, planPath,
} from './apps-ai-hub-window.scripts';

/**
 * The Agora window (P): Athena's Kanban board as slides, and the Plans tab, where a user finds a plan, reads it as slides
 * or whole, edits it, has it implemented, and hears it read aloud. Athena writes the plans and her board in her office
 * with real shell commands (her answers are scripted); the window shows what the files say, and what the user saves is
 * in the files.
 */
const AGORA_TEST_MS = 15 * 60_000;
const BOX = '[data-testid="hub-chat-box"]';
const PLAN = '[data-testid="plan"]';
const STAMP = '[data-testid="plan-slide-stamp"]';
const COUNT = '[data-testid="plan-slide-count"]';
const toast = (text: string) => `[data-sonner-toast]:has-text("${text}")`;
const dot = (label: string) => `[data-testid="plan-slide-dot"][aria-label="${label}"]`;
const treePlan = (country: string) => `[data-testid="plans-tree-plan"][data-path="${planPath(country)}"]`;
const onHost = (country: string) => agentsHqFile(PLANS_DIR_IN_HQ, planFile(country));

/** Removes what Athena wrote for this file: the plans and her board (none ship with the Agora). */
function removeAthenasPlans(): void {
  fs.rmSync(agentsHqFile(PLANS_DIR_IN_HQ), { recursive: true, force: true });
  fs.rmSync(agentsHqFile(BOARD_FILE_IN_HQ), { force: true });
}

test.describe('Agora: the Agora window, the board and the plans', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  let firstPage: Page;
  let run: AgoraRun | null = null;
  const agora = (): FluentTesterAgora => {
    if (!run) throw new Error('The Agora did not start (see beforeAll).');
    return run.agora;
  };
  /** Athena plans the monthly sales report of each country, in her chat box. */
  const athenaPlans = () =>
    agora()
      .openChatBox('athena')
      .askInChatBox(ASK.plan)
      .scriptShouldHaveAnswered('plan-per-country', 2)
      .chatBoxAnswerShouldContain(`${COUNTRIES.length} plans, one per country`);
  /** Her plans, written once (the first journey asks her; a later one asks only when they are not there). */
  const withHerPlans = () => (fs.existsSync(onHost(COUNTRIES[COUNTRIES.length - 1])) ? agora().gotoAgora('/agents') : athenaPlans());
  /** The Plans tab of the window, on one country's plan, found with the search box. */
  const openPlan = (steps: FluentTesterAgora, country: string) =>
    steps
      .openAgoraWindow('plans')
      .readWindowAgainUntilVisible(`[data-testid="plans-tree-total"]:has-text("${COUNTRIES.length} plans")`)
      .setValue('[data-testid="plans-tree-search"]', country)
      .click(treePlan(country))
      .elementAttributeShouldHaveValue(PLAN, 'data-path', planPath(country));

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    removeAthenasPlans();
    firstPage = await AgoraStart.dataPallasPage(beforeAfterAll);
    run = await AgoraStart.start(firstPage, WINDOW_SCRIPTS);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    try {
      await AgoraStart.stop(firstPage, run);
    } finally {
      removeAthenasPlans();
    }
  });

  test('A user asks Athena to plan, goes through her Kanban board as slides, and opens the plan\'s TODO from a card', async () => {
    await athenaPlans()
      .fileContentShouldContain(agentsHqFile(BOARD_FILE_IN_HQ), BOARD_CARDS.doing)
      .pressOutsideFields('p')
      .elementAttributeShouldHaveValue('[data-testid="hub-window"]', 'data-tab', 'athena')
      // Doing first, then To Do, then Done; the Doing card's plan tag links the France plan's first TODO
      .readWindowAgainUntilVisible('[data-testid="board-slide-plan"]')
      .waitOnElementToContainText('[data-testid="board-slide-title"]', BOARD_CARDS.doing)
      .waitOnElementToContainText('[data-testid="board-slide-count"]', '1 / 3')
      .waitOnElementToContainText('[data-testid="board-slide-plan"]', 'TODO 1')
      .pressOutsideFields('ArrowRight')
      .waitOnElementToContainText('[data-testid="board-slide-title"]', BOARD_CARDS.todo)
      .click('[data-testid="board-slide-next"]')
      .waitOnElementToContainText('[data-testid="board-slide-title"]', BOARD_CARDS.done)
      .elementShouldBeDisabled('[data-testid="board-slide-next"]')
      .pressOutsideFields('Shift+ArrowLeft')
      .waitOnElementToContainText('[data-testid="board-slide-title"]', BOARD_CARDS.doing)
      .click('[data-testid="board-slide-plan"]')
      .elementAttributeShouldHaveValue('[data-testid="hub-window"]', 'data-tab', 'plans')
      .elementAttributeShouldHaveValue(PLAN, 'data-path', planPath('France'))
      .waitOnElementToContainText(STAMP, 'TODO 1 of 3')
      .waitOnElementToContainText('[data-testid="plan-slide"]', TODOS.sql)
      .elementAttributeShouldHaveValue('[data-testid="plan-todo-card"]', 'data-column', 'doing')
      .waitOnElementToContainText('[data-testid="plan-todo-card"]', BOARD_CARDS.doing)
      .noOutsideCallsSoFar();
  });

  test('A user searches the plans, picks one, pages through the tree and folds Athena\'s office', async () => {
    await withHerPlans()
      .openAgoraWindow('plans')
      .readWindowAgainUntilVisible(`[data-testid="plans-tree-total"]:has-text("${COUNTRIES.length} plans")`)
      .setValue('[data-testid="plans-tree-search"]', 'norway')
      .waitOnElementToContainText('[data-testid="plans-tree-total"]', `1 of ${COUNTRIES.length} plans`)
      .click(treePlan('Norway'))
      .elementAttributeShouldHaveValue(PLAN, 'data-path', planPath('Norway'))
      .elementAttributeShouldHaveValue(treePlan('Norway'), 'aria-current', 'true')
      // all the plans again: the tree is on the page of the plan shown (12 lines a page)
      .clearValue('[data-testid="plans-tree-search"]')
      .waitOnElementToContainText('[data-testid="plans-tree-page"]', 'Page 2 of 2')
      .click('[data-testid="plans-tree-prev"]')
      .waitOnElementToContainText('[data-testid="plans-tree-page"]', 'Page 1 of 2')
      .waitOnElementToBecomeVisible(treePlan('Argentina'))
      .waitOnElementToContainText('[data-testid="plans-tree-group"][data-group="office-athena"]', String(COUNTRIES.length))
      .click('[data-testid="plans-tree-group"][data-group="office-athena"]')
      .elementAttributeShouldHaveValue('[data-testid="plans-tree-group"][data-group="office-athena"]', 'aria-expanded', 'false')
      .elementShouldNotBeVisible(treePlan('Argentina'))
      .click('[data-testid="plans-tree-group"][data-group="office-athena"]')
      .waitOnElementToBecomeVisible(treePlan('Argentina'))
      .click('[data-testid="plans-tree-next"]')
      .waitOnElementToContainText('[data-testid="plans-tree-page"]', 'Page 2 of 2')
      .click(treePlan('Poland'))
      .elementAttributeShouldHaveValue(PLAN, 'data-path', planPath('Poland'))
      .waitOnElementToContainText('[data-testid="plan-todos"]', 'Athena · 0/3 TODOs done');
  });

  test('A user reads a plan as slides with the buttons, the arrow keys and the strip, then whole with S', async () => {
    await openPlan(withHerPlans(), 'Austria')
      .waitOnElementToContainText(STAMP, 'Plan')
      .waitOnElementToContainText(COUNT, '1 / 6')
      .click('[data-testid="plan-slide-next"]')
      .waitOnElementToContainText(STAMP, 'Goal')
      .pressOutsideFields('ArrowRight')
      .waitOnElementToContainText(STAMP, 'Context')
      .pressOutsideFields('Shift+ArrowRight')
      .waitOnElementToContainText(STAMP, 'TODO 3 of 3')
      .waitOnElementToContainText(COUNT, '6 / 6')
      .waitOnElementToContainText('[data-testid="plan-slide"]', TODOS.schedule)
      .elementShouldBeDisabled('[data-testid="plan-slide-next"]')
      .pressOutsideFields('ArrowLeft')
      .waitOnElementToContainText(STAMP, 'TODO 2 of 3')
      .click('[data-testid="plan-slide-prev"]')
      .waitOnElementToContainText(STAMP, 'TODO 1 of 3')
      .pressOutsideFields('Shift+ArrowLeft')
      .waitOnElementToContainText(COUNT, '1 / 6')
      .click(dot('Context'))
      .waitOnElementToContainText(COUNT, '3 / 6')
      .waitOnElementToContainText('[data-testid="plan-slide"]', 'Order Details')
      // the whole plan, and back to the slide it was on
      .pressOutsideFields('s')
      .waitOnElementToContainText('[data-testid="plan-whole"]', TODOS.template)
      .waitOnElementToContainText('[data-testid="plan-whole"]', 'Goal')
      .click('[data-testid="plan-view-toggle"]')
      .waitOnElementToContainText(COUNT, '3 / 6');
  });

  test('A user edits a TODO of a plan, saves it with Ctrl+S, and finds the change after a reload and in the file', async () => {
    const was = "the customer's name on top", now = "the customer's name and logo on top";
    await openPlan(withHerPlans(), 'Belgium')
      .click(dot('TODO 2 of 3'))
      .pressOutsideFields('w')
      .waitOnElementToBecomeVisible('[data-testid="plan-text"]')
      .replaceInEditor('[data-testid="plan-text"]', was, now)
      .waitOnElementToContainText('[data-testid="plan-dirty"]', 'Not saved')
      .pressKey('ControlOrMeta+s')
      .waitOnElementToBecomeVisible(toast('Saved'))
      .elementShouldNotBeVisible('[data-testid="plan-dirty"]')
      .pressKey('Escape')
      .elementShouldNotBeVisible('[data-testid="plan-text"]')
      .waitOnElementToContainText('[data-testid="plan-slide"]', 'name and logo on top')
      .fileContentShouldContain(onHost('Belgium'), `- [ ] 2. Make the report template with ${now}.`)
      // the Plans tab opens on the plan the user worked on last
      .gotoAgora('/agents')
      .openAgoraWindow('plans')
      .elementAttributeShouldHaveValue(PLAN, 'data-path', planPath('Belgium'))
      .pressOutsideFields('s')
      .waitOnElementToContainText('[data-testid="plan-whole"]', 'name and logo on top');
  });

  test('Athena ticks a TODO while the user edits the plan: the save does not overwrite her change, and the user redoes theirs', async () => {
    const was = 'one row per customer and month.', now = 'one row per customer and month, in euros.';
    await openPlan(withHerPlans(), 'Denmark')
      .click(dot('TODO 1 of 3'))
      .pressOutsideFields('w')
      .replaceInEditor('[data-testid="plan-text"]', was, now)
      .waitOnElementToBecomeVisible('[data-testid="plan-dirty"]')
      // meanwhile the user asks Athena, in her chat box, to tick that TODO
      .showChatBox()
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'athena')
      .askInChatBox(ASK.tickDenmark)
      .scriptShouldHaveAnswered('tick-denmark', 2)
      .chatBoxAnswerShouldContain('TODO 1 of the Denmark plan is done')
      .fileContentShouldContain(onHost('Denmark'), '- [x] 1. ')
      .click('[data-testid="plan-text"]')
      .pressKey('ControlOrMeta+s')
      .waitOnElementToContainText('[data-testid="plan-error"]', 'The plan changed since it was opened')
      .waitOnElementToBecomeVisible('[data-testid="plan-dirty"]')
      .fileContentShouldNotContain(onHost('Denmark'), 'in euros')
      // another plan: the edit is saved on leaving, and refused again
      .setValue('[data-testid="plans-tree-search"]', 'Austria')
      .click(treePlan('Austria'))
      .waitOnElementToBecomeVisible(toast('The plan was not saved'))
      .setValue('[data-testid="plans-tree-search"]', 'Denmark')
      .click(treePlan('Denmark'))
      .waitOnElementToContainText('[data-testid="plan-todos"]', '1/3 TODOs done')
      .click(dot('TODO 1 of 3'))
      .waitOnElementToContainText(STAMP, 'done ✓')
      // redone over her change
      .pressOutsideFields('w')
      .replaceInEditor('[data-testid="plan-text"]', was, now)
      .pressKey('ControlOrMeta+s')
      .waitOnElementToBecomeVisible(toast('Saved'))
      .pressKey('Escape')
      .waitOnElementToContainText('[data-testid="plan-slide"]', 'in euros')
      .fileContentShouldContain(onHost('Denmark'), `- [x] 1. ${TODOS.sql} in Denmark.\n  Done when: it gives ${now}`);
  });

  test('A user has Athena implement a plan: after Sure, she works in her chat box and the plan shows its TODOs ticked', async () => {
    await openPlan(withHerPlans(), 'Germany')
      .waitOnElementToContainText('[data-testid="plan-todos"]', 'Athena · 0/3 TODOs done')
      .click('[data-testid="plan-implement"]')
      .waitOnElementToContainText('[data-testid="plan-implement-sure"]', 'Sure? Ask Athena to implement the 3 open TODOs of this plan?')
      .click('[data-testid="plan-implement-no"]')
      .elementShouldNotBeVisible('[data-testid="plan-implement-sure"]')
      .click('[data-testid="plan-implement"]')
      .click('[data-testid="plan-implement-yes"]')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'athena')
      .waitOnElementToContainText('[data-testid="hub-chat-line"][data-role="user"]', `Implement the plan ${planPath('Germany')}`)
      .scriptShouldHaveAnswered('implement-germany', 2)
      .chatBoxAnswerShouldContain('All 3 TODOs of the Germany plan are done')
      // the plan as it is now, within a few seconds
      .waitOnElementToContainText('[data-testid="plan-todos"]', '3/3 TODOs done')
      .waitOnElementToBecomeVisible(toast('The plan changed'))
      .elementShouldNotBeVisible('[data-testid="plan-implement"]')
      .click(dot('TODO 3 of 3'))
      .waitOnElementToContainText(STAMP, 'done ✓')
      .fileContentShouldContain(onHost('Germany'), `- [x] 3. ${TODOS.schedule}.`);
  });

  test('A user has a plan\'s slide read aloud in Athena\'s voice, pauses it, goes on and stops it', async () => {
    await openPlan(withHerPlans(), 'Austria')
      .waitOnElementToContainText(STAMP, 'Plan')
      .pressOutsideFields('r')
      .elementAttributeShouldHaveValue('[data-testid="read-aloud"]', 'data-state', 'playing')
      .waitOnElementToContainText('[data-testid="read-aloud-words"]', 'sales report')
      .pressOutsideFields('r')
      .elementAttributeShouldHaveValue('[data-testid="read-aloud"]', 'data-state', 'paused')
      .waitOnElementToContainText('[data-testid="read-aloud-toggle"]', 'Go on')
      .click('[data-testid="read-aloud-toggle"]')
      .elementAttributeShouldHaveValue('[data-testid="read-aloud"]', 'data-state', 'playing')
      .click('[data-testid="read-aloud-stop"]')
      .elementAttributeShouldHaveValue('[data-testid="read-aloud"]', 'data-state', 'off')
      .elementShouldNotBeVisible('[data-testid="read-aloud-error"]')
      .noOutsideCallsSoFar();
  });

  test('A user goes through the window\'s tabs with N, minimizes it, makes it full screen, opens its links and closes it', async () => {
    await agora()
      .gotoAgora('/workspaces')
      .pressOutsideFields('p')
      .elementAttributeShouldHaveValue('[data-testid="hub-window"]', 'data-tab', 'athena')
      .pressOutsideFields('n')
      .elementAttributeShouldHaveValue('[data-testid="hub-window"]', 'data-tab', 'hephaestus')
      .pressOutsideFields('n')
      .elementAttributeShouldHaveValue('[data-testid="hub-window"]', 'data-tab', 'builders')
      .click('[data-testid="hub-builder-apollo"]')
      .elementAttributeShouldHaveValue('[data-testid="hub-builder-apollo"]', 'aria-checked', 'true')
      .pressOutsideFields('n')
      .elementAttributeShouldHaveValue('[data-testid="hub-window"]', 'data-tab', 'plans')
      .pressOutsideFields('n')
      .elementAttributeShouldHaveValue('[data-testid="hub-window"]', 'data-tab', 'athena')
      // minimized to its bar, and back
      .pressKey('Alt+1')
      .elementShouldNotBeVisible('[data-testid="hub-window"]')
      .waitOnElementToContainText('[data-testid="hub-window-bar"]', 'DataPallas & Data Modelling')
      .click('[data-testid="hub-window-bar"]')
      .waitOnElementToBecomeVisible('[data-testid="hub-window"]')
      .pressOutsideFields('m')
      .elementAttributeShouldHaveValue('[data-testid="hub-window"]', 'data-max', 'true')
      .click('[data-testid="hub-window-max"]')
      .elementAttributeShouldHaveValue('[data-testid="hub-window"]', 'data-max', 'false')
      .click('[data-testid="hub-links"]')
      .waitOnElementToContainText('[data-testid="hub-links-window"]', "Athena's office")
      .click('[data-testid="hub-links-close"]')
      .elementShouldNotBeVisible('[data-testid="hub-links-window"]')
      .pressOutsideFields('Escape')
      .elementShouldNotBeVisible('[data-testid="hub-window"]')
      .elementShouldNotBeVisible('[data-testid="hub-window-bar"]')
      .pressOutsideFields('p')
      .elementAttributeShouldHaveValue('[data-testid="hub-window"]', 'data-tab', 'athena')
      .noOutsideCallsSoFar();
  });
});
