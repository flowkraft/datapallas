import { Constants } from '../../utils/constants';
import { AgoraFile, AgoraStart, FluentTesterAgora, agoraTest as test } from '../../helpers/fluent-tester-agora';
import { ScriptedAiProvider } from '../../helpers/scripted-ai-provider';
import { SETTINGS_SCRIPTS, STT_MODELS, STT_TRY, gpuOffers } from './apps-agora-settings.scripts';

/**
 * The Agora's Team & AI Settings window (the navbar gear): AI Providers, Prompts, The Team, Speech to Text and Voices, and
 * the models window. The Agora starts once for the file, with the scripted AI provider connected as the Other account.
 * Fakes (the hub's routes that would call a fixed outside address; Rules of the plan): the Speech to Text models list and
 * "Try them" (OpenRouter), and the GPU offers (Vast.ai). Accounts other than Other are connected with placeholder keys and
 * never tested: their Test would call the real provider.
 */
const AGORA_TEST_MS = 15 * 60_000;

test.describe('Agora: Team & AI Settings', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  const theAgora = new AgoraFile(SETTINGS_SCRIPTS);
  const agora = (): FluentTesterAgora => theAgora.agora();

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await theAgora.setUp(beforeAfterAll);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await theAgora.tearDown();
  });

  test('An admin tests the connected AI account and sees the models it offers', async () => {
    await agora()
      .gotoAgora('/agents')
      .openTeamSettings('providers')
      .elementAttributeShouldHaveValue('#ai-account-status-other', 'data-connected', 'true')
      .waitOnElementToContainText('#ai-account-base-url-shown-other', ScriptedAiProvider.BASE_URL)
      .click('#ai-account-test-other')
      .waitOnElementToContainText('#ai-account-tested-other', '12 models')
      .waitOnElementToContainText('#ai-account-tested-other', 'scripted-model-01')
      .noOutsideCallsSoFar();
  });

  test('An admin opens AI Providers while the accounts cannot be read: it says so, and Try again shows them', async () => {
    const page = theAgora.page();
    await page.route('**/api/llm-lc/providers', (route) => route.abort('connectionrefused'));
    await agora().gotoAgora('/agents').openTeamSettings('providers').waitOnElementToContainText('#ai-providers-unread', 'could not be read');
    await page.unroute('**/api/llm-lc/providers');
    await agora().click('#btn-ai-providers-again').elementAttributeShouldHaveValue('#ai-account-status-other', 'data-connected', 'true');
  });

  test('An admin gives the account a wrong key, its Test says the key was refused, and the right key makes it work again', async () => {
    await agora()
      .gotoAgora('/agents')
      .openTeamSettings('providers')
      .click('#ai-account-change-key-other')
      .waitOnElementToBecomeVisible('#ai-account-change-form-other')
      .setValue('#ai-account-key-other', 'wrong-key-on-purpose')
      .click('#ai-account-save-other')
      .waitOnElementToBecomeInvisible('#ai-account-change-form-other')
      .click('#ai-account-test-other')
      .waitOnElementToContainText('[data-sonner-toast][data-type="error"]', 'the key was refused')
      .click('#ai-account-change-key-other')
      .setValue('#ai-account-key-other', ScriptedAiProvider.API_KEY)
      .click('#ai-account-save-other')
      .waitOnElementToBecomeInvisible('#ai-account-change-form-other')
      .click('#ai-account-test-other')
      .waitOnElementToContainText('#ai-account-tested-other', '12 models');
  });

  test('An admin pages through the models window, searches one model and makes it the agents\' default model', async () => {
    await agora()
      .gotoAgora('/agents')
      .openTeamSettings('providers')
      .click('#ai-main-model-change')
      .waitOnElementToBecomeVisible('[data-testid="model-picker"]')
      .waitOnElementToContainText('[data-testid="model-count"]', '1–10 of 12')
      .waitOnElementToContainText('[data-testid="model-page"]', 'Page 1 of 2')
      .click('[data-testid="model-next"]')
      .waitOnElementToContainText('[data-testid="model-page"]', 'Page 2 of 2')
      .waitOnElementToBecomeVisible('[data-testid="model-row"][data-model="scripted-model-12"]')
      .click('[data-testid="model-prev"]')
      .waitOnElementToContainText('[data-testid="model-page"]', 'Page 1 of 2')
      .elementAttributeShouldHaveValue('[data-testid="model-row"][data-model="scripted-model-01"]', 'data-current', 'true')
      .pickModelInWindow('scripted-model-07')
      .waitOnElementToContainText('#ai-main-model-current', 'scripted-model-07')
      // the file's other journeys run on the start's model
      .click('#ai-main-model-change')
      .pickModelInWindow(AgoraStart.MODEL)
      .waitOnElementToContainText('#ai-main-model-current', AgoraStart.MODEL);
  });

  test('An admin connects a second AI account and removes it, but cannot remove the account that runs the default model', async () => {
    await agora()
      .gotoAgora('/agents')
      .openTeamSettings('providers')
      .connectAccount('opencode-go', 'placeholder-key-never-used')
      .waitOnElementToContainText('#ai-account-label-opencode-go', 'OpenCode')
      .removeAccount('opencode-go')
      .click('#ai-account-remove-other')
      .waitOnElementToContainText('[data-sonner-toast][data-type="error"]', 'choose another main model first')
      .elementAttributeShouldHaveValue('#ai-account-status-other', 'data-connected', 'true');
  });

  test('An admin adds a prompt for Athena in the Prompts tab and finds it among her prompts on the Chat2DB page', async () => {
    const title = `Top customers by revenue ${Date.now()}`;
    await agora()
      .gotoAgora('/agents')
      .openTeamSettings('prompts')
      .click('[data-testid="prompts-menu-item"][data-agent="athena"][data-area=""]')
      .click('[data-testid="prompts-edit-open"]')
      .waitOnElementToContainText('[data-testid="prompts-file"]', "Athena's prompts")
      .click('[data-testid="prompts-new"]')
      .replaceInEditor('[data-testid="prompts-doc"]', '"title": "New prompt"', `"title": "${title}"`)
      .replaceInEditor('[data-testid="prompts-doc"]', 'Write the prompt here, one line per entry.', 'List our 5 best customers by revenue.')
      .waitOnElementToContainText('[data-testid="prompts-doc-status"]', 'the JSON is valid')
      .click('[data-testid="prompts-done"]')
      .waitOnElementToBecomeVisible('[data-testid="prompts-browse"]')
      .setValue('[data-testid="prompts-search"]', title)
      .waitOnElementToContainText('[data-testid="prompt-card"] [data-testid="prompt-title"]', title)
      .closeTeamSettings()
      .openChatPage('db')
      .click('#btn-agent-prompts')
      .elementAttributeShouldHaveValue('#agent-prompts-panel', 'data-open', 'true')
      .waitOnElementToContainText('#agent-prompts-list', title);
  });

  test('An admin breaks the JSON of Athena\'s prompts file, is told the file has an error, and fixes it with Fix it', async () => {
    await agora()
      .gotoAgora('/agents')
      .openTeamSettings('prompts')
      .click('[data-testid="prompts-menu-item"][data-agent="athena"][data-area=""]')
      .click('[data-testid="prompts-edit-open"]')
      .replaceInEditor('[data-testid="prompts-doc"]', '"prompts": {', '"prompts": {,')
      .waitOnElementToBecomeVisible('[data-testid="json-error-line"]')
      .elementAttributeShouldHaveValue('[data-testid="prompts-doc-status"]', 'data-kind', 'warn')
      .click('[data-testid="prompts-done"]')
      .waitOnElementToBecomeVisible('[data-testid="prompts-file-error"][data-owner="athena"]')
      .click('[data-testid="prompts-file-error"][data-owner="athena"] [data-testid="prompts-file-fix"]')
      .replaceInEditor('[data-testid="prompts-doc"]', '"prompts": {,', '"prompts": {')
      .waitOnElementToContainText('[data-testid="prompts-doc-status"]', 'the JSON is valid')
      .waitOnElementToBecomeInvisible('[data-testid="json-error-line"]')
      .click('[data-testid="prompts-done"]')
      .waitOnElementToBecomeInvisible('[data-testid="prompts-file-error"][data-owner="athena"]');
  });

  test('An admin opens The Team and sees Athena leading Hephaestus, Hermes and Apollo, with Mnemosyne apart', async () => {
    let steps = agora().gotoAgora('/agents').openTeamSettings('team').waitOnElementToBecomeVisible('[data-testid="team-chart"]');
    for (const builder of ['hephaestus', 'hermes', 'apollo']) {
      steps = steps.elementAttributeShouldHaveValue(`[data-testid="team-chart-node"][data-agent="${builder}"]`, 'data-reports-to', 'athena');
    }
    await steps
      .elementAttributeShouldHaveValue('[data-testid="team-chart-node"][data-agent="athena"]', 'data-reports-to', '')
      .waitOnElementToContainText('[data-testid="team-chart-node"][data-agent="athena"] [data-testid="team-chart-title"]', 'leads the builders')
      .elementAttributeShouldHaveValue('[data-testid="team-chart-node"][data-agent="mnemosyne"]', 'data-reports-to', '')
      .waitOnElementToContainText('[data-testid="team-chart-node"][data-agent="mnemosyne"] [data-testid="team-chart-name"]', 'Mnemosyne')
      .elementShouldNotBeVisible('[data-testid="team-chart-node"][data-agent="pythia"]');
  });

  test('An admin with an OpenRouter account picks a Speech to Text model, adds a word, and tries two models side by side', async () => {
    await agora()
      .fakeAgoraApi(/\/api\/voice-lc\/stt\/models(\?|$)/, STT_MODELS)
      .fakeAgoraApi(/\/api\/voice-lc\/stt\/try(\?|$)/, STT_TRY)
      .gotoAgora('/agents')
      .openTeamSettings('providers')
      .connectAccount('openrouter', 'placeholder-key-never-used')
      .openTeamSettings('stt')
      .waitOnElementToBecomeVisible('[data-testid="stt-model-section"]')
      .dropDownSelectOptionHavingValue('[data-testid="stt-model"]', 'openai/whisper-1')
      .waitOnElementToBecomeVisible('[data-testid="stt-saved"]')
      .waitOnElementToContainText('[data-testid="stt-model-note"]', '$0.36 per hour')
      .setValue('[data-testid="stt-add-word"]', 'Kowalczyk')
      .click('[data-testid="stt-add-word-submit"]')
      .waitOnElementToBecomeVisible('[data-testid="stt-word"][data-word="Kowalczyk"]')
      .click('[data-testid="stt-try-box-toggle"]')
      .click('[data-testid="stt-try-record"]')
      .waitOnElementToBecomeVisible('[data-testid="stt-try-stop"]')
      .click('[data-testid="stt-try-stop"]')
      .waitOnElementToBecomeVisible('[data-testid="stt-try-clip"]')
      .click('[data-testid="stt-try-send"]')
      .waitOnElementToContainText('[data-testid="stt-try-row-deepgram/nova-3"] [data-testid="stt-try-heard"]', 'Show me the sales by month.')
      .waitOnElementToBecomeVisible('[data-testid="stt-try-row-openai/whisper-1"] [data-testid="stt-try-in-use"]')
      .click('[data-testid="stt-try-row-deepgram/nova-3"] [data-testid="stt-try-use"]')
      .waitOnElementToContainText('[data-testid="stt-saved"]', 'deepgram/nova-3 is the model now')
      .click('[data-testid="stt-word"][data-word="Kowalczyk"] [data-testid="stt-word-remove"]')
      .waitOnElementToBecomeInvisible('[data-testid="stt-word"][data-word="Kowalczyk"]')
      .openTeamSettings('providers')
      .removeAccount('openrouter')
      .noOutsideCallsSoFar();
  });

  test('An admin switches the voices to espeak and lets the Agora choose random espeak voices for the agents', async () => {
    await agora()
      .gotoAgora('/agents')
      .openTeamSettings('voices')
      .click('[data-testid="voices-engine-espeak"]')
      .elementAttributeShouldHaveValue('[data-testid="voices-engine-espeak"]', 'aria-pressed', 'true')
      .waitOnElementToContainText('#voices-now', 'eSpeak, on this server')
      .waitOnInputValueToContainText('[data-testid="voices-doc"]', '"engine": "espeak"')
      .waitOnElementToContainText('[data-testid="voices-doc-status"]', 'Saved')
      .click('[data-testid="voices-random"]')
      .click('[data-testid="sure-yes"]')
      .waitOnElementToContainText('[data-testid="voices-doc-status"]', 'Saved')
      .waitOnInputValueToContainText('[data-testid="voices-doc"]', '"engine": "espeak"')
      .click('[data-testid="voices-catalogue-toggle"]')
      .waitOnElementToContainText('[data-testid="voices-catalogue"]', 'espeak variants');
  });

  test('An admin with a Vast.ai account looks through the GPU machines on offer for the agents\' model, without renting one', async () => {
    await agora()
      .fakeAgoraApi(/\/api\/gpu-lc\/offers(\?|$)/, gpuOffers)
      .gotoAgora('/agents')
      .openTeamSettings('providers')
      .connectAccount('vast', 'placeholder-key-never-used')
      .waitOnElementToBecomeVisible('[data-testid="llm-gpu-card"]')
      .click('[data-testid="llm-gpu-start"]')
      .waitOnElementToBecomeVisible('[data-testid="gpu-offers"]')
      .waitOnElementToBecomeVisible('[data-testid="gpu-offer-101"]')
      .waitOnElementToBecomeVisible('[data-testid="gpu-offer-103"]')
      .click('[data-testid="gpu-kind"][data-gpu="RTX 4090"]')
      .elementAttributeShouldHaveValue('[data-testid="gpu-kind"][data-gpu="RTX 4090"]', 'data-on', 'true')
      .waitOnElementToBecomeInvisible('[data-testid="gpu-offer-103"]')
      .click('[data-testid="gpu-offer-101"]')
      .elementAttributeShouldHaveValue('[data-testid="gpu-offer-101"]', 'aria-selected', 'true')
      .click('[data-testid="gpu-offers-close"]')
      .waitOnElementToBecomeInvisible('[data-testid="gpu-offers"]')
      .waitOnElementToBecomeVisible('[data-testid="llm-gpu-start"]')
      .removeAccount('vast')
      .noOutsideCallsSoFar();
  });
});
