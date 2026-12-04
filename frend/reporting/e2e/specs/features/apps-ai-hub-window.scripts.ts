import { ScriptBook } from '../../helpers/scripted-ai-provider';

/**
 * Athena's scripted answers for apps-ai-hub-window.spec.ts (the Agora window: her Kanban board, the Plans tab). Her turns
 * write and change the plans and her board with real shell commands in Letta Code, in her office, as she does when she
 * plans; the window shows what the files say.
 */

/** Her office's folder for these plans and her board, as the agents see them (/agents-hq: agents-headquarter). */
export const PLANS_DIR = '/agents-hq/office-athena/plans/e2e-sales';
export const BOARD_FILE = '/agents-hq/office-athena/org-mode/kanban/board-athena.org';
/** The same below agents-headquarter on the host (the spec checks and removes them there). */
export const PLANS_DIR_IN_HQ = 'office-athena/plans/e2e-sales';
export const BOARD_FILE_IN_HQ = 'office-athena/org-mode/kanban/board-athena.org';

/** One plan per country (14: two pages of the Plans tab's tree, 12 lines a page). */
export const COUNTRIES = [
  'Argentina', 'Austria', 'Belgium', 'Brazil', 'Canada', 'Denmark', 'Finland',
  'France', 'Germany', 'Ireland', 'Italy', 'Mexico', 'Norway', 'Poland',
];
export const planFile = (country: string) => `plan-e2e-sales-report-${country.toLowerCase()}.md`;
export const planPath = (country: string) => `${PLANS_DIR}/${planFile(country)}`;
export const planTitle = (country: string) => `Monthly sales report: ${country}`;

export const TODOS = {
  sql: 'Write the SQL of the monthly sales per customer',
  template: "Make the report template with the customer's name on top",
  schedule: 'Schedule the report on the first day of each month',
};

/** A plan as the plan-writing skill writes one: its title, Goal, Context and three TODOs (6 slides). */
const planText = (country: string) => [
  `# ${planTitle(country)}`,
  '',
  `**Introduction:** each month, the sales of the customers in ${country}, one PDF per customer, emailed on the 1st.`,
  '',
  '## Goal',
  '',
  'One report a month per customer, that the customers read without asking us.',
  '',
  '## Context',
  '',
  `The Northwind database: Orders and Order Details, the customers whose Country is ${country}.`,
  '',
  '## TODOs',
  '',
  `- [ ] 1. ${TODOS.sql} in ${country}.`,
  '  Done when: it gives one row per customer and month.',
  `- [ ] 2. ${TODOS.template}.`,
  '  Done when: the PDF of one customer shows only their orders.',
  `- [ ] 3. ${TODOS.schedule}.`,
  '  Done when: the schedule shows the next run.',
  '',
].join('\n');

/** Her Kanban board: the France plan's first TODO in Doing, its last in To Do (their plan tags link them), one card Done. */
export const BOARD_CARDS = { doing: 'Write the France sales SQL', todo: 'Schedule the France report', done: 'Find the French customers' };
const boardText = [
  '* To Do',
  `** ${BOARD_CARDS.todo} :plan_e2e_sales_report_france_todo_schedule_the_report:`,
  '* Doing',
  `** ${BOARD_CARDS.doing} [#A] :plan_e2e_sales_report_france_todo_write_the_sql:`,
  'STARTED: [2026-12-04 Fri 09:00]',
  'One row per customer and month, from Orders and Order Details.',
  '* Done',
  `** ${BOARD_CARDS.done}`,
  'STARTED: [2026-12-03 Thu 16:40]',
  'CLOSED: [2026-12-03 Thu 17:10]',
  'Found them in the Customers table.',
  '',
].join('\n');

const writeFile = (file: string, text: string, end: string) => `cat > ${file} <<'${end}'\n${text}${end}`;
const WRITE_ALL = [
  `mkdir -p ${PLANS_DIR} $(dirname ${BOARD_FILE})`,
  ...COUNTRIES.map((c) => writeFile(planPath(c), planText(c), 'PLAN')),
  writeFile(BOARD_FILE, boardText, 'BOARD'),
].join('\n');

export const ASK = {
  plan: 'Athena, plan the monthly sales report for each country we sell to: one plan per country, and put the work on your Kanban board.',
  tickDenmark: 'Athena, tick the first TODO of the Denmark plan: its SQL is written.',
};

export const WINDOW_SCRIPTS: ScriptBook = {
  scripts: [
    {
      name: 'plan-per-country',
      when: 'one plan per country',
      turns: [
        { text: 'I write one plan per country in my office, and the France work on my board.', tools: [{ shell: WRITE_ALL, description: 'Write the plans and the board' }] },
        { text: `Done: ${COUNTRIES.length} plans, one per country, in ${PLANS_DIR}; my board has the France SQL in Doing.` },
      ],
    },
    {
      name: 'tick-denmark',
      when: 'tick the first TODO of the Denmark plan',
      turns: [
        { text: 'I tick it.', tools: [{ shell: `sed -i 's/^- \\[ \\] 1\\. /- [x] 1. /' ${planPath('Denmark')}`, description: 'Tick TODO 1' }] },
        { text: 'Ticked: TODO 1 of the Denmark plan is done.' },
      ],
    },
    {
      name: 'implement-germany',
      when: ['Implement the plan', planFile('Germany')],
      turns: [
        { text: 'I work through the three TODOs.', tools: [{ shell: `sed -i 's/^- \\[ \\] /- [x] /' ${planPath('Germany')}`, description: 'Tick the TODOs done' }] },
        { text: 'All 3 TODOs of the Germany plan are done and ticked.' },
      ],
    },
  ],
};
