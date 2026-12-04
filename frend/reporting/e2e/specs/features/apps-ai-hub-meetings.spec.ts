import { Page } from '@playwright/test';
import { Constants } from '../../utils/constants';
import { AgoraRun, AgoraStart, FluentTesterAgora, agoraTest as test } from '../../helpers/fluent-tester-agora';
import { MEETINGS_SCRIPTS, MINUTES_DECISION, SAY, TODO_ITEMS, TOPIC } from './apps-ai-hub-meetings.scripts';

/**
 * Data Greeks (AI Crew), Meetings: typed calls and meetings with the agents, their to-do list, the minutes, the History,
 * and a room's own model. Typed only (no speech): the call still runs in a LiveKit room, which the test browser reaches
 * as a desktop user's does (dp-ci is on the host's network, LiveKit publishes its ports there, its node address is
 * 127.0.0.1). The agents' answers are scripted; who is asked, in what order, and what the History keeps are the Agora's.
 */
const AGORA_TEST_MS = 15 * 60_000;
const DETAILS = '[data-testid="history-details"]';
/** A line of the transcript said by `who`, with this text (several lines are on screen at once). */
const line = (who: string, text: string) => `[data-testid="meeting-line"][data-who="${who}"]:has-text("${text}")`;
const NEW_NAME = 'Invoices page: the stack';

test.describe('Agora: Data Greeks (AI Crew), Meetings', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  let firstPage: Page;
  let run: AgoraRun | null = null;
  const agora = (): FluentTesterAgora => {
    if (!run) throw new Error('The Agora did not start (see beforeAll).');
    return run.agora;
  };
  /** New call on the Meetings tab: these agents, a topic, a facilitator if given, typed from the start; it is on. */
  const startTyped = (agents: string[], topic: string, facilitator?: string) => {
    let steps = agora().gotoAgora('/agents').openAgentsTab('meetings').click('#meetings-tab-new');
    for (const a of agents) steps = steps.click(`#meetings-pick-${a}`).elementAttributeShouldHaveValue(`#meetings-pick-${a}`, 'aria-pressed', 'true');
    steps = steps.setValue('#meetings-topic', topic);
    if (facilitator) steps = steps.dropDownSelectOptionHavingValue('#meetings-facilitator', facilitator);
    steps = steps
      .setCheckboxState('#meetings-text-start', true)
      .click('#meetings-start')
      .waitOnElementToBecomeVisible('#meeting-live')
      .elementAttributeShouldHaveValue('#meeting-state', 'data-state', 'on')
      .waitOnElementToContainText('#meeting-mode', 'text mode')
      .waitOnElementToContainText('#meeting-title', topic);
    for (const a of agents) steps = steps.waitOnElementToBecomeVisible(`#meeting-tile-${a}`);
    return steps;
  };
  const say = (steps: FluentTesterAgora, text: string) => steps.setValue('#meeting-input', text).click('#meeting-send');
  const endAndClose = (steps: FluentTesterAgora) =>
    steps.click('#meeting-end').elementAttributeShouldHaveValue('#meeting-state', 'data-state', 'over').click('#meeting-close').elementShouldNotBeVisible('#meeting-live');

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    firstPage = await AgoraStart.dataPallasPage(beforeAfterAll);
    run = await AgoraStart.start(firstPage, MEETINGS_SCRIPTS);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await AgoraStart.stop(firstPage, run);
  });

  test('A user starts a typed call with Hermes from the Meetings tab, asks him, and ends it', async () => {
    const steps = say(startTyped(['hermes'], 'Where the invoices are'), SAY.call)
      .scriptShouldHaveAnswered('hermes-call-invoices')
      .waitOnElementToBecomeVisible(line('hermes', 'Invoices page of the customer portal'));
    await endAndClose(steps).waitOnElementToBecomeVisible('#meetings-new-call').noOutsideCallsSoFar();
  });

  test('A user holds a typed meeting chaired by Athena: she hands the question to Hermes, everyone adds a word, she makes the to-do list and writes the minutes', async () => {
    let steps = say(startTyped(['athena', 'hermes', 'apollo'], TOPIC, 'athena'), SAY.stack)
      .scriptShouldHaveAnswered('athena-chairs-stack')
      .waitOnElementToBecomeVisible(line('athena', 'Hermes, what do you think'))
      .scriptShouldHaveAnswered('hermes-follows-stack')
      .waitOnElementToBecomeVisible(line('hermes', 'invoices controller'));
    steps = say(steps, SAY.anythingToAdd)
      .scriptShouldHaveAnswered('athena-adds')
      .scriptShouldHaveAnswered('hermes-adds')
      .scriptShouldHaveAnswered('apollo-adds')
      .waitOnElementToBecomeVisible(line('apollo', 'Only a link from the Next.js portal'));
    // the to-do list, kept by the facilitator; its items wait for the user's go
    steps = say(steps, SAY.todos)
      .scriptShouldHaveAnswered('athena-todos')
      .waitOnElementToContainText('[data-testid="meeting-todo"]', '0/2')
      .click('[data-testid="meeting-todo"]')
      .elementAttributeShouldHaveValue('[data-testid="todo-list-summary"]', 'data-total', '2')
      .waitOnElementToContainText('[data-testid="todo-list"]', TODO_ITEMS[0])
      .click('[data-testid="todo-list-close"]')
      .elementShouldNotBeVisible('[data-testid="todo-list"]');
    await endAndClose(steps)
      .scriptShouldHaveAnswered('athena-minutes-invoices')
      .noOutsideCallsSoFar();
  });

  test('A user corrects a line Athena has not read yet and takes back another, while she answers the first', async () => {
    let steps = say(startTyped(['athena', 'hephaestus'], 'The monthly invoice run'), SAY.slowFirst);
    steps = say(say(steps, SAY.toCorrect), SAY.toRemove)
      .waitOnElementToBecomeVisible(`[data-testid="meeting-queued"]:has-text("${SAY.toCorrect}")`)
      // correct the one, remove the other, before she reads them
      .click(`[data-testid="meeting-queued"]:has-text("${SAY.toCorrect}") [data-testid="meeting-queued-edit"]`)
      .setValue('[data-testid="meeting-queued-edit-text"]', SAY.corrected)
      .click('[data-testid="meeting-queued-edit-save"]')
      .click(`[data-testid="meeting-queued"]:has-text("${SAY.toRemove}") [data-testid="meeting-queued-drop"]`)
      .elementShouldNotBeVisible(`[data-testid="meeting-queued"]:has-text("${SAY.toRemove}")`)
      .scriptShouldHaveAnswered('athena-slow-first')
      .scriptShouldHaveAnswered('athena-to-accountants')
      .waitOnElementToBecomeVisible(line('athena', "goes to the customer's accountant"))
      .scriptShouldNotHaveAnswered('athena-archive');
    await endAndClose(steps);
  });

  test('A user gives Hermes another model for one meeting, and his answers come from it while Athena keeps hers', async () => {
    const other = 'scripted-model-05';
    const steps = startTyped(['athena', 'hermes'], 'Which model')
      .waitOnElementToContainText('[data-testid="meeting-athena-model"]', AgoraStart.MODEL)
      .click('[data-testid="meeting-hermes-model"]')
      .pickModelInWindow(other)
      .waitOnElementToContainText('[data-testid="meeting-hermes-model"]', other)
      .waitOnElementToContainText('[data-testid="meeting-athena-model"]', AgoraStart.MODEL);
    await endAndClose(say(steps, SAY.whichModel)
      .scriptShouldHaveAnsweredOnModel('hermes-which-model', other)
      .waitOnElementToBecomeVisible(line('hermes', 'The model chosen for this meeting')));
  });

  test('A user finds the meeting in History, renames it, reads and corrects its minutes, opens its to-do list, and continues it', async () => {
    const corrected = MINUTES_DECISION.replace('portal.', 'portal, by Friday.');
    await agora()
      .gotoAgora('/agents')
      .openAgentsTab('meetings')
      .click('#meetings-tab-history')
      .setValue('#meetings-history-search', 'Grails or Next.js')
      .click('[data-testid="history-row"]')
      .waitOnElementToContainText('#history-info', 'Athena (facilitator)')
      .waitOnElementToContainText(`${DETAILS} [data-testid="history-line"][data-who="hermes"]`, 'invoices controller')
      // the minutes Athena wrote, corrected by hand
      .click('#history-tab-minutes')
      .waitOnInputValueToContainText('[data-testid="minutes-text"]', MINUTES_DECISION)
      .click('[data-testid="minutes-edit"]')
      .click(`${DETAILS} [data-testid="minutes"] [data-testid="sure-yes"]`)
      .replaceInEditor('[data-testid="minutes-text"]', MINUTES_DECISION, corrected)
      .click(`${DETAILS} [data-testid="minutes"] [data-testid="sure-yes"]`)
      .waitOnElementToBecomeVisible('[data-testid="minutes-edit"]')
      .waitOnInputValueToContainText('[data-testid="minutes-text"]', 'by Friday')
      // renamed: Enter, then Yes
      .click('[data-testid="history-title-edit"]')
      .setValue('[data-testid="history-title-input"]', NEW_NAME)
      .pressKey('Enter')
      .click(`[data-testid="history-title-editor"] [data-testid="sure-yes"]`)
      .waitOnElementToContainText('[data-testid="history-title-text"]', NEW_NAME)
      .pressKey('Escape')
      .elementShouldNotBeVisible(DETAILS)
      .waitOnElementToContainText('[data-testid="history-row"]', NEW_NAME)
      // its to-do list, from its row
      .waitOnElementToContainText('[data-testid="history-todo"]', '0/2')
      .click('[data-testid="history-todo"]')
      .waitOnElementToContainText('[data-testid="todo-list"]', TODO_ITEMS[1])
      .click('[data-testid="todo-list-close"]')
      // the same meeting again
      .click('[data-testid="history-row"]')
      .click('#history-continue')
      .click(`${DETAILS} [data-testid="sure-yes"]`)
      .waitOnElementToBecomeVisible('#meeting-live')
      .elementAttributeShouldHaveValue('#meeting-state', 'data-state', 'on')
      .waitOnElementToBecomeVisible('#meeting-tile-hermes')
      .click('#meeting-end')
      .elementAttributeShouldHaveValue('#meeting-state', 'data-state', 'over')
      .click('#meeting-close');
  });
});
