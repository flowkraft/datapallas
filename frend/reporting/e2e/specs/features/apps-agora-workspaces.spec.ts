import * as fs from 'fs';
import { Constants } from '../../utils/constants';
import { AgoraFile, FluentTesterAgora, agentsHqFile, agoraTest as test } from '../../helpers/fluent-tester-agora';
import {
  ASK, DIAGRAM_FILE, HER_FOLDER, MOCKUP_FILE, MOCKUP_ROW, MOCKUP_TITLE, WORKSPACES_SCRIPTS, inHq,
} from './apps-agora-workspaces.scripts';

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
  // her two files, removed before the file's journeys and after them
  const theAgora = new AgoraFile(WORKSPACES_SCRIPTS, {
    setUp: () => removeHerFiles(),
    tearDown: () => removeHerFiles(),
  });
  const agora = (): FluentTesterAgora => theAgora.agora();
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
    await theAgora.setUp(beforeAfterAll);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await theAgora.tearDown();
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

  test('A user opens the Offices while their files cannot be read: it says so instead of "No files yet", and Try again shows them', async () => {
    const page = theAgora.page();
    await page.route('**/api/workspaces', (route) => route.abort('connectionrefused'));
    await agora().gotoAgora('/workspaces').waitOnElementToContainText('#workspaces-unread', 'could not be read').elementShouldNotBeVisible('#workspaces-no-files');
    await page.unroute('**/api/workspaces');
    await agora().click('#btn-workspaces-again').waitOnElementToBecomeVisible(HER_OFFICE).elementShouldNotBeVisible('#workspaces-unread');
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

  // The Code Server is set up in the background after the Agora starts (its image downloaded or built first when missing): its tabs
  // say so while it is not ready and open it by themselves once it is. The Agora's waiting page (/code-server) and its
  // script are the real ones, given the Code Server's state by the test (the state its server found, which a running
  // Agora cannot be put in by hand); the Code Server itself is answered by the test.
  const CODE_SERVER_PAGE = /\/code-server\?to=/;
  const CODE_SERVER = /^https?:\/\/[^/]+:8442\//;
  const STAND_IN = '<!DOCTYPE html><title>Code Server</title><body>The Code Server, answered by the test</body>';
  const withState = (state: object) => (html: string) =>
    html.replace(/(<script id="code-server-state" type="application\/json">)[^<]*(<\/script>)/, `$1${JSON.stringify(state)}$2`);

  test('A user opens a Code Server tab while it is still being set up: it says so, then opens the Code Server by itself', async () => {
    const frame = '#workspaces-code-frame-code-flowkraft-apps';
    try {
      await agora()
        .changeAgoraPage(CODE_SERVER_PAGE, withState({ ready: false, downloadsOrBuildsImage: true }))
        .fakeAppPage(CODE_SERVER, STAND_IN)
        .gotoAgora('/workspaces')
        .click('#workspaces-tab-code-flowkraft-apps')
        .frameShouldContainText(frame, '⏳')
        .frameShouldContainText(frame,
          'Code Server is not ready yet. It is being set up for the first time, which takes a few minutes. This page opens it by itself as soon as it\'s ready.')
        .unchangeAgoraApi(CODE_SERVER_PAGE)
        .changeAgoraPage(CODE_SERVER_PAGE, withState({ ready: true, downloadsOrBuildsImage: false }))
        .frameShouldContainText(frame, 'The Code Server, answered by the test');
    } finally {
      await agora().unchangeAgoraApi(CODE_SERVER_PAGE).unchangeAgoraApi(CODE_SERVER);
    }
  });

  test('A user opens a Code Server tab after its set up failed: it says why instead of waiting', async () => {
    const frame = '#workspaces-code-frame-code-datapallas';
    const why = 'failed to solve: process "/bin/sh -c npm ci" did not complete successfully (docker compose ended with exit code 17)';
    try {
      await agora()
        .changeAgoraPage(CODE_SERVER_PAGE, withState({ ready: false, downloadsOrBuildsImage: true, failed: why }))
        .fakeAppPage(CODE_SERVER, STAND_IN)
        .gotoAgora('/workspaces')
        .click('#workspaces-tab-code-datapallas')
        .frameShouldContainText(frame, `Code Server could not be set up: ${why}`);
    } finally {
      await agora().unchangeAgoraApi(CODE_SERVER_PAGE).unchangeAgoraApi(CODE_SERVER);
    }
  });

  test('A user opens each Code Server tab for the first time: it opens its own file too; after that, what the user left open', async () => {
    // the stand-in says which file its address asks it to open (VS Code's payload openFile), or none
    const OPENED = 'The Code Server, its address opening: ';
    const SAYS_ITS_FILE = '<!DOCTYPE html><title>Code Server</title><body><script>document.body.textContent = '
      + `${JSON.stringify(OPENED)} + (new URLSearchParams(location.search).get('payload') || 'no file');</script></body>`;
    const opening = (file: string) => `${OPENED}[["openFile","vscode-remote://${file}"]]`;
    const red = '#workspaces-code-frame-code-datapallas';
    const blue = '#workspaces-code-frame-code-flowkraft-apps';
    try {
      await agora()
        .changeAgoraPage(CODE_SERVER_PAGE, withState({ ready: true, downloadsOrBuildsImage: false }))
        .fakeAppPage(CODE_SERVER, SAYS_ITS_FILE)
        .gotoAgora('/workspaces');
      // a browser that never opened them (this file's tests above open them)
      await theAgora.page().evaluate(() => localStorage.clear());
      await agora()
        .gotoAgora('/workspaces')
        .click('#workspaces-tab-code-datapallas')
        .frameShouldContainText(red, opening('/datapallas/CHANGELOG.md'))
        .click('#workspaces-tab-code-flowkraft-apps')
        .frameShouldContainText(blue, opening('/datapallas/_apps/flowkraft/xx-custom/_examples/billing-portal-grails/_custom/README.md'))
        .gotoAgora('/workspaces')
        .click('#workspaces-tab-code-datapallas')
        .frameShouldContainText(red, `${OPENED}no file`)
        .click('#workspaces-tab-code-flowkraft-apps')
        .frameShouldContainText(blue, `${OPENED}no file`);
    } finally {
      await agora().unchangeAgoraApi(CODE_SERVER_PAGE).unchangeAgoraApi(CODE_SERVER);
    }
  });
});
