import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import AdmZip from 'adm-zip';
import * as jetpack from 'fs-jetpack';

import { test, expect } from '@playwright/test';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import * as PATHS from '../../utils/paths';
import { DOCS_IMAGES_DIR } from '../../utils/docs-screenshot-helper';
import { FluentTester } from '../../helpers/fluent-tester';
import { ConfTemplatesTestHelper } from '../../helpers/areas/conf-templates-test-helper';
import { ConnectionsTestHelper } from '../../helpers/areas/connections-test-helper';

// The docs' How-To pages "Generate PDF Reports" and "Generate Excel Reports", step by step, as a reader does them:
// a connection to the Northwind SQLite sample, a new report, a Groovy script as its data source, a template,
// then Generate. The script and the template are the files under e2e/_resources/how-to, which the pages show
// verbatim for copy and paste, so a reader who follows a page gets the files this spec checks.
// "Hey AI, Help Me ..." is opened and its prompt checked, the way the pages show it; no AI is called.

const HOW_TO_DIR = `${PATHS.E2E_RESOURCES_PATH}/how-to`;

// The pages, next to the docs images (same sideways path as DOCS_IMAGES_DIR); only on a machine that has the docs repo.
const DOCS_HOW_TO_DIR = path.resolve(DOCS_IMAGES_DIR, '..', '..', '..', 'content', 'docs', 'how-to');

const CONNECTION_NAME = 'Northwind';
const CONNECTION_FILE = 'db-northwind-sqlite\\.xml';

const HOW_TOS = [
  {
    page: 'generate-pdf-reports',
    reportName: 'Invoices',
    folder: 'invoices',
    burstFileName: '${InvoiceNumber}.pdf',
    tables: ['Orders', 'Order Details', 'Customers', 'Products', 'Shippers'],
    script: 'generate-pdf-reports/invoices-script.groovy',
    outputType: 'output.fop2pdf',
    templatePrompt: 'Write a FreeMarker template in XSL-FO',
    template: 'generate-pdf-reports/invoices-template.xsl',
    firstRow: { InvoiceNumber: 'INV-00001', CustomerName: 'Alfreds Futterkiste', Total: '168.40' },
    rowCount: 79,
    suffix: 'pdf',
    files: Array.from({ length: 79 }, (_, i) => `INV-${String(i + 1).padStart(5, '0')}.pdf`),
  },
  {
    page: 'generate-excel-reports',
    reportName: 'Sales Reports',
    folder: 'sales-reports',
    burstFileName: 'Sales-Report-${FirstName}-${LastName}.xlsx',
    tables: ['Employees', 'Orders', 'Order Details', 'Customers'],
    script: 'generate-excel-reports/sales-reports-script.groovy',
    outputType: 'output.xlsx',
    templatePrompt: 'Generate a complete, self-contained HTML document designed for conversion to an Excel spreadsheet',
    template: 'generate-excel-reports/sales-reports-template.html',
    firstRow: { FirstName: 'Nancy', LastName: 'Davolio', OrderCount: '28' },
    rowCount: 3,
    suffix: 'xlsx',
    files: ['Sales-Report-Andrew-Fuller.xlsx', 'Sales-Report-Janet-Leverling.xlsx', 'Sales-Report-Nancy-Davolio.xlsx'],
  },
];

type HowTo = (typeof HOW_TOS)[number];

const howToFile = (file: string): string => fs.readFileSync(path.resolve(HOW_TO_DIR, file), 'utf8');

const generatedFile = (name: string): string => {
  const found = jetpack.find(process.env.PORTABLE_EXECUTABLE_DIR, { matching: `output/**/${name}` });
  expect(found.length).toEqual(1);
  return found[0];
};

/** The text FOP writes on the page, from the PDF's compressed content streams. */
const pdfText = (file: string): string => {
  const pdf = fs.readFileSync(file);
  const texts: string[] = [];
  let from = 0;
  for (;;) {
    const start = pdf.indexOf('stream', from);
    if (start < 0) break;
    const dataStart = pdf[start + 6] === 0x0d ? start + 8 : start + 7;
    const end = pdf.indexOf('endstream', dataStart);
    if (end < 0) break;
    try {
      texts.push(zlib.inflateSync(pdf.subarray(dataStart, end)).toString('latin1'));
    } catch {
      // not a compressed stream (fonts, images): no page text in it
    }
    from = end + 9;
  }
  return texts.join('\n');
};

/** Shared strings, cell values and formulas of the workbook's first sheet. */
const xlsxContent = (file: string): { sheetName: string; strings: string[]; cells: Map<string, string> } => {
  const zip = new AdmZip(file);
  const sheetName = /<sheet name="([^"]+)"/.exec(zip.readAsText('xl/workbook.xml'))[1];
  const strings = [...zip.readAsText('xl/sharedStrings.xml').matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]);
  const cells = new Map<string, string>();
  // An empty styled cell is self-closing (<c r="D34" s="4"/>, the merged "Total" label's cells): read as ''
  for (const m of zip.readAsText('xl/worksheets/sheet1.xml').matchAll(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>(.*?)<\/c>)/g)) {
    const content = m[2] ?? '';
    const formula = /<f>(.*?)<\/f>/.exec(content);
    const value = /<v>(.*?)<\/v>/.exec(content);
    cells.set(m[1], formula ? `=${formula[1]}` : value ? value[1] : '');
  }
  return { sheetName, strings, cells };
};

/**
 * A new database connection to the Northwind SQLite sample (the first one, so the default one), as page step 1 does it:
 * Test Connection & Fetch Database Schema before Save, "Save now?" Yes, so its tables are there for "Hey AI" later.
 */
function createConnection(ft: FluentTester): FluentTester {
  ft = ft
    .gotoConnections()
    .waitOnElementToBecomeEnabled('#btnNewDropdown')
    .click('#btnNewDropdown')
    .waitOnElementToBecomeVisible('#btnNewDatabase')
    .click('#btnNewDatabase')
    .waitOnElementToBecomeVisible('#modalDbConnection')
    .waitOnElementToBecomeEnabled('#dbConnectionName');
  ft = ConnectionsTestHelper.fillNewDatabaseConnectionDetails(ft, CONNECTION_NAME, 'sqlite');
  return ft
    .waitOnElementToBecomeEnabled('#btnTestDbConnection')
    .click('#btnTestDbConnection')
    .confirmDialogShouldBeVisible()
    .waitOnElementToContainText(
      '#confirmDialog .modal-box',
      'The connection must be saved before being able to test it. Save now?',
    )
    .clickYesDoThis()
    .waitOnToastToBecomeVisible('success', 'Successfully connected to the database', Constants.DELAY_HUNDRED_SECONDS)
    .click('#tab-btn-databaseSchemaTab')
    .waitOnElementToBecomeVisible('#databaseSchemaPicklistContainer')
    .waitOnElementToBecomeEnabled('#btnOKConfirmationDbConnectionModal')
    .click('#btnOKConfirmationDbConnectionModal')
    .waitOnElementToBecomeInvisible('#btnOKConfirmationDbConnectionModal')
    .waitOnElementToBecomeVisible(`#${CONNECTION_FILE}`)
    .elementShouldContainText(`#${CONNECTION_FILE} td:first-child`, CONNECTION_NAME);
}

/** A new report, with its output file name. */
function createReport(ft: FluentTester, howTo: HowTo): FluentTester {
  return ConfTemplatesTestHelper.createNewTemplate(ft, howTo.reportName, 'mailMerge')
    .setValue('#burstFileName', howTo.burstFileName)
    .sleep(3 * Constants.DELAY_ONE_SECOND);
}

/** Data source: a script on the Northwind connection; "Hey AI" prompts for it, the reader pastes the script. */
function configureDataSource(ft: FluentTester, howTo: HowTo): FluentTester {
  ft = ft
    .click('#leftMenuReportingSettings')
    .waitOnElementToBecomeVisible('#dsTypes')
    .dropDownSelectOptionHavingValue('#dsTypes', 'ds.scriptfile')
    .waitOnElementToBecomeVisible('#groovyScriptEditor')
    .waitOnElementToContainText('#databaseConnection', `${CONNECTION_NAME} (default)`);

  // Hey AI, Help Me With This Groovy Script: it opens on the tables step 1 fetched; picked, they become the prompt
  ft = ft
    .waitOnElementToBecomeEnabled('#btnHelpWithScriptAI')
    .click('#btnHelpWithScriptAI')
    .waitOnElementToBecomeVisible('#databaseSchemaPicklistContainer')
    .waitOnElementToBecomeVisible('#btnGenerateWithAIDbSchema')
    .elementShouldBeDisabled('#btnGenerateWithAIDbSchema');
  for (const table of howTo.tables) {
    ft = ft.click(`[id="treeNode${table.toLowerCase()}sourceTreedatabaseSchemaPicklist"]`);
  }
  ft = ft
    .click('#btnMoveToTargetdatabaseSchemaPicklist')
    .waitOnElementToBecomeInvisible('#chooseTableLabelDbSchema')
    .waitOnElementToBecomeEnabled('#btnGenerateWithAIDbSchema')
    .click('#btnGenerateWithAIDbSchema')
    .waitOnElementToBecomeVisible('#btnCopyPromptText')
    .click('#btnCopyPromptText')
    .waitOnConfirmDialogToBecomeVisible()
    .click('.dburst-button-question-confirm:visible')
    .waitOnConfirmDialogToBecomeInvisible()
    .clipboardShouldContainText('You are an expert Groovy Developer')
    .clipboardShouldContainText("[INSERT USER'S NATURAL LANGUAGE QUESTION OR INSTRUCTION");
  for (const table of howTo.tables) {
    ft = ft.clipboardShouldContainText(`"tableName": "${table}"`);
  }
  ft = ft
    .click('#btnCloseAiCopilotModal')
    .waitOnElementToBecomeInvisible('#btnCopyPromptText')
    .click('#btnCloseDbConnectionModal');

  // "OK, AI gave me the script I need, I paste it here", then the data it gives
  return ft
    .setCodeJarContentSingleShot('#groovyScriptEditor', howToFile(howTo.script))
    .sleep(3 * Constants.DELAY_ONE_SECOND)
    .click('#btnTestScript')
    .infoDialogShouldBeVisible()
    .clickOkOnInfoDialog()
    .click('#btnClearLogs')
    .confirmDialogShouldBeVisible()
    .clickYesDoThis()
    .waitOnElementToBecomeDisabled('#btnClearLogs')
    .waitOnElementToBecomeVisible('#btnGreatNoErrorsNoWarnings')
    .click('#btnTestScript')
    .confirmDialogShouldBeVisible()
    .clickYesDoThis()
    .click('#tab-btn-reportingTabulatorTab')
    .waitOnTabulatorToBecomeVisible()
    .waitOnTabulatorToHaveData()
    .waitOnElementToBecomeVisible(`p:has-text("Total Rows: ${howTo.rowCount}"):visible`);
}

/** Template: the output type; "Hey AI" prompts for the template, the reader pastes it. */
function configureTemplate(ft: FluentTester, howTo: HowTo): FluentTester {
  return ft
    .click('#tab-btn-reportingTemplateOutputTab')
    .waitOnElementToBecomeVisible('#reportOutputType')
    .dropDownSelectOptionHavingValue('#reportOutputType', howTo.outputType)
    .waitOnElementToBecomeVisible('#codeJarHtmlTemplateEditor')
    .sleep(3 * Constants.DELAY_ONE_SECOND)
    .waitOnElementToBecomeEnabled('#btnAskAiForHelpOutput')
    .click('#btnAskAiForHelpOutput')
    .waitOnElementToBecomeVisible('#btnCopyPromptText')
    .click('#btnCopyPromptText')
    .waitOnConfirmDialogToBecomeVisible()
    .click('.dburst-button-question-confirm:visible')
    .waitOnConfirmDialogToBecomeInvisible()
    .clipboardShouldContainText(howTo.templatePrompt)
    .clipboardShouldContainText("[INSERT USER'S NATURAL LANGUAGE DESCRIPTION OF THE REPORT HERE]")
    .click('#btnCloseAiCopilotModal')
    .waitOnElementToBecomeInvisible('#btnCopyPromptText')
    .setCodeJarContentSingleShot('#codeJarHtmlTemplateEditor', howToFile(howTo.template))
    .sleep(3 * Constants.DELAY_ONE_SECOND);
}

/** Processing, Generate Reports: pick the report, Burst, and the files are there by name. */
function generate(ft: FluentTester, howTo: HowTo): FluentTester {
  return ft
    .gotoReportGenerationScreen()
    .click('#selectMailMergeClassicReport')
    .waitOnElementToBecomeVisible(`span.ng-option-label:has-text("${howTo.reportName} (input Script File)")`)
    .click(`span.ng-option-label:has-text("${howTo.reportName} (input Script File)")`)
    .clearLogs()
    .click('#btnGenerateReports')
    .clickYesDoThis()
    .waitOnProcessingToStart(Constants.CHECK_PROCESSING_JAVA)
    .waitOnProcessingToFinish(Constants.CHECK_PROCESSING_LOGS)
    .processingShouldHaveGeneratedOutputFiles(howTo.files, howTo.suffix)
    .appStatusShouldBeGreatNoErrorsNoWarnings();
}

/** The report and the connection go, the report's template folder with them. */
function cleanUp(ft: FluentTester, howTo: HowTo): FluentTester {
  ft = ConfTemplatesTestHelper.deleteTemplate(ft, howTo.folder);
  return ConnectionsTestHelper.deleteAndAssertDatabaseConnection(ft, CONNECTION_FILE, 'sqlite');
}

const templateFolderExists = (howTo: HowTo): boolean =>
  fs.existsSync(path.resolve(process.env.PORTABLE_EXECUTABLE_DIR, 'templates', 'reports', howTo.folder));

test.describe('DataPallas - How-To pages, done for real', async () => {

  FluentTester.setGlobalClickWaitMs(Constants.DELAY_ONE_SECOND);

  electronBeforeAfterAllTest(
    'Generate PDF Reports: one invoice per Northwind order, named by its invoice number (Apache FOP)',
    async ({ beforeAfterEach: firstPage }) => {
      test.setTimeout(Constants.DELAY_FIVE_HUNDRED_SECONDS);
      const howTo = HOW_TOS[0];

      let ft = new FluentTester(firstPage);
      ft = createConnection(ft);
      ft = createReport(ft, howTo);
      ft = configureDataSource(ft, howTo);
      ft = ft
        .tabulatorCellShouldHaveText(0, 'InvoiceNumber', 'INV-00001')
        .tabulatorCellShouldHaveText(0, 'CustomerName', 'Alfreds Futterkiste')
        .tabulatorCellShouldHaveText(0, 'Total', '168.40');
      ft = configureTemplate(ft, howTo);
      ft = generate(ft, howTo);
      await ft;

      // INV-00001: Alfreds Futterkiste, 2 lines, 143.30 + 25.10 freight = 168.40, due 30 days after 15 Mar 2024
      const invoice = pdfText(generatedFile('INV-00001.pdf'));
      for (const text of ['(INV-00001)', '(Alfreds Futterkiste)', '(Attn: Maria Anders)', '(15 Mar 2024)', '(14 Apr 2024)',
        '(Boston Crab Meat)', '(Chai)', '(5%)', '(143.30)', '(Freight \\(Speedy Express\\))', '(25.10)', '(168.40)']) {
        expect(invoice).toContain(text);
      }
      const lastInvoice = pdfText(generatedFile('INV-00079.pdf'));
      for (const text of ['(INV-00079)', '(Ottilies K', '(582.98)', '(57.13)', '(640.11)']) {
        expect(lastInvoice).toContain(text);
      }

      ft = new FluentTester(firstPage);
      ft = cleanUp(ft, howTo);
      await ft;
      expect(templateFolderExists(howTo)).toBeFalsy();
    },
  );

  electronBeforeAfterAllTest(
    'Generate Excel Reports: one sales report workbook per salesperson, with real numbers, dates and a SUM total',
    async ({ beforeAfterEach: firstPage }) => {
      test.setTimeout(Constants.DELAY_FIVE_HUNDRED_SECONDS);
      const howTo = HOW_TOS[1];

      let ft = new FluentTester(firstPage);
      ft = createConnection(ft);
      ft = createReport(ft, howTo);
      ft = configureDataSource(ft, howTo);
      ft = ft
        .tabulatorCellShouldHaveText(0, 'FirstName', 'Nancy')
        .tabulatorCellShouldHaveText(0, 'LastName', 'Davolio')
        .tabulatorCellShouldHaveText(0, 'OrderCount', '28');
      ft = configureTemplate(ft, howTo);
      ft = generate(ft, howTo);
      await ft;

      // Nancy Davolio: 28 orders in rows 6-33, the first INV-00008 on 2022-12-05 (Excel day 44900), the Total a SUM
      const nancy = xlsxContent(generatedFile('Sales-Report-Nancy-Davolio.xlsx'));
      expect(nancy.sheetName).toEqual('Sales Report');
      for (const text of ['Sales Report', 'Nancy Davolio, Sales Representative', '28 orders, 2022-12-05 to 2024-06-10',
        'Invoice No.', 'Sales (USD)', 'INV-00008', 'Alfreds Futterkiste', 'Total']) {
        expect(nancy.strings).toContain(text);
      }
      expect(Number(nancy.cells.get('B6'))).toEqual(44900);
      expect(Number(nancy.cells.get('E6'))).toEqual(90.15);
      expect(nancy.cells.get('E34')).toEqual('=SUM(E6:E33)');

      const andrew = xlsxContent(generatedFile('Sales-Report-Andrew-Fuller.xlsx'));
      expect(andrew.strings).toContain('24 orders, 2022-12-12 to 2024-05-19');
      expect(andrew.cells.get('E30')).toEqual('=SUM(E6:E29)');

      ft = new FluentTester(firstPage);
      ft = cleanUp(ft, howTo);
      await ft;
      expect(templateFolderExists(howTo)).toBeFalsy();
    },
  );

  // The pages show the script and the template verbatim; on a machine with the docs repo, they must be these files.
  test('the How-To pages show the same script and template this spec runs', async () => {
    test.skip(!fs.existsSync(DOCS_HOW_TO_DIR), `no docs repo at ${DOCS_HOW_TO_DIR}`);
    for (const howTo of HOW_TOS) {
      const page = fs.readFileSync(path.resolve(DOCS_HOW_TO_DIR, `${howTo.page}.mdx`), 'utf8');
      for (const file of [howTo.script, howTo.template]) {
        expect(page, `${howTo.page}.mdx shows ${file}`).toContain(howToFile(file).trim());
      }
    }
  });
});
