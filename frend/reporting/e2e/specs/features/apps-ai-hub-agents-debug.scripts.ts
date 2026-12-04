import { ScriptBook, ScriptedTurn } from '../../helpers/scripted-ai-provider';

/**
 * The scripted answers for apps-ai-hub-agents-debug.spec.ts (Agents Events & Debug, /agents-debug): Hephaestus makes the
 * twelve monthly report folders of 2026, one shell call each (more events than a page holds); Athena asks Hermes a question
 * with her agent2agent-communication skill (its real script), Hermes answers, and his answer comes back to her.
 * The agents are told apart by their persona's first words, in the system prompt.
 */
const as = (agent: string) => `I am ${agent},`;

/** Hephaestus' folders, as the agents see them, and below agents-headquarter on the host (the spec removes them there). */
const FOLDERS = '/agents-hq/office-hephaestus/e2e-reports';
export const FOLDERS_IN_HQ = 'office-hephaestus/e2e-reports';
export const MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

/** Athena's message to Hermes and his answer. */
export const A2A_TEXT = 'Is the invoices controller ready for the billing page? I need its list and PDF actions.';
export const HERMES_REPLY = 'Yes: the invoices controller is ready, with its list and PDF actions.';

export const ASK = {
  folders: 'Hephaestus, make the twelve monthly report folders of 2026 in your office.',
  hermes: 'Athena, ask Hermes whether the invoices controller is ready.',
};

const folderTurn = (m: string): ScriptedTurn => ({
  text: `The folder for 2026-${m}.`,
  tools: [{ shell: `mkdir -p ${FOLDERS}/2026-${m} && ls -d ${FOLDERS}/2026-${m}`, description: `Make the folder for 2026-${m}` }],
});

export const AGENTS_DEBUG_SCRIPTS: ScriptBook = {
  scripts: [
    {
      name: 'hephaestus-month-folders',
      when: 'make the twelve monthly report folders',
      system: as('Hephaestus'),
      turns: [...MONTHS.map(folderTurn), { text: 'The twelve folders of 2026 are there, 2026-01 to 2026-12.' }],
    },
    {
      name: 'athena-asks-hermes',
      when: 'ask Hermes whether the invoices controller is ready',
      system: as('Athena'),
      turns: [
        {
          text: 'I ask Hermes.',
          tools: [{
            shell: `python3 "$MEMORY_DIR/skills/agent2agent-communication/scripts/a2a.py" send hermes "${A2A_TEXT}"`,
            description: 'Ask Hermes about the invoices controller',
          }],
        },
        { text: 'I asked Hermes; his answer comes by itself.' },
      ],
    },
    { name: 'hermes-answers-athena', when: 'Is the invoices controller ready for the billing page', system: as('Hermes'), turns: [{ text: HERMES_REPLY }] },
    { name: 'athena-gets-reply', when: 'Reply from Hermes', system: as('Athena'), turns: [{ text: 'Hermes says the invoices controller is ready.' }] },
  ],
};
