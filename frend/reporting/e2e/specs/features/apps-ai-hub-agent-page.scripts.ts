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

/**
 * A note he keeps in his own memory (a git repository; $MEMORY_DIR in his shell), as its page lists it, and the index of
 * its folder. His memory is MemFS v2 (a root MEMORY.md): Letta Code refuses a commit with a file in a folder that has no
 * MEMORY.md index, or a file without a name and a description (round 6: refused, the note was left staged and the reset's
 * own commit was refused for it).
 */
export const NOTE = 'reference/e2e-invoices-page.md';
export const NOTE_INDEX = 'reference/MEMORY.md';
const note = ['---', 'name: e2e-invoices-page', 'description: Where the invoices page is', '---', 'The invoices page is a GSP view next to the invoices controller.', ''].join('\n');
const noteIndexLine = '- [e2e-invoices-page](e2e-invoices-page.md): where the invoices page is';

export const ASK = {
  board: 'Hermes, put the invoices page on your Kanban board.',
  model: 'Hermes, which model are you on now?',
  context: 'Hermes, how full is your context now?',
  messages: 'Hermes, where can I read our messages again?',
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
            shell: `cd "$MEMORY_DIR" && mkdir -p reference && cat > ${NOTE} <<'NOTE'\n${note}NOTE\n`
              + `[ -f ${NOTE_INDEX} ] || printf '# Reference\\n\\n' > ${NOTE_INDEX}\n`
              + `grep -qF '(e2e-invoices-page.md)' ${NOTE_INDEX} || echo '${noteIndexLine}' >> ${NOTE_INDEX}\n`
              + 'git add reference && git commit -q -m "Where the invoices page is"',
            description: 'Keep the note in my memory',
          }],
        },
        { text: `Noted in my memory: ${NOTE}.` },
      ],
    },
    { name: 'hermes-on-model', when: 'which model are you on now', turns: [{ text: 'On the model chosen for me on my page.' }] },
    { name: 'hermes-on-context', when: 'how full is your context now', turns: [{ text: 'Far from full: my Debug tab shows how much.' }] },
    { name: 'hermes-on-messages', when: 'where can i read our messages again', turns: [{ text: 'In my Debug tab, under Messages, the newest first.' }] },
  ],
};
