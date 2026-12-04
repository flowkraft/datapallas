import { ScriptBook } from '../../helpers/scripted-ai-provider';

/**
 * Athena's scripted answer for apps-ai-hub-workspaces.spec.ts (The Agents' Offices, /workspaces): as in her HTML mockups
 * (athena.mdx), she writes a billing page mockup and its ER diagram into her office with a real shell command.
 */

/** Her two files, as the agents see them, and below agents-headquarter on the host (the spec removes them there). */
export const MOCKUP_FILE = 'mockups/e2e-billing-mockup.html';
export const DIAGRAM_FILE = 'diagrams/e2e-billing-er.puml';
const IN_HER_OFFICE = '/agents-hq/office-athena';
export const inHq = (file: string) => `office-athena/${file}`;
/** Her office as the Offices page names it in its tree. */
export const HER_FOLDER = 'Agents/Athena (DataPallas Guru & Data Modeling & Business Analysis Expert)';

export const MOCKUP_TITLE = 'Billing';
export const MOCKUP_ROW = 'INV-1001';
const MOCKUP = [
  '<!DOCTYPE html>',
  '<html lang="en">',
  `<head><meta charset="utf-8"><title>${MOCKUP_TITLE}</title>`,
  '<style>body{font-family:sans-serif;margin:24px}table{border-collapse:collapse}th,td{border:1px solid #ccc;padding:4px 8px}</style>',
  '</head>',
  '<body>',
  `<h1>${MOCKUP_TITLE}</h1>`,
  '<p>The invoices of the signed-in customer, newest first.</p>',
  '<table>',
  '<tr><th>Invoice</th><th>Date</th><th>Amount</th><th>Status</th></tr>',
  `<tr><td>${MOCKUP_ROW}</td><td>2026-11-30</td><td>1,250.00</td><td>Paid</td></tr>`,
  '<tr><td>INV-1002</td><td>2026-12-01</td><td>980.40</td><td>Due</td></tr>',
  '</table>',
  '</body>',
  '</html>',
  '',
].join('\n');
const DIAGRAM = ['@startuml', 'entity Customers', 'entity Invoices', 'Customers ||--o{ Invoices', '@enduml', ''].join('\n');

const writes = [
  `mkdir -p ${IN_HER_OFFICE}/mockups ${IN_HER_OFFICE}/diagrams`,
  `cat > ${IN_HER_OFFICE}/${MOCKUP_FILE} <<'HTML'\n${MOCKUP}HTML`,
  `cat > ${IN_HER_OFFICE}/${DIAGRAM_FILE} <<'PUML'\n${DIAGRAM}PUML`,
].join('\n');

export const ASK = 'Athena, draw me an HTML mockup of the billing page, with the ER diagram of its tables.';

export const WORKSPACES_SCRIPTS: ScriptBook = {
  scripts: [{
    name: 'athena-billing-mockup',
    when: 'HTML mockup of the billing page',
    turns: [
      { text: 'I draw the page and its tables.', tools: [{ shell: writes, description: 'Write the mockup and the diagram' }] },
      { text: `Done: the mockup is in my office, ${MOCKUP_FILE}, and its ER diagram in ${DIAGRAM_FILE}.` },
    ],
  }],
};
