import { test, expect, Page } from '@playwright/test';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';

/**
 * The Agora's first start says it takes a few minutes, below its Starting button, and only when the start first downloads
 * or builds its images (the server's image check: ServicesManager.missesImages, its units in ComposeImagesTest and
 * StartProgressTest). The Docker side is answered here, the page and its code are the real ones: the server's answer to
 * the Start click and its progress for that start, as the server gives them while it downloads or builds images
 * (downloadsOrBuildsImages) or not. Nothing is built or started, so each test takes seconds and leaves nothing behind.
 */

const AGORA_CARD = 'flowkraft-data-canvas'; // the Agora's card on the Apps tab (compose service datapallas-agora-fe)
const NOTICE =
  'First start of DataPallas Agora: setting everything up takes a few minutes, only this once. Later starts are much faster.';

/** Answers the Agora's Start as the server does (pending, with a progress id), and its progress with `progress`. */
async function answerTheAgoraStart(page: Page, progress: { text: string; downloadsOrBuildsImages: boolean }): Promise<string[]> {
  const startsAsked: string[] = [];
  await page.route('**/system/services/execute', async (route) => {
    const command: string = route.request().postDataJSON()?.command || '';
    if (!command.startsWith('system service app start datapallas-agora-fe')) return route.continue();
    startsAsked.push(command);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ output: `Executing: ${command}`, status: 'pending', progressId: 'agora-first-start' }),
    });
  });
  await page.route('**/system/services/progress**', async (route) => {
    const ids = new URL(route.request().url()).searchParams.get('ids') || '';
    if (!ids.split(',').includes('agora-first-start')) return route.continue();
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ 'agora-first-start': { ...progress, ageMs: 2000, done: false, failed: false } }),
    });
  });
  return startsAsked;
}

/**
 * Runs `check` while the server's answers to the Agora's Start are those of answerTheAgoraStart, then removes them and
 * loads the page again, also when `check` fails: the next test (on the same page) meets the card as the server sees it,
 * stopped, and not still Starting.
 */
async function whileTheAgoraStartIsAnswered(
  page: Page,
  progress: { text: string; downloadsOrBuildsImages: boolean },
  check: (startsAsked: string[]) => Promise<void>,
): Promise<void> {
  const startsAsked = await answerTheAgoraStart(page, progress);
  try {
    await check(startsAsked);
  } finally {
    await page.unroute('**/system/services/execute');
    await page.unroute('**/system/services/progress**');
    await page.reload();
  }
}

/** Opens the Apps tab and starts the Agora there (clickTheAgoraStart). */
async function startTheAgora(page: Page, line: string): Promise<void> {
  await new FluentTester(page).gotoApps();
  await clickTheAgoraStart(page, line);
}

/** Clicks the Agora card's Start, answers its question Yes, and waits for its Starting button and the line beside it. */
async function clickTheAgoraStart(page: Page, line: string): Promise<void> {
  const button = page.locator(`#btnStartStop_${AGORA_CARD}`);
  await button.scrollIntoViewIfNeeded();
  await expect(button).toHaveText(/^\s*Start\s*$/, { timeout: Constants.DELAY_TEN_SECONDS });
  // Start asks first ('Start ...? Be patient ...'): Yes
  await new FluentTester(page).click(`#btnStartStop_${AGORA_CARD}`).clickYesDoThis();
  await expect(button).toHaveText(/Starting/, { timeout: Constants.DELAY_TEN_SECONDS });
  await expect(page.locator(`#startProgress_${AGORA_CARD}`)).toContainText(line, { timeout: Constants.DELAY_TEN_SECONDS });
}

test.describe('Agora first start notice', () => {
  electronBeforeAfterAllTest(
    'a start that builds the Agora says below its Starting button that the first start takes a few minutes',
    async ({ beforeAfterEach: page }) => {
      await whileTheAgoraStartIsAnswered(page, {
        text: 'Building datapallas-agora-fe: step 5 of 5, installing npm packages',
        downloadsOrBuildsImages: true,
      }, async (startsAsked) => {
        await startTheAgora(page, 'Building datapallas-agora-fe: step 5 of 5, installing npm packages');

        const notice = page.locator(`#firstStartNotice_${AGORA_CARD}`);
        await expect(notice).toBeVisible({ timeout: Constants.DELAY_TEN_SECONDS });
        await expect(notice).toHaveText(new RegExp(`^\\s*⏳\\s*${NOTICE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`));
        // Below the Starting button, not beside it
        const buttonBox = await page.locator(`#btnStartStop_${AGORA_CARD}`).boundingBox();
        const noticeBox = await notice.boundingBox();
        expect(noticeBox!.y).toBeGreaterThanOrEqual(buttonBox!.y + buttonBox!.height);
        expect(startsAsked).toHaveLength(1);
      });
    },
  );

  electronBeforeAfterAllTest(
    'a start with all the Agora images already there says nothing about a first start',
    async ({ beforeAfterEach: page }) => {
      await whileTheAgoraStartIsAnswered(page, { text: 'Containers are up, waiting for the app to answer', downloadsOrBuildsImages: false }, async () => {
        await startTheAgora(page, 'Containers are up, waiting for the app to answer');

        // The page has asked for the start's progress again by now (every few seconds): still no notice
        await page.waitForTimeout(5 * Constants.DELAY_ONE_SECOND);
        await expect(page.locator(`#startProgress_${AGORA_CARD}`)).toContainText('Containers are up');
        await expect(page.locator(`#firstStartNotice_${AGORA_CARD}`)).toHaveCount(0);
      });
    },
  );
});

/**
 * The Agora's images are prebuilt (flowkraft/datapallas-agora:<version>-<short>, the compose file names them): a first
 * start asks for no build, so Docker downloads them; --build asks the server to build them from the agora sources
 * (ServicesManager: up --build; --no-cache and --full build every built service, --full after removing these images,
 * their units in ComposeImagesTest). The server and Docker are answered here, as above: nothing is downloaded or built.
 */
test.describe('Agora prebuilt images', () => {
  electronBeforeAfterAllTest(
    'a first start asks for the Agora without a build, its prebuilt images are downloaded',
    async ({ beforeAfterEach: page }) => {
      await whileTheAgoraStartIsAnswered(page, { text: 'datapallas-agora-fe Pulling', downloadsOrBuildsImages: true }, async (startsAsked) => {
        await startTheAgora(page, 'datapallas-agora-fe Pulling');

        await expect(page.locator(`#firstStartNotice_${AGORA_CARD}`)).toBeVisible({ timeout: Constants.DELAY_TEN_SECONDS });
        expect(startsAsked).toEqual(['system service app start datapallas-agora-fe 8440']);
      });
    },
  );

  electronBeforeAfterAllTest(
    'a start with --build asks the server to build the Agora from its sources',
    async ({ beforeAfterEach: page }) => {
      const progress = { text: 'Building datapallas-agora-fe: step 2 of 5, copying the sources', downloadsOrBuildsImages: true };
      await whileTheAgoraStartIsAnswered(page, progress, async (startsAsked) => {
        await new FluentTester(page).gotoApps();
        const buildOption = page.locator(`#appPanel_${AGORA_CARD} label:has(code:text-is("--build")) input[type="checkbox"]`);
        await buildOption.check();
        await clickTheAgoraStart(page, progress.text);

        expect(startsAsked).toEqual(['system service app start datapallas-agora-fe 8440 --build']);
      });
    },
  );
});
