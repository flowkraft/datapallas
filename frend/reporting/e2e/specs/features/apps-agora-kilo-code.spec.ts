import { Constants } from '../../utils/constants';
import { AgoraFile, FluentTesterAgora, agoraTest as test } from '../../helpers/fluent-tester-agora';
import { KILO_AGENTS, KILO_QUESTION, KILO_SCRIPTS, kiloAnswer, kiloScript } from './apps-agora-kilo-code.scripts';

/**
 * Kilo Code, in the Agora's Code Server, talks with each of the five agents. Its chat panel runs Kilo's own CLI in the
 * Code Server container; the spec runs the same CLI there, headless (helpers/kilo-code.ts), with the image's Kilo config:
 * one provider, the hub's Kilo endpoint, and an agent file per agent. Each agent answers the same question with its own
 * scripted line, picked by its persona: the line in Kilo's answer proves the question went through the hub to that agent
 * and no other. Kilo calls nothing outside the Agora by itself (its config and the image switch that off), and the
 * browser asks the Agora only, as in the other Agora specs.
 */
const AGORA_TEST_MS = 15 * 60_000;

test.describe('Agora: Kilo Code talks with each agent', () => {
  test.describe.configure({ timeout: AGORA_TEST_MS });
  // Kilo Code runs in the Code Server, which DataPallas sets up after the Agora opens: the start waits for it
  const theAgora = new AgoraFile(KILO_SCRIPTS, { needs: ['code-server'] });
  const agora = (): FluentTesterAgora => theAgora.agora();

  test.beforeAll(async ({ beforeAfterAll }) => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await theAgora.setUp(beforeAfterAll);
  });

  test.afterAll(async () => {
    test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);
    await theAgora.tearDown();
  });

  for (const { key, name } of KILO_AGENTS) {
    test(`a user picks ${name} in Kilo Code, asks, and reads ${name}'s own answer`, async () => {
      await agora()
        .askInKilo(key, KILO_QUESTION)
        .kiloAnswerShouldContain(kiloAnswer(name))
        .scriptShouldHaveAnswered(kiloScript(key))
        .kiloCalledNothingOutside()
        .noOutsideCallsSoFar();
    });
  }
});
