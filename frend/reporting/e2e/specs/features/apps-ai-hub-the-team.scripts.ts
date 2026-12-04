import { ScriptBook } from '../../helpers/scripted-ai-provider';

/**
 * The agents' scripted answers for apps-ai-hub-the-team.spec.ts (Data Greeks (AI Crew), The Team tab). Athena writes her
 * plans and her Kanban board, Hephaestus his board, each with a real shell command in Letta Code, in their own office;
 * Hermes answers in a typed call.
 */

export const PLANS_DIR = '/agents-hq/office-athena/plans/e2e-team';
const boardOf = (agent: string) => `/agents-hq/office-${agent}/org-mode/kanban/board-${agent}.org`;
/** The same below agents-headquarter on the host (the spec removes them there). */
export const PLANS_DIR_IN_HQ = 'office-athena/plans/e2e-team';
export const boardInHq = (agent: string) => `office-${agent}/org-mode/kanban/board-${agent}.org`;

/** One plan per country (11: two pages of the Plans view, 10 a page). */
export const COUNTRIES = ['Austria', 'Belgium', 'Brazil', 'Canada', 'Denmark', 'France', 'Germany', 'Ireland', 'Italy', 'Mexico', 'Spain'];
export const planPath = (country: string) => `${PLANS_DIR}/plan-e2e-dashboard-${country.toLowerCase()}.md`;
export const planTitle = (country: string) => `Sales dashboard: ${country}`;

const planText = (country: string) => [
  `# ${planTitle(country)}`,
  '',
  `**Introduction:** a dashboard of the sales in ${country}, by month and by product, for the country's sales team.`,
  '',
  '## Goal',
  '',
  `The sales team of ${country} sees its numbers without asking for a report.`,
  '',
  '## TODOs',
  '',
  `- [ ] 1. Load the orders of ${country} into the data warehouse.`,
  `- [ ] 2. Build the sales cube of ${country}.`,
  '- [ ] 3. Lay out the dashboard on a Data Canvas.',
  '',
].join('\n');

/** The cards of the two boards; the plan tags link the France plan's TODOs. */
export const CARDS = {
  athena: { doing: 'Write the dashboard plans', todo: ['Build the France sales cube', 'Lay out the France dashboard'], done: 'Agree the numbers with sales' },
  hephaestus: { todo: 'Load the France orders' },
};
const athenaBoard = [
  '* To Do',
  `** ${CARDS.athena.todo[0]} :plan_e2e_dashboard_france_todo_build_the_sales:`,
  `** ${CARDS.athena.todo[1]} :plan_e2e_dashboard_france_todo_lay_out_the:`,
  '* Doing',
  `** ${CARDS.athena.doing} [#A]`,
  'STARTED: [2026-12-04 Fri 09:00]',
  'One plan per country.',
  '* Done',
  `** ${CARDS.athena.done}`,
  'STARTED: [2026-12-03 Thu 14:00]',
  'CLOSED: [2026-12-03 Thu 15:30]',
  '',
].join('\n');
const hephaestusBoard = [
  '* To Do',
  `** ${CARDS.hephaestus.todo} :plan_e2e_dashboard_france_todo_load_the_orders:`,
  'Reference: the Orders table of Northwind',
  '* Doing',
  '* Done',
  '',
].join('\n');

const writeFile = (file: string, text: string, end: string) => `cat > ${file} <<'${end}'\n${text}${end}`;
const athenaWrites = [
  `mkdir -p ${PLANS_DIR} $(dirname ${boardOf('athena')})`,
  ...COUNTRIES.map((c) => writeFile(planPath(c), planText(c), 'PLAN')),
  writeFile(boardOf('athena'), athenaBoard, 'BOARD'),
].join('\n');
const hephaestusWrites = [`mkdir -p $(dirname ${boardOf('hephaestus')})`, writeFile(boardOf('hephaestus'), hephaestusBoard, 'BOARD')].join('\n');

export const ASK = {
  athena: 'Athena, plan a sales dashboard for each country, one plan per country, and keep your Kanban board.',
  hephaestus: 'Hephaestus, put the France orders load on your Kanban board, for the France dashboard plan.',
  hermesCall: 'Hermes, which portal page shows the invoices?',
};

export const TEAM_SCRIPTS: ScriptBook = {
  scripts: [
    {
      name: 'athena-plans-dashboards',
      when: 'one plan per country, and keep your Kanban board',
      turns: [
        { text: 'I write the plans in my office.', tools: [{ shell: athenaWrites, description: 'Write the plans and the board' }] },
        { text: `Done: ${COUNTRIES.length} dashboard plans in my office, and my board has the France work.` },
      ],
    },
    {
      name: 'hephaestus-takes-the-load',
      when: 'put the France orders load on your Kanban board',
      turns: [
        { text: 'I add the card.', tools: [{ shell: hephaestusWrites, description: 'Add the card to the board' }] },
        { text: 'It is on my board, in To Do, linked to TODO 1 of the France dashboard plan.' },
      ],
    },
    {
      name: 'hermes-in-a-call',
      when: 'which portal page shows the invoices',
      turns: [{ text: 'The Invoices page of the customer portal: grails-app/views/portal/invoices.gsp.' }],
    },
  ],
};
