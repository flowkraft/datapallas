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
import { ConfigurationTestHelper } from '../../helpers/areas/configuration-test-helper';
import { ConnectionsTestHelper } from '../../helpers/areas/connections-test-helper';

// The docs' How-To pages "Generate PDF Reports" and "Generate Excel Reports", step by step, as a reader does them:
// a connection to the Northwind SQLite sample, a new report, a Groovy script as its data source, a template,
// then Generate. The script and the template are the files under e2e/_resources/how-to, which the pages show
// verbatim for copy and paste, so a reader who follows a page gets the files this spec checks.
// "Hey AI, Help Me ..." is opened and its prompt checked, the way the pages show it; no AI is called.
//
// The pages "Generate PDF Reports Ad-hoc" and "Generate Excel Reports Ad-hoc": Make a Copy of sample 24, paste the
// AI's answer to the page's prompt (the files under e2e/_resources/how-to/<page>), one document from the form, then,
// with type 'loop-multiple-rows' added, one per CSV row; then step 7, each one emailed to its row's email address,
// into the built-in test email server (as in the Quality Assurance tests: nothing leaves the machine). The prompt
// embeds sample 24's three files as the example.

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

const SAMPLE_24 = 'GENERATE-ADHOC-MULTIPLE-INVOICES-SCRIPT2PDF';
const SAMPLE_24_DIR = path.resolve(PATHS.E2E_ASSEMBLY_EXTERNAL_RESOURCES_FOLDER_PATH, 'db-template', 'config', 'samples',
  'g-scr2pdf-many-invo');
const SAMPLE_24_FILES = ['g-scr2pdf-many-invo-report-parameters-spec.groovy', 'g-scr2pdf-many-invo-script.groovy',
  'g-scr2pdf-many-invo-template.xsl'];

const AI_HOW_TOS = [
  {
    page: 'generate-pdf-reports-adhoc',
    reportName: 'Electricity Bills',
    folder: 'electricity-bills',
    sampleFileName: '${InvoiceNumber}.pdf',
    burstFileName: '${BillNumber}.pdf',
    outputType: 'output.fop2pdf',
    formInput: { id: 'CustomerName', value: 'Daniel Hughes' },
    formFile: 'EB-2026-11-0001.pdf',
    emailTo: '${CustomerEmail}', // as sample 24's, so the copy's To is already right
    rowFiles: ['EB-2026-12-0001.pdf', 'EB-2026-12-0002.pdf', 'EB-2026-12-0003.pdf'],
    // step 7, one email per CSV row: [To, Subject, the message's greeting, the attached file]
    emails: [
      ['emma.clarke@example.com', 'Your electricity bill EB-2026-12-0001 from Lumen Valley Energy', 'Dear Emma Clarke,', 'EB-2026-12-0001.pdf'],
      ['oliver.grant@example.com', 'Your electricity bill EB-2026-12-0002 from Lumen Valley Energy', 'Dear Oliver Grant,', 'EB-2026-12-0002.pdf'],
      ['sofia.patel@example.com', 'Your electricity bill EB-2026-12-0003 from Lumen Valley Energy', 'Dear Sofia Patel,', 'EB-2026-12-0003.pdf'],
    ],
    suffix: 'pdf',
  },
  {
    page: 'generate-excel-reports-adhoc',
    reportName: 'Payslips',
    folder: 'payslips',
    sampleFileName: '${InvoiceNumber}.pdf',
    burstFileName: 'Payslip-${EmployeeId}-${PayMonth}.xlsx',
    outputType: 'output.xlsx',
    formInput: { id: 'EmployeeName', value: 'Laura Bennett' },
    formFile: 'Payslip-E1001-2026-12.xlsx',
    emailTo: '${EmployeeEmail}',
    rowFiles: ['Payslip-E1001-2026-12.xlsx', 'Payslip-E1002-2026-12.xlsx', 'Payslip-E1003-2026-12.xlsx'],
    // step 7, one email per CSV row: [To, Subject, the message's greeting, the attached file]
    emails: [
      ['anna.keller@example.com', 'Your payslip for December 2026', 'Dear Anna Keller,', 'Payslip-E1001-2026-12.xlsx'],
      ['ben.ortiz@example.com', 'Your payslip for December 2026', 'Dear Ben Ortiz,', 'Payslip-E1002-2026-12.xlsx'],
      ['chloe.martin@example.com', 'Your payslip for December 2026', 'Dear Chloe Martin,', 'Payslip-E1003-2026-12.xlsx'],
    ],
    suffix: 'xlsx',
  },
];

type AiHowTo = (typeof AI_HOW_TOS)[number];

const howToFile = (file: string): string => fs.readFileSync(path.resolve(HOW_TO_DIR, file), 'utf8');

/** One of an AI page's files: the prompt, the answer's spec, script and template, the CSV rows, the email's subject
 *  and message (step 7). */
const aiHowToFile = (
  howTo: AiHowTo,
  part: 'prompt' | 'spec' | 'script' | 'template' | 'rows' | 'emailSubject' | 'emailMessage',
): string => {
  const names = {
    prompt: 'ai-customization-prompt.txt',
    spec: `${howTo.folder}-report-parameters-spec.groovy`,
    script: `${howTo.folder}-script.groovy`,
    template: `${howTo.folder}-template.${howTo.suffix === 'pdf' ? 'xsl' : 'html'}`,
    rows: `${howTo.folder}-rows.csv`,
    emailSubject: `${howTo.folder}-email-subject.txt`,
    emailMessage: `${howTo.folder}-email-message.txt`,
  };
  return howToFile(`${howTo.page}/${names[part]}`);
};

/** The spec as the page's step "add one line" makes it: type 'loop-multiple-rows' first in reportParameters. */
const withLoopMultipleRows = (spec: string): string => {
  const looping = spec.replace('reportParameters {\n', "reportParameters {\n    type 'loop-multiple-rows'\n");
  expect(looping).not.toEqual(spec);
  return looping;
};

const generatedFile = (name: string): string => {
  const found = jetpack.find(process.env.PORTABLE_EXECUTABLE_DIR, { matching: `output/**/${name}` });
  expect(found.length).toEqual(1);
  return found[0];
};

/** The form's files checked, out of the way: the rows run is checked on its own files (Generate checks all of output/). */
const emptyTheOutputFolder = (): void => {
  jetpack.dir(path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'output'), { empty: true });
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

const templateFolderExists = (howTo: { folder: string }): boolean =>
  fs.existsSync(path.resolve(process.env.PORTABLE_EXECUTABLE_DIR, 'templates', 'reports', howTo.folder));

/** Samples, sample 24, Make a Copy under the page's name: a report of its own that already works, opened. */
function makeACopyOfSample24(ft: FluentTester, howTo: AiHowTo): FluentTester {
  return ft
    .click('#leftMenuSamples')
    .scrollIntoViewIfNeeded(`#tr${SAMPLE_24}`)
    .click(`#btnSampleMakeACopy${SAMPLE_24}`)
    .waitOnElementToBecomeVisible('#sampleCopyName')
    // exact values: the contains check reads its text as a regex, where ( ) $ { } . are not literal
    .inputShouldHaveValue('#sampleCopyName', 'Ad-hoc Multiple Invoices (copy)')
    .setValue('#sampleCopyName', howTo.reportName)
    .waitOnElementToContainText('#sampleCopyFolder', `/config/reports/${howTo.folder}/settings.xml`)
    .waitOnElementToBecomeEnabled('#btnSampleMakeACopyConfirm')
    .click('#btnSampleMakeACopyConfirm')
    .waitOnElementToBecomeVisible('#burstFileName')
    .inputShouldHaveValue('#burstFileName', howTo.sampleFileName);
}

/** Report Parameters, the tab next to the script, with the spec pasted. */
function setParametersSpec(ft: FluentTester, spec: string): FluentTester {
  return ft
    .waitOnElementToBecomeEnabled('#tab-btn-tabScriptReportParameters')
    .click('#tab-btn-tabScriptReportParameters')
    .waitOnElementToBecomeVisible('#paramsSpecEditor')
    .setCodeJarContentSingleShot('#paramsSpecEditor', spec)
    .sleep(3 * Constants.DELAY_ONE_SECOND);
}

/** The AI's answer pasted, its three blocks into the three editors (Excel: the output type first), then the file name. */
function pasteTheAnswer(ft: FluentTester, howTo: AiHowTo): FluentTester {
  ft = ft
    .click('#leftMenuReportingSettings')
    .waitOnElementToBecomeVisible('#dsTypes')
    .waitOnElementToBecomeVisible('#groovyScriptEditor');
  ft = setParametersSpec(ft, aiHowToFile(howTo, 'spec'));
  ft = ft
    .click('#tab-btn-tabScriptCode')
    .waitOnElementToBecomeVisible('#groovyScriptEditor')
    .setCodeJarContentSingleShot('#groovyScriptEditor', aiHowToFile(howTo, 'script'))
    .sleep(3 * Constants.DELAY_ONE_SECOND)
    .click('#tab-btn-reportingTemplateOutputTab')
    .waitOnElementToBecomeVisible('#reportOutputType');
  if (howTo.outputType !== 'output.fop2pdf') {
    ft = ft.dropDownSelectOptionHavingValue('#reportOutputType', howTo.outputType);
  }
  return ft
    .waitOnElementToBecomeVisible('#codeJarHtmlTemplateEditor')
    .sleep(3 * Constants.DELAY_ONE_SECOND)
    .setCodeJarContentSingleShot('#codeJarHtmlTemplateEditor', aiHowToFile(howTo, 'template'))
    .sleep(3 * Constants.DELAY_ONE_SECOND)
    .click('#leftMenuGeneralSettings')
    .waitOnElementToBecomeVisible('#burstFileName')
    // the copy's file name follows the output type picked (Excel: ${InvoiceNumber}.pdf became .xlsx)
    .inputShouldHaveValue('#burstFileName', howTo.sampleFileName.replace(/\.pdf$/, `.${howTo.suffix}`))
    .setValue('#burstFileName', howTo.burstFileName)
    .sleep(3 * Constants.DELAY_ONE_SECOND)
    .inputShouldHaveValue('#burstFileName', howTo.burstFileName);
}

/** Processing, Generate Reports, the report picked. */
function pickTheReport(ft: FluentTester, howTo: AiHowTo): FluentTester {
  return ft
    .gotoReportGenerationScreen()
    .click('#selectMailMergeClassicReport')
    .waitOnElementToBecomeVisible(`span.ng-option-label:has-text("${howTo.reportName} (input Script File)")`)
    .click(`span.ng-option-label:has-text("${howTo.reportName} (input Script File)")`);
}

/** Generate, and the files are there by name. */
function generateThem(ft: FluentTester, howTo: AiHowTo, files: string[]): FluentTester {
  return ft
    .waitOnElementToBecomeEnabled('#btnGenerateReports')
    .click('#btnGenerateReports')
    .clickYesDoThis()
    .waitOnProcessingToStart(Constants.CHECK_PROCESSING_JAVA)
    .waitOnProcessingToFinish(Constants.CHECK_PROCESSING_LOGS)
    .processingShouldHaveGeneratedOutputFiles(files, howTo.suffix)
    .appStatusShouldBeGreatNoErrorsNoWarnings();
}

/** Without type 'loop-multiple-rows': a form with the defaults, one value typed in, one document. */
function generateFromTheForm(ft: FluentTester, howTo: AiHowTo): FluentTester {
  ft = pickTheReport(ft, howTo)
    .waitOnElementToBecomeVisible(`#${howTo.formInput.id}`)
    .elementShouldNotBeVisible('#paramRowsEditor')
    .setValue(`#${howTo.formInput.id}`, howTo.formInput.value);
  return generateThem(ft, howTo, [howTo.formFile]);
}

/** With type 'loop-multiple-rows' added: the rows box, its header and one row of defaults; the CSV rows, one each. */
function generateFromRows(ft: FluentTester, howTo: AiHowTo): FluentTester {
  const rows = aiHowToFile(howTo, 'rows').trim();
  ft = ConfigurationTestHelper.loadConfiguration(ft, howTo.folder)
    .waitOnElementToBecomeVisible('#leftMenuReportingSettings')
    .waitOnElementToBecomeEnabled('#leftMenuReportingSettings')
    .sleep(3 * Constants.DELAY_ONE_SECOND)
    .click('#leftMenuReportingSettings')
    .waitOnElementToBecomeVisible('#dsTypes');
  ft = setParametersSpec(ft, withLoopMultipleRows(aiHowToFile(howTo, 'spec')));
  ft = pickTheReport(ft, howTo)
    .waitOnElementToBecomeVisible('#paramRowsEditor')
    .inputValueShouldContainText('#paramRowsEditor', rows.split('\n')[0])
    .waitOnElementToContainText('#paramRowsCount', '1 document')
    .setValue('#paramRowsEditor', rows)
    .waitOnElementToContainText('#paramRowsCount', `${howTo.rowFiles.length} documents`)
    // the form's run wrote its log lines: Generate starts only on empty logs (as in reporting.spec)
    .clearLogs();
  return generateThem(ft, howTo, howTo.rowFiles);
}

/** Step 7: Report Distribution on for the copy (a copy of sample 24 starts with it off), Send documents by Email, the
 *  email server, then the Email Message: To the row's email field, the page's subject and message. The server is the
 *  built-in test email server (localhost:1025), as in the Quality Assurance tests: it keeps every email, none leaves
 *  the machine. */
function turnOnEmail(ft: FluentTester, howTo: AiHowTo): FluentTester {
  return ft
    .gotoStartScreen()
    .gotoConfigurationReports()
    .clickAndSelectTableRow(`#${howTo.folder}_${PATHS.SETTINGS_CONFIG_FILE}`)
    .waitOnElementToBecomeEnabled('#btnEdit')
    .click('#btnEdit')
    .waitOnElementToBecomeVisible('#btnCapReportDistribution')
    .elementCheckBoxShouldNotBeSelected('#btnCapReportDistribution')
    .click('#btnCapReportDistribution')
    .clickYesDoThis() // Save & Continue Configuration
    .waitOnElementToBecomeVisible('#burstFileName')
    .waitOnElementToBecomeVisible('#leftMenuEnableDisableDistribution')
    .click('#leftMenuEnableDisableDistribution')
    .waitOnElementToBecomeVisible('#btnSendDocumentsEmail')
    .elementCheckBoxShouldNotBeSelected('#btnSendDocumentsEmail')
    .click('#btnSendDocumentsEmail')
    .click('#leftMenuEmailSettings')
    .waitOnElementToBecomeVisible('#btnUseExistingEmailConnection')
    .elementCheckBoxShouldBeSelected('#btnUseExistingEmailConnection')
    .click('#btnUseExistingEmailConnection') // this report's own server
    .waitOnElementToBecomeVisible('#emailServerHost')
    .setValue('#emailServerHost', 'localhost')
    .setValue('#smtpPort', '1025')
    .click('#tab-btn-emailMessageTab')
    .waitOnElementToBecomeVisible('#emailToAddress')
    .inputShouldHaveValue('#emailToAddress', '${CustomerEmail}') // sample 24's email, still in the copy
    .setValue('#emailToAddress', howTo.emailTo)
    .setValue('#emailSubject', aiHowToFile(howTo, 'emailSubject').trim())
    .elementShouldBeVisible('#wysiwygEmailMessage')
    .setQuillContent('#wysiwygEmailMessage', aiHowToFile(howTo, 'emailMessage').trim())
    .sleep(3 * Constants.DELAY_ONE_SECOND);
}

/** The built-in test email server, started where the Quality Assurance tests start it (Random first: in Test All
 *  mode its button stays disabled). */
function startTheTestEmailServer(ft: FluentTester): FluentTester {
  return ft
    .gotoBurstScreen()
    .click('#leftMenuQualityAssurance')
    .appShouldBeReadyToRunNewJobs()
    .appStatusShouldBeGreatNoErrorsNoWarnings()
    .click('#testTokensRandom')
    .waitOnElementToBecomeEnabled('#startTestEmailServer')
    .click('#startTestEmailServer')
    .clickYesDoThis()
    .waitOnElementToBecomeVisible('#stopTestEmailServer', Constants.DELAY_FIVE_THOUSANDS_SECONDS)
    .waitOnProcessingToFinish(Constants.CHECK_PROCESSING_STATUS_BAR);
}

function stopTheTestEmailServer(ft: FluentTester): FluentTester {
  return ft
    .gotoBurstScreen()
    .click('#leftMenuQualityAssurance')
    .click('#stopTestEmailServer')
    .clickYesDoThis()
    .waitOnElementToBecomeVisible('#startTestEmailServer', Constants.DELAY_FIVE_THOUSANDS_SECONDS);
}

/** Step 7's run: the same CSV rows, Generate: the files again, and now each one emailed. */
function generateTheRowsAgain(ft: FluentTester, howTo: AiHowTo): FluentTester {
  ft = pickTheReport(ft, howTo)
    .waitOnElementToBecomeVisible('#paramRowsEditor')
    .setValue('#paramRowsEditor', aiHowToFile(howTo, 'rows').trim())
    .waitOnElementToContainText('#paramRowsCount', `${howTo.rowFiles.length} documents`)
    .clearLogs();
  return generateThem(ft, howTo, howTo.rowFiles);
}

/** A MIME header's encoded words (=?UTF-8?Q?...?= / ?B?) as text; a plain-ASCII header passes through. */
const decodeMimeHeader = (s: string): string =>
  s.replace(/=\?[^?]+\?([QqBb])\?([^?]*)\?=(?:\s+(?==\?))?/g, (_m, enc: string, text: string) =>
    enc.toUpperCase() === 'B'
      ? Buffer.from(text, 'base64').toString('utf8')
      : Buffer.from(text.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (_x, hex: string) =>
        String.fromCharCode(parseInt(hex, 16))), 'binary').toString('utf8'));

/** What an email says: its raw body with quoted-printable undone, plus its base64 parts decoded. */
const emailText = (raw: string): string => {
  const unquoted = raw.replace(/=\r?\n/g, '').replace(/(?:=[0-9A-Fa-f]{2})+/g, (m) =>
    Buffer.from(m.replace(/=/g, ''), 'hex').toString('utf8'));
  const parts = [unquoted];
  const base64 = /Content-Transfer-Encoding: base64\r?\n(?:[^\r\n]+\r?\n)*\r?\n([A-Za-z0-9+/=\r\n]+)/gi;
  for (let m = base64.exec(raw); m; m = base64.exec(raw)) {
    parts.push(Buffer.from(m[1].replace(/\s+/g, ''), 'base64').toString('utf8'));
  }
  return parts.join('\n');
};

/** Step 7's proof, in the test email server: one email per CSV row, To the row's email address, the page's subject
 *  and message filled in with the row's values, the row's file attached. */
async function emailsShouldHaveGone(howTo: AiHowTo): Promise<void> {
  let messages = { total: 0, items: [] as any[] };
  for (let i = 0; i < 30; i++) {
    const res = await fetch('http://localhost:8025/api/v2/messages');
    expect(res.status).toBe(200);
    messages = await res.json();
    if (messages.total >= howTo.emails.length) break;
    await new Promise((resolve) => setTimeout(resolve, Constants.DELAY_ONE_SECOND));
  }
  expect(messages.total).toBe(howTo.emails.length);
  const sent = messages.items.map((item) => ({
    to: `${item.To[0].Mailbox}@${item.To[0].Domain}`,
    subject: decodeMimeHeader(item.Content?.Headers?.Subject?.[0] ?? ''),
    raw: (item.Content?.Body ?? '') as string,
  }));
  expect(sent.map((email) => email.to).sort()).toEqual(howTo.emails.map(([to]) => to).sort());
  for (const [to, subject, greeting, file] of howTo.emails) {
    const email = sent.find((one) => one.to === to)!;
    expect(email.subject).toEqual(subject);
    expect(emailText(email.raw)).toContain(greeting);
    expect(email.raw).not.toContain('${'); // every variable filled in
    expect(emailText(email.raw)).not.toContain('Please find attached invoice'); // nothing left of sample 24's message
    expect(email.raw).toMatch(/Content-Disposition: attachment/i);
    expect(email.raw).toContain(file);
  }
}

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

  electronBeforeAfterAllTest(
    'Generate PDF Reports Ad-hoc: a copy of sample 24 makes electricity bills, one from the form, three from CSV rows, each emailed',
    async ({ beforeAfterEach: firstPage }) => {
      test.setTimeout(Constants.DELAY_FIVE_HUNDRED_SECONDS);
      const howTo = AI_HOW_TOS[0];

      let ft = new FluentTester(firstPage);
      ft = makeACopyOfSample24(ft, howTo);
      ft = pasteTheAnswer(ft, howTo);
      ft = generateFromTheForm(ft, howTo);
      await ft;

      // The form's bill: its defaults and the name typed in. 351 kWh x 0.24 = 84.24, 30 days x 0.53 = 15.90,
      // VAT 5% of 100.14 = 5.01, 105.15 due 14 days after 2 Dec 2026 (the £ amounts are FOP's \243 escapes)
      const bill = pdfText(generatedFile(howTo.formFile));
      for (const text of ['(Lumen Valley Energy)', '(Electricity bill)', '(EB-2026-11-0001)', '(Daniel Hughes)',
        '(14 Larch Avenue, Leeds LS6 2QF)', '(1 Nov 2026 to 30 Nov 2026)', '(351 kWh)', '(16 Dec 2026)',
        '84.24)', '15.90)', '100.14)', '5.01)', '105.15)']) {
        expect(bill).toContain(text);
      }

      emptyTheOutputFolder();
      ft = new FluentTester(firstPage);
      ft = generateFromRows(ft, howTo);
      await ft;

      // One bill per row: Emma Clarke 437 kWh, 104.88 + 16.43 + VAT 6.07 = 127.38; Sofia Patel 585 kWh, 164.67
      const first = pdfText(generatedFile('EB-2026-12-0001.pdf'));
      for (const text of ['(EB-2026-12-0001)', '(Emma Clarke)', '(437 kWh)', '(1 Dec 2026 to 31 Dec 2026)', '127.38)']) {
        expect(first).toContain(text);
      }
      const third = pdfText(generatedFile('EB-2026-12-0003.pdf'));
      for (const text of ['(EB-2026-12-0003)', '(Sofia Patel)', '(585 kWh)', '(18 Jan 2027)', '164.67)']) {
        expect(third).toContain(text);
      }

      // Step 7: the same rows, each document emailed to its row's email address, into the test email server
      emptyTheOutputFolder();
      ft = new FluentTester(firstPage);
      ft = turnOnEmail(ft, howTo);
      ft = startTheTestEmailServer(ft);
      ft = generateTheRowsAgain(ft, howTo);
      await ft;
      await emailsShouldHaveGone(howTo);

      ft = new FluentTester(firstPage);
      ft = stopTheTestEmailServer(ft);
      ft = ConfTemplatesTestHelper.deleteTemplate(ft, howTo.folder);
      await ft;
      expect(templateFolderExists(howTo)).toBeFalsy();
    },
  );

  electronBeforeAfterAllTest(
    'Generate Excel Reports Ad-hoc: a copy of sample 24 makes payslips with SUM formulas, one from the form, three from CSV rows, each emailed',
    async ({ beforeAfterEach: firstPage }) => {
      test.setTimeout(Constants.DELAY_FIVE_HUNDRED_SECONDS);
      const howTo = AI_HOW_TOS[1];

      let ft = new FluentTester(firstPage);
      ft = makeACopyOfSample24(ft, howTo);
      ft = pasteTheAnswer(ft, howTo);
      ft = generateFromTheForm(ft, howTo);
      await ft;

      // The form's payslip: its defaults and the name typed in. Overtime 6 x 45 = 270, gross 5,920: income tax 22%
      // and pension 5% of it as negative amounts; gross, total deductions and net pay are SUM formulas
      const payslip = xlsxContent(generatedFile(howTo.formFile));
      expect(payslip.sheetName).toEqual('Payslip');
      for (const text of ['Payslip, December 2026', 'Northwind Traders', 'Laura Bennett', 'E1001', 'Senior Accountant',
        'Finance', 'Earnings', 'Deductions', 'Gross pay', 'Total deductions', 'Net pay']) {
        expect(payslip.strings).toContain(text);
      }
      expect(Number(payslip.cells.get('D6'))).toEqual(46387); // the pay date, 2026-12-31, a date cell
      expect(Number(payslip.cells.get('D9'))).toEqual(5250);
      expect(Number(payslip.cells.get('D10'))).toEqual(270);
      expect(Number(payslip.cells.get('D11'))).toEqual(400);
      expect(Number(payslip.cells.get('B14'))).toEqual(0.22); // shown as 22%
      expect(Number(payslip.cells.get('D14'))).toEqual(-1302.4);
      expect(Number(payslip.cells.get('D15'))).toEqual(-296);
      expect(Number(payslip.cells.get('D16'))).toEqual(-180);
      expect(payslip.cells.get('D18')).toEqual('=SUM(D9:D11)');
      expect(payslip.cells.get('D19')).toEqual('=SUM(D14:D16)');
      expect(payslip.cells.get('D20')).toEqual('=SUM(D18:D19)');

      emptyTheOutputFolder();
      ft = new FluentTester(firstPage);
      ft = generateFromRows(ft, howTo);
      await ft;

      // One payslip per row: Ben Ortiz 14.5 h x 32 = 464 overtime, 18% of 3,864 = 695.52 income tax
      const ben = xlsxContent(generatedFile('Payslip-E1002-2026-12.xlsx'));
      for (const text of ['Ben Ortiz', 'E1002', 'Shift Supervisor', 'Warehouse']) {
        expect(ben.strings).toContain(text);
      }
      expect(Number(ben.cells.get('B10'))).toEqual(14.5);
      expect(Number(ben.cells.get('D10'))).toEqual(464);
      expect(Number(ben.cells.get('D14'))).toEqual(-695.52);
      expect(ben.cells.get('D20')).toEqual('=SUM(D18:D19)');
      const anna = xlsxContent(generatedFile('Payslip-E1001-2026-12.xlsx'));
      expect(anna.strings).toContain('Anna Keller');

      // Step 7: the same rows, each document emailed to its row's email address, into the test email server
      emptyTheOutputFolder();
      ft = new FluentTester(firstPage);
      ft = turnOnEmail(ft, howTo);
      ft = startTheTestEmailServer(ft);
      ft = generateTheRowsAgain(ft, howTo);
      await ft;
      await emailsShouldHaveGone(howTo);

      ft = new FluentTester(firstPage);
      ft = stopTheTestEmailServer(ft);
      ft = ConfTemplatesTestHelper.deleteTemplate(ft, howTo.folder);
      await ft;
      expect(templateFolderExists(howTo)).toBeFalsy();
    },
  );

  // The AI pages' prompts carry sample 24's three files as the example: they must still be sample 24's files.
  test('the AI customization prompts embed sample 24 as it is', async () => {
    for (const howTo of AI_HOW_TOS) {
      const prompt = aiHowToFile(howTo, 'prompt');
      for (const file of SAMPLE_24_FILES) {
        expect(prompt, `${howTo.page} prompt embeds ${file}`).toContain(
          fs.readFileSync(path.resolve(SAMPLE_24_DIR, file), 'utf8').trim());
      }
      expect(prompt.split('===== MY DOCUMENT (change this part) =====').length, 'one part to change').toEqual(2);
      // the answer runs from the form first: the prompt asks for the spec without the loop line, and the answer has none
      expect(prompt).toContain("Leave out the line type 'loop-multiple-rows'");
      expect(aiHowToFile(howTo, 'spec')).not.toMatch(/^\s*type\s+'loop-multiple-rows'\s*$/m);
    }
  });

  // The pages show the files verbatim; on a machine with the docs repo, they must be these files.
  test('the How-To pages show the same files this spec runs', async () => {
    test.skip(!fs.existsSync(DOCS_HOW_TO_DIR), `no docs repo at ${DOCS_HOW_TO_DIR}`);
    for (const howTo of HOW_TOS) {
      const page = fs.readFileSync(path.resolve(DOCS_HOW_TO_DIR, `${howTo.page}.mdx`), 'utf8');
      for (const file of [howTo.script, howTo.template]) {
        expect(page, `${howTo.page}.mdx shows ${file}`).toContain(howToFile(file).trim());
      }
    }
    for (const howTo of AI_HOW_TOS) {
      const page = fs.readFileSync(path.resolve(DOCS_HOW_TO_DIR, `${howTo.page}.mdx`), 'utf8');
      // the email message shows in step 7's picture only, drawn from the same file
      for (const part of ['prompt', 'spec', 'script', 'template', 'rows', 'emailSubject'] as const) {
        expect(page, `${howTo.page}.mdx shows its ${part}`).toContain(aiHowToFile(howTo, part).trim());
      }
    }
  });
});
