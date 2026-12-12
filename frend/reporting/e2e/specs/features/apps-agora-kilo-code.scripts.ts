import { ScriptBook } from '../../helpers/scripted-ai-provider';

/**
 * The scripted answers for apps-agora-kilo-code.spec.ts: Kilo Code, in the Code Server container, asks each of the five
 * agents the same question, and each answers with its own line. The agents are told apart by their persona's first words,
 * in the system prompt, so an answer proves the question reached that agent and no other.
 */
const as = (agent: string) => `I am ${agent},`;

/** Kilo's agent (its agent file, kilo/agent/<key>.md) and the agent's name in its persona. */
export const KILO_AGENTS = [
  { key: 'athena', name: 'Athena' },
  { key: 'hephaestus', name: 'Hephaestus' },
  { key: 'hermes', name: 'Hermes' },
  { key: 'apollo', name: 'Apollo' },
  { key: 'mnemosyne', name: 'Mnemosyne' },
] as const;

/** What the user types in Kilo's chat, the same for every agent. */
export const KILO_QUESTION = 'Kilo Code here: who answers in the Agora?';

/** The agent's own answer, as Kilo shows it. */
export const kiloAnswer = (name: string): string => `${name} answers Kilo Code from the Agora.`;

/** The script that gives the agent its answer. */
export const kiloScript = (key: string): string => `kilo-${key}`;

export const KILO_SCRIPTS: ScriptBook = {
  scripts: KILO_AGENTS.map(({ key, name }) => ({
    name: kiloScript(key),
    when: 'who answers in the Agora',
    system: as(name),
    turns: [{ text: kiloAnswer(name) }],
  })),
};
