import { Constants } from '../../utils/constants';
import { AgoraFile, AgoraStart, FluentTesterAgora, agoraTest as test } from '../../helpers/fluent-tester-agora';
import { MEETINGS_SCRIPTS, MINUTES_DECISION, SAY, TODO_ITEMS, TOPIC } from './apps-agora-meetings.scripts';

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
/** A call with one agent is that agent's chat with the call's bar on top (data-status: connecting, on, ended), not a meeting's view. */
const CALL_BAR = '[data-testid="hub-call-bar"]';

test.describe('Agora: Data Greeks (AI Crew), Meetings', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  // calls and meetings run on voice (LiveKit, the voice worker), set up after the Agora opens: the start waits for it
  const theAgora = new AgoraFile(MEETINGS_SCRIPTS, { needs: ['voice'] });
  const agora = (): FluentTesterAgora => theAgora.agora();
  /**
   * New call on the Meetings tab with these agents and a topic, typed from the start. Athena is picked when it opens (New
   * call's default): she is unpicked when she is not one of `agents`, the others are picked in their order.
   */
  const newTyped = (agents: string[], topic: string, facilitator?: string) => {
    let steps = agora().gotoAgora('/agents').openAgentsTab('meetings').click('#meetings-tab-new')
      .elementAttributeShouldHaveValue('#meetings-pick-athena', 'aria-pressed', 'true');
    if (!agents.includes('athena')) steps = steps.click('#meetings-pick-athena').elementAttributeShouldHaveValue('#meetings-pick-athena', 'aria-pressed', 'false');
    for (const a of agents.filter((k) => k !== 'athena')) steps = steps.click(`#meetings-pick-${a}`).elementAttributeShouldHaveValue(`#meetings-pick-${a}`, 'aria-pressed', 'true');
    steps = steps.setValue('#meetings-topic', topic);
    if (facilitator) steps = steps.dropDownSelectOptionHavingValue('#meetings-facilitator', facilitator);
    return steps.setCheckboxState('#meetings-text-start', true).click('#meetings-start');
  };
  /** A typed meeting (two to four agents, a facilitator if given): its view, on once the browser has joined its room. */
  const startTyped = (agents: string[], topic: string, facilitator?: string) => {
    let steps = newTyped(agents, topic, facilitator)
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
    await theAgora.setUp(beforeAfterAll);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await theAgora.tearDown();
  });

  test('A user starts a typed call with Hermes from the Meetings tab, asks him, and ends it', async () => {
    await newTyped(['hermes'], 'Where the invoices are')
      .waitOnElementToContainText(CALL_BAR, 'In a call with Hermes')
      .elementAttributeShouldHaveValue(CALL_BAR, 'data-status', 'on')
      .elementAttributeShouldHaveValue(CALL_BAR, 'data-mode', 'text')
      .askInChatBox(SAY.call)
      .scriptShouldHaveAnswered('hermes-call-invoices')
      .chatBoxAnswerShouldContain('Invoices page of the customer portal')
      .click('[data-testid="hub-call-end"]')
      .elementAttributeShouldHaveValue(CALL_BAR, 'data-status', 'ended')
      .click('[data-testid="hub-call-clear"]')
      .elementShouldNotBeVisible(CALL_BAR)
      // the History, the call on it (the file starts with none)
      .elementAttributeShouldHaveValue('#meetings-tab-history', 'aria-selected', 'true')
      .waitOnElementToContainText('[data-testid="history-row"]', 'Where the invoices are')
      .noOutsideCallsSoFar();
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
      // the search asks the Agora 0.25 s after the last key: its answer, the one meeting that said it
      .waitOnElementToContainText('#meetings-history-total', '1 call(s) and meeting(s)')
      .click('[data-testid="history-row"]')
      .waitOnElementToContainText('#history-info', 'Athena (facilitator)')
      // his answer on the stack among his lines (he said a word on what to add too)
      .waitOnElementToBecomeVisible(`${DETAILS} [data-testid="history-line"][data-who="hermes"]:has-text("invoices controller")`)
      // the minutes Athena wrote, corrected by hand
      .click('#history-tab-minutes')
      .waitOnInputValueToContainText('[data-testid="minutes-text"]', MINUTES_DECISION)
      .click('[data-testid="minutes-edit"]')
      .click(`${DETAILS} [data-testid="minutes"] [data-testid="sure-yes"]`)
      .replaceInEditor('[data-testid="minutes-text"]', MINUTES_DECISION, corrected)
      .click(`${DETAILS} [data-testid="minutes"] [data-testid="sure-yes"]`)
      .waitOnElementToBecomeVisible('[data-testid="minutes-edit"]')
      .waitOnInputValueToContainText('[data-testid="minutes-text"]', 'by Friday')
      .pressKey('Escape')
      .elementShouldNotBeVisible(DETAILS)
      // renamed in its History row (the pencil by its name): Enter, then Yes
      .click('[data-testid="history-row"] [data-testid="history-title-edit"]')
      .setValue('[data-testid="history-title-input"]', NEW_NAME)
      .pressKey('Enter')
      .click(`[data-testid="history-title-editor"] [data-testid="sure-yes"]`)
      .waitOnElementToContainText('[data-testid="history-row"] [data-testid="history-title-text"]', NEW_NAME)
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
