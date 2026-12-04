import { ScriptBook, ScriptedScript } from '../../helpers/scripted-ai-provider';

/**
 * The agents' scripted answers for apps-ai-hub-meetings.spec.ts (Data Greeks (AI Crew), Meetings): typed calls and
 * meetings. In a meeting every agent is asked about the same line, so each script names its agent by the first words of
 * that agent's persona ("I am Hermes,"), which Letta Code sends as the agent's system prompt.
 */
const as = (agent: string) => `I am ${agent},`;

export const TOPIC = 'The customers invoices page';
export const MINUTES_DECISION = 'Hermes builds the invoices page in the Grails portal.';

export const SAY = {
  call: 'Where do the customers find their invoices?',
  stack: 'Which stack should the invoices page use?',
  anythingToAdd: 'Everyone, anything to add?',
  todos: '/todolist --wait-for-go make todos for what we decided',
  slowFirst: 'Athena, how big is the monthly invoice run?',
  toCorrect: 'Athena, does it email the PDFs?',
  corrected: 'Athena, does it email the PDFs to the accountants?',
  toRemove: 'Athena, what about the archive?',
  whichModel: 'Hermes, which model answers you now?',
};

export const TODO_ITEMS = ['Build the invoices page in the Grails portal', 'Link the invoices page from the Next.js portal'];

const minutes = (decision: string) => [
  '** Summary',
  'The meeting chose the stack of the customers invoices page.',
  '** Decisions',
  `- ${decision}`,
  '** Action items',
  `- Hermes: ${TODO_ITEMS[0]}.`,
  `- Apollo: ${TODO_ITEMS[1]}.`,
  '** Open questions',
  '- None.',
].join('\n');

const scripts: ScriptedScript[] = [
  // a call with Hermes
  { name: 'hermes-call-invoices', when: 'Where do the customers find their invoices', system: as('Hermes'),
    turns: [{ text: 'On the Invoices page of the customer portal, under My account.' }] },
  // the meeting Athena chairs: she hands the question to Hermes, who answers it; then everyone adds a word
  { name: 'athena-chairs-stack', when: 'Which stack should the invoices page use', system: as('Athena'),
    turns: [{ text: 'Hermes, what do you think: Grails or Next.js for the invoices page?' }] },
  { name: 'hermes-follows-stack', when: 'Grails or Next.js for the invoices page', system: as('Hermes'),
    turns: [{ text: 'Grails: the customer portal already has its invoices controller, so the page is one more view next to it.' }] },
  { name: 'athena-adds', when: 'anything to add', system: as('Athena'), turns: [{ text: 'Nothing from me: Hermes builds it.' }] },
  { name: 'hermes-adds', when: 'anything to add', system: as('Hermes'), turns: [{ text: 'I start with the controller tomorrow.' }] },
  { name: 'apollo-adds', when: 'anything to add', system: as('Apollo'), turns: [{ text: 'Only a link from the Next.js portal, then.' }] },
  { name: 'athena-todos', when: 'make todos for what we decided', system: as('Athena'),
    turns: [{ text: ['Two todos, waiting for your go:', `TodoAdd for Hermes: ${TODO_ITEMS[0]}`, `TodoAdd for Apollo: ${TODO_ITEMS[1]}`] }] },
  { name: 'athena-minutes-invoices', when: ['writes the Minutes of Meeting', TOPIC], system: as('Athena'), turns: [{ text: minutes(MINUTES_DECISION) }] },
  // the lines waiting for Athena while she answers the first one slowly
  { name: 'athena-slow-first', when: 'how big is the monthly invoice run', system: as('Athena'),
    turns: [{ text: 'About two thousand PDFs, one per customer, on the 1st.', waitMs: 25_000 }] },
  { name: 'athena-to-accountants', when: 'email the PDFs to the accountants', system: as('Athena'),
    turns: [{ text: "Yes: each PDF goes to the customer's accountant too." }] },
  { name: 'athena-archive', when: 'what about the archive', system: as('Athena'), turns: [{ text: 'The archive keeps them ten years.' }] },
  // the room's model
  { name: 'hermes-which-model', when: 'which model answers you now', system: as('Hermes'), turns: [{ text: 'The model chosen for this meeting.' }] },
  // the minutes of the other meetings (any title)
  { name: 'athena-minutes', when: 'writes the Minutes of Meeting', system: as('Athena'), turns: [{ text: minutes('Nothing was decided.') }] },
];

export const MEETINGS_SCRIPTS: ScriptBook = { scripts };
