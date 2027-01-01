// ═══════════════════════════════════════════════════════════════════════════════
// canvas-human-interactions-feel-just-right-nomore-noless.spec.ts
// A person who builds a dashboard sees the right thing at the right time, and cannot get stuck.
//
// Why it stands beside `canvas-mechanics.spec.ts`: that one proves that each capability of the Canvas WORKS, one capability a test.
// A Canvas can pass it with a panel nobody would want: a setting that means nothing yet, one that is missing, a list with one choice,
// a widget that needs repair before it can be published. This spec looks at exactly that. It has no list of its own of what is right:
// it reads the contracts of the panel (`lib/explore-data/widget-contracts/` of the Agora), one for each state of a widget or a filter, the same
// ones that `/explore-data/feels-just-right` shows next to the real widgets. A red step carries the name of its state: look there.
//
//   States       a person goes to the state by clicks. The settings in sight are the contract's, in its order; "More options" holds its
//                own; no trap is open; the widget says what it should and is saved as the state says. The Data tab is looked at in
//                the same way, once for each kind of widget. Each setting is used in the one state where it means most, also those
//                under "More options" and the steps of the Data tab: the widget looks different, nothing breaks, Undo brings it back.
//   Journeys     a person with a purpose, from an empty canvas to a published dashboard that somebody reads.
//   Code         a mistake in the code of a widget: it is told, the widget stays, Publish refuses it, and it is corrected.
//   Two sides    Visual and Finetune are two sides of one question: nothing that was written on one of them is lost.
//
// The Dashboard Filter is looked at in the same four ways. In its states the dialog has the settings of the contract, the bar draws the
// control, and what is picked is what is sent; each setting is used once for each thing a filter can ask for. In the journeys somebody
// reads the published page, picks in every kind of filter, clears them, and the widgets follow. Its two sides are the dialog and the code.
//
// The browser's own errors fail a test too, while building as well as on the published page.
//
// How to run (needs the web components staged first: npm run custom:compile-and-stage-web-components):
//   E2E_SPEC='canvas-human-interactions-feel-just-right-nomore-noless' bash asbl/ci/dp-ci.sh e2e
//   E2E_SPEC='canvas-human-interactions-feel-just-right-nomore-noless' E2E_GREP='just right\) States: Gauge' bash asbl/ci/dp-ci.sh e2e
// ═══════════════════════════════════════════════════════════════════════════════

import { type Browser, expect, type Page } from '@playwright/test';
import {
  SAMPLE_STATES,
  WIDGET_STATES,
  type WidgetState,
} from '../../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/lib/explore-data/widget-contracts';
import { WIDGET_NAMES } from '../../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage/components/explore-data/widget-names';
import { Constants } from '../../utils/constants';
import { Helpers } from '../../utils/helpers';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { FluentTester } from '../../helpers/fluent-tester';
import { SelfServicePortalsTestHelper } from '../../helpers/areas/self-service-portals-test-helper';
import { reseedDashDemoData, type AdminFetch } from '../../helpers/dashboard-demos-test-helper';
import {
  AGORA_APP_ID, AGORA_BASE_URL, deleteReportAsAdmin, readShowSamples, SERVER_URL, setShowSamples, withFreshCanvas,
} from '../../helpers/dashboard-demos/canvas-mechanics-helper';
import { type ErrorWatch, forgive, openPublished, watchForErrors } from '../../helpers/dashboard-demos/published-dashboard-checks';
import { publishDashboard } from '../../helpers/explore-data-test-helper';
import { goToFilters, leaveFilters, lookAtFilters, refusedForFilters } from '../../helpers/just-right-filters-helper';
import { goTo, leave, lookAt, refusedIn } from '../../helpers/just-right-helper';
import { FILTER_CODE_JOURNEY, FILTER_JOURNEYS, NEEDED_FILTER_JOURNEY, twoSidesOfFilters } from '../../helpers/just-right-filter-stories';
import {
  CODE_JOURNEYS, JOURNEYS, ROUND_TRIPS, roundTrip, roundTripOfASlicer, roundTripWithAScript, wordsOnThePage, type Step, type Story,
} from '../../helpers/just-right-stories';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const test = electronBeforeAfterAllTest as any;

const adminFetch: AdminFetch = (url, init = {}) =>
  fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), ...Helpers.apiKeyHeader() } });

/** The states of the Dashboard Filter, of each kind of widget, and those that are the same for all of them. */
const STATES_OF = new Map<string, WidgetState[]>();
for (const state of WIDGET_STATES) {
  const of = state.filters ? 'Dashboard Filter' : state.isShared ? 'Every widget' : WIDGET_NAMES[state.widget];
  STATES_OF.set(of, [...(STATES_OF.get(of) ?? []), state]);
}

/** What a state is about: the settings of a widget, or the filters in the bar over all of them. */
const OF_A_WIDGET = { goTo, lookAt, leave, refusedIn };
const OF_THE_FILTERS = { goTo: goToFilters, lookAt: lookAtFilters, leave: leaveFilters, refusedIn: refusedForFilters };

test.describe('The Canvas feels just right: no more, no less', () => {
  let externalBrowser: Browser | null = null;
  let electronPage: Page | null = null;
  let page: Page;
  let errors: ErrorWatch;
  let showedSamplesBefore = false;

  test.beforeAll(async ({ beforeAfterAll }: { beforeAfterAll: unknown }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const app = beforeAfterAll as any;
    electronPage = process.env.TEST_ENV === 'electron' ? await app.firstWindow() : app.context.pages()[0];
    await Helpers.signInIfLoginFormIsShown(electronPage!);
    await reseedDashDemoData(adminFetch, SERVER_URL);

    await SelfServicePortalsTestHelper.startApp(new FluentTester(electronPage!).gotoApps(), AGORA_APP_ID);
    const result = await SelfServicePortalsTestHelper.createExternalBrowser();
    externalBrowser = result.browser;
    await Helpers.signInBrowserContext(result.context);
    await SelfServicePortalsTestHelper.waitForServerReady(result.page, AGORA_BASE_URL);
    page = result.page;

    // The sample connection the states live on is hidden until this preference is on.
    showedSamplesBefore = await readShowSamples(page);
    await setShowSamples(page, true);
    errors = watchForErrors(page);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    if (page && !showedSamplesBefore) await setShowSamples(page, false);
    if (externalBrowser) await externalBrowser.close();
    if (electronPage) await SelfServicePortalsTestHelper.stopApp(new FluentTester(electronPage).gotoApps(), AGORA_APP_ID);
  });

  test.beforeEach(() => {
    errors.messages.length = 0;
  });

  // ── States ────────────────────────────────────────────────────────────────

  for (const [of, states] of Array.from(STATES_OF)) {
    test(`(just right) States: ${of}`, async () => {
      test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
      const todo = [...states];
      while (todo.length > 0) {
        await withFreshCanvas(page, `E2E just right ${of}`, async () => {
          // One that stops half-way leaves the canvas as it is: the others start on a new one.
          while (todo.length > 0) if (!(await isLookedAt(todo.shift()!))) return;
        });
      }
    });
  }

  /** Goes to a state, looks at it, and uses the settings that are used there. What is wrong is reported, and the next state goes on. */
  async function isLookedAt(state: WidgetState): Promise<boolean> {
    return test.step(state.name, async () => {
      errors.messages.length = 0;
      const wrong: string[] = [];
      let isDone = false;
      const way = state.filters ? OF_THE_FILTERS : OF_A_WIDGET;
      try {
        const widgetId = await way.goTo(page, state);
        wrong.push(...(await way.lookAt(page, state, widgetId)));
        await way.leave(page, widgetId);
        isDone = true;
      } catch (e) {
        wrong.push(`it stopped: ${(e as Error).message}`);
        await page.unrouteAll();
      }
      forgive(errors, ...way.refusedIn(state));
      if (state.noInternet) forgive(errors, 'tile.openstreetmap.org');
      wrong.push(...errors.messages.map((message) => `the browser says: ${message}`));
      expect.soft(wrong, `${state.name}, /explore-data/feels-just-right#${state.id}`).toEqual([]);
      return isDone;
    });
  }

  // ── Journeys, and the code of a widget ────────────────────────────────────

  for (const story of [...JOURNEYS, ...FILTER_JOURNEYS]) test(`(just right) ${story.title}`, () => fromAnEmptyCanvasToAReader(story));

  // A mistake is refused by the server, on purpose.
  for (const story of [...CODE_JOURNEYS, FILTER_CODE_JOURNEY]) test(`(just right) ${story.title}`, () => fromAnEmptyCanvasToAReader(story, '/api/dp/dsl/'));

  // Until the filter is filled in the server has no answer, on purpose: the page opens without one.
  test(`(just right) ${NEEDED_FILTER_JOURNEY.title}`, () => fromAnEmptyCanvasToAReader(NEEDED_FILTER_JOURNEY, '/data?', 'is required and has no value'));

  async function fromAnEmptyCanvasToAReader(story: Story, ...refused: string[]): Promise<void> {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    const step: Step = (what, does) => test.step(what, does);
    await withFreshCanvas(page, `E2E just right ${story.title.split(':')[0]}`, async () => {
      await story.build(page, step);
      const { reportId } = await step('publishes it', () => publishDashboard(page));
      try {
        forgive(errors, ...refused);
        errors.assertNone('the Canvas');
        await step('and somebody reads it', async () => {
          await openPublished(page, reportId);
          for (const words of story.reads)
            await expect.poll(() => wordsOnThePage(page), { message: `the page says "${words}"`, timeout: 30_000 }).toContain(words);
        });
        await story.reader?.(page, step);
        forgive(errors, ...refused);
        errors.assertNone('the published page');
      } finally {
        await deleteReportAsAdmin(reportId);
      }
    });
  }

  // ── Two sides: Visual and Finetune, the dialog and the code of the filters ──

  for (const type of Object.keys(ROUND_TRIPS))
    test(`(just right) Visual and Finetune, two sides of one question: ${WIDGET_NAMES[type as keyof typeof WIDGET_NAMES]}`, () =>
      onItsOwnCanvas(`two sides ${type}`, (step) => roundTrip(page, type, step)));

  test('(just right) Visual and Finetune, two sides of one question: Slicer', () =>
    onItsOwnCanvas('two sides slicer', (step) => roundTripOfASlicer(page, step)));

  test('(just right) Visual and Finetune, two sides of one question: a script', () =>
    onItsOwnCanvas('two sides script', (step) => roundTripWithAScript(page, step)));

  test('(just right) The dialog and the code, two sides of one list of filters', () =>
    onItsOwnCanvas('two sides filters', (step) => twoSidesOfFilters(page, step), '/api/dp/dsl/'));

  async function onItsOwnCanvas(name: string, does: (step: Step) => Promise<void>, refused = '/api/dp/queries/run-'): Promise<void> {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await withFreshCanvas(page, `E2E just right ${name}`, () => does((what, act) => test.step(what, act)));
    forgive(errors, refused); // SQL, scripts and code that do not work are refused, on purpose
    errors.assertNone('the Canvas');
  }

  // ── The page of all states ────────────────────────────────────────────────

  test('(just right) The page of all states shows each of them, and says which are right', async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await page.goto(`${AGORA_BASE_URL}/explore-data/feels-just-right`);
    // The Agora we ship is built without it: there the address is that of a canvas nobody has.
    await page.locator('#statesPage, #canvasUnread, #canvasBuilderRoot, #btnNewCanvas').first().waitFor({ state: 'visible', timeout: 60_000 });
    test.skip(!(await page.locator('#statesPage').isVisible()), 'only an Agora in development has this page');

    const rows = page.locator('#statesPage [data-state]');
    expect(await rows.evaluateAll((all) => all.map((row) => row.getAttribute('data-state')))).toEqual(
      [...WIDGET_STATES.filter((state) => state.filters), ...SAMPLE_STATES, ...WIDGET_STATES.filter((state) => !state.filters)].map((state) => state.id),
    );
    await expect(rows.first().locator('[data-verdict="right"]')).toBeVisible({ timeout: 60_000 });
    errors.assertNone('the page of all states');
  });
});
