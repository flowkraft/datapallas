import { ScriptBook } from '../../helpers/scripted-ai-provider';

/**
 * Hermes' scripted answers for apps-ai-hub-agent-page.spec.ts (an agent's page, /agents/<agent>): he puts a task on his
 * Kanban board with a real shell command in his office, and says which model answers him.
 */
const BOARD = '/agents-hq/office-hermes/org-mode/kanban/board-hermes.org';
/** The same below agents-headquarter on the host (the spec removes it there). */
export const BOARD_IN_HQ = 'office-hermes/org-mode/kanban/board-hermes.org';

export const CARDS = { doing: 'Build the invoices page', todo: 'Add the invoices link to the portal menu' };
const board = [
  '* To Do',
  `** ${CARDS.todo}`,
  '* Doing',
  `** ${CARDS.doing} [#A]`,
  'STARTED: [2026-12-04 Fri 10:00]',
  'A GSP view next to the invoices controller.',
  '* Done',
  '',
].join('\n');

/** A note he keeps in his own memory (a git repository; $MEMORY_DIR in his shell), as its page lists it. */
export const NOTE = 'reference/e2e-invoices-page.md';
const note = ['---', 'description: Where the invoices page is', '---', 'The invoices page is a GSP view next to the invoices controller.', ''].join('\n');

export const ASK = {
  board: 'Hermes, put the invoices page on your Kanban board.',
  model: 'Hermes, which model are you on now?',
  context: 'Hermes, how full is your context now?',
  note: 'Hermes, remember where the invoices page is.',
};

export const AGENT_PAGE_SCRIPTS: ScriptBook = {
  scripts: [
    {
      name: 'hermes-board-card',
      when: 'put the invoices page on your Kanban board',
      turns: [
        { text: 'I add it to my board.', tools: [{ shell: `mkdir -p $(dirname ${BOARD})\ncat > ${BOARD} <<'BOARD'\n${board}BOARD`, description: 'Add the card to the board' }] },
        { text: `It is on my board: ${CARDS.doing}, in Doing.` },
      ],
    },
    {
      name: 'hermes-memory-note',
      when: 'remember where the invoices page is',
      turns: [
        {
          text: 'I note it in my memory.',
          tools: [{
            shell: `cd "$MEMORY_DIR" && mkdir -p reference && cat > ${NOTE} <<'NOTE'\n${note}NOTE\ngit add ${NOTE} && git commit -q -m "Where the invoices page is"`,
            description: 'Keep the note in my memory',
          }],
        },
        { text: `Noted in my memory: ${NOTE}.` },
      ],
    },
    { name: 'hermes-on-model', when: 'which model are you on now', turns: [{ text: 'On the model chosen for me on my page.' }] },
    { name: 'hermes-on-context', when: 'how full is your context now', turns: [{ text: 'Far from full: my Debug tab shows how much.' }] },
  ],
};
