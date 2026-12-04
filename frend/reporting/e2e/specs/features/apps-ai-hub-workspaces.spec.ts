import * as fs from 'fs';
import { Page } from '@playwright/test';
import { Constants } from '../../utils/constants';
import { AgoraRun, AgoraStart, FluentTesterAgora, agentsHqFile, agoraTest as test } from '../../helpers/fluent-tester-agora';
import {
  ASK, DIAGRAM_FILE, HER_FOLDER, MOCKUP_FILE, MOCKUP_ROW, MOCKUP_TITLE, WORKSPACES_SCRIPTS, inHq,
} from './apps-ai-hub-workspaces.scripts';

/**
 * The Agents' Offices (/workspaces): a user asks Athena for a page mockup, finds it in her office's tree, reads and copies
 * its code, sees it drawn, opens it in the browser, and arranges the page's panels. Athena writes her files with a real
 * shell command (her answer is scripted); the page shows the files as they are.
 */
const AGORA_TEST_MS = 15 * 60_000;
const BOX = '[data-testid="hub-chat-box"]';
const file = (f: string) => `[data-testid="workspaces-file"][data-path="${HER_FOLDER}/${f}"]`;
const folder = (f: string) => `[data-testid="workspaces-folder"][data-path="${HER_FOLDER}/${f}"]`;
const HER_OFFICE = `[data-testid="workspaces-folder"][data-path="${HER_FOLDER}"]`;
/** Her office opened in the tree (only the top folder is open at first), then one of its folders. */
const openHer = (steps: FluentTesterAgora, sub: string) =>
  steps
    .click(HER_OFFICE)
    .elementAttributeShouldHaveValue(HER_OFFICE, 'data-open', 'true')
    .click(folder(sub))
    .elementAttributeShouldHaveValue(folder(sub), 'data-open', 'true');

/** Removes the files Athena wrote for this file (her office's own files stay). */
function removeHerFiles(): void {
  for (const f of [MOCKUP_FILE, DIAGRAM_FILE]) fs.rmSync(agentsHqFile(inHq(f)), { force: true });
}

test.describe('Agora: The Agents\' Offices', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  let firstPage: Page;
  let run: AgoraRun | null = null;
  const agora = (): FluentTesterAgora => {
    if (!run) throw new Error('The Agora did not start (see beforeAll).');
    return run.agora;
  };
  /** Athena draws the mockup, asked in her chat box on the Offices page; the page read again shows it. */
  const sheDraws = () =>
    agora()
      .gotoAgora('/workspaces')
      .pressKey('Alt+2')
      .elementAttributeShouldHaveValue(BOX, 'data-agent', 'athena')
      .askInChatBox(ASK)
      .scriptShouldHaveAnswered('athena-billing-mockup', 2)
      .chatBoxAnswerShouldContain(MOCKUP_FILE)
      .fileShouldExist(agentsHqFile(inHq(MOCKUP_FILE)))
      .gotoAgora('/workspaces');
  /** Her mockup, drawn once (the first journey asks her; a later one asks only when it is not there). */
  const withHerMockup = () => (fs.existsSync(agentsHqFile(inHq(MOCKUP_FILE))) ? agora().gotoAgora('/workspaces') : sheDraws());

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    removeHerFiles();
    firstPage = await AgoraStart.dataPallasPage(beforeAfterAll);
    run = await AgoraStart.start(firstPage, WORKSPACES_SCRIPTS);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    try {
      await AgoraStart.stop(firstPage, run);
    } finally {
      removeHerFiles();
    }
  });

  test('A user asks Athena for a page mockup, finds it in her office, and reads its code beside the page it draws', async () => {
    await openHer(sheDraws().waitOnElementToContainText('#workspaces-page-heading', 'Offices'), 'mockups')
      .click(file(MOCKUP_FILE))
      .elementAttributeShouldHaveValue(file(MOCKUP_FILE), 'data-selected', 'true')
      .waitOnElementToContainText('#code-editor-file', `${HER_FOLDER}/${MOCKUP_FILE}`)
      .waitOnElementToContainText('#code-editor-content', `<h1>${MOCKUP_TITLE}</h1>`)
      .frameShouldContainText('#preview-frame', MOCKUP_ROW)
      .frameShouldContainText('#preview-frame', 'The invoices of the signed-in customer')
      // her ER diagram, drawn from its PlantUML (kroki.io answered in the browser)
      .click(folder('diagrams'))
      .click(file(DIAGRAM_FILE))
      .waitOnElementToContainText('#code-editor-content', 'Customers ||--o{ Invoices')
      .frameShouldContainText('#preview-frame', 'scripted diagram')
      .noOutsideCallsSoFar();
  });

  test('A user copies the mockup\'s code and opens the page it draws in a browser tab of its own', async () => {
    await openHer(withHerMockup(), 'mockups')
      .click(file(MOCKUP_FILE))
      .click('#btn-copy-file')
      .waitOnElementToBecomeVisible('[data-sonner-toast]:has-text("Copied to clipboard")')
      .clipboardShouldContainText(`<tr><td>${MOCKUP_ROW}</td>`)
      .clickOpensNewTab('#btn-preview-view-in-browser', 'body', MOCKUP_ROW);
  });

  test('A user folds her mockups folder, hides the explorer and the code to see only the page, and brings them back', async () => {
    await openHer(withHerMockup(), 'mockups')
      .click(file(MOCKUP_FILE))
      .click(`${folder('mockups')} [data-testid="workspaces-folder-toggle"]`)
      .elementAttributeShouldHaveValue(folder('mockups'), 'data-open', 'false')
      .elementShouldNotBeVisible(file(MOCKUP_FILE))
      .click(`${folder('mockups')} [data-testid="workspaces-folder-toggle"]`)
      .waitOnElementToBecomeVisible(file(MOCKUP_FILE))
      .click('#btn-collapse-file-explorer')
      .elementShouldNotBeVisible('#workspaces-file-tree')
      .click('#btn-hide-code-editor')
      .elementShouldNotBeVisible('#code-editor-content')
      .frameShouldContainText('#preview-frame', MOCKUP_ROW)
      .click('#btn-expand-file-explorer')
      .waitOnElementToBecomeVisible(file(MOCKUP_FILE))
      .click('#btn-show-code-editor')
      .waitOnElementToContainText('#code-editor-content', `<h1>${MOCKUP_TITLE}</h1>`);
  });
});
