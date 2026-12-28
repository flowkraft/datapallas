import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { InterfaceTestHelper } from '../../helpers/interface-test-helper';
import { Constants } from '../../utils/constants';

/**
 * CLI Interface Tests — verifies DataPallas.bat works for every operation.
 *
 * Each test mirrors an existing UI E2E test from samples.spec.ignore (same inputs,
 * same expected output files) but executes via CLI instead of the Electron UI.
 *
 * Test names include the sample ID (e.g., "01_monthly_payslips") to make it
 * obvious which existing spec is being replicated.
 */

const PORTABLE_DIR = process.env.PORTABLE_EXECUTABLE_DIR!;

// ── Burst Tests (from samples.spec.ignore) ──

test.describe('CLI — Burst (samples.spec.ignore)', () => {

  test('01_monthly_payslips_split_only (pdf2pdf)', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'burst', 'samples/burst/Payslips.pdf',
      '--report-id', 'split-only',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(
      Constants.PAYSLIPS_PDF_BURST_TOKENS.map(t => t + '.pdf'), 'pdf',
    );
  });

  test('02_excel_distinct_sheets_split_only (xls2xls)', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'burst', 'samples/burst/Payslips-Distinct-Sheets.xls',
      '--report-id', 'split-only',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(
      Constants.PAYSLIPS_XLS_BURST_TOKENS.map(t => t + '.xls'), 'xls',
    );
  });

  test('03_excel_distinct_column_values (xls2xls)', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'burst', 'samples/burst/Customers-Distinct-Column-Values.xls',
      '--report-id', 'split-only',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFilesExist('xls');
  });

  test('04_split_two_times (pdf2pdf)', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'burst', 'samples/burst/Split2Times.pdf',
      '--report-id', 'split-two-times',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFilesExist('pdf');
  });
});

// ── Generate CSV Tests (from samples.spec.ignore) ──

test.describe('CLI — Generate CSV (samples.spec.ignore)', () => {

  test('06_generate_payslips_csv2docx', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-csv2docx',
      'samples/reports/payslips/Payslips.csv',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(Constants.PAYSLIPS_PDF_BURST_TOKENS.map((burstToken) => burstToken + '.docx'), 'docx');
  });

  test('07_generate_payslips_csv2html', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-csv2htm',
      'samples/reports/payslips/Payslips.csv',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(Constants.PAYSLIPS_PDF_BURST_TOKENS.map((burstToken) => burstToken + '.html'), 'html');
  });

  test('08_generate_payslips_csv2pdf', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-csv2pdf',
      'samples/reports/payslips/Payslips.csv',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(Constants.PAYSLIPS_PDF_BURST_TOKENS.map((burstToken) => burstToken + '.pdf'), 'pdf');
  });

  test('09_generate_payslips_csv2xlsx', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-csv2xls',
      'samples/reports/payslips/Payslips.csv',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(Constants.PAYSLIPS_PDF_BURST_TOKENS.map((burstToken) => burstToken + '.xlsx'), 'xlsx');
  });

  test('10_generate_payslips_xls2xls', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-xls2xls',
      'samples/reports/payslips/Payslips.xlsx',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFilesExist('xlsx');
  });
});

// ── Generate SQL/Script Tests (from samples.spec.ignore) ──

test.describe('CLI — Generate SQL/Script (samples.spec.ignore)', () => {
  test('11_generate_student_profiles_sql2foppdf', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-sql2fop-stud', 'g-sql2fop-stud',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(
      ['Andrew-Fuller.pdf', 'Janet-Leverling.pdf', 'Nancy-Davolio.pdf'], 'pdf',
    );
  });

  test('12_generate_customer_statements_sql2html', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-sql2htm-cst-stmt', 'g-sql2htm-cst-stmt',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles([
      'ALFKI.html', 'ANATR.html', 'ANTON.html', 'AROUT.html', 'BERGS.html',
      'BLAUS.html', 'BONAP.html', 'CACTU.html', 'DRACD.html', 'DUMON.html',
      'ERNSH.html', 'FOLKO.html', 'FRANK.html', 'GREAL.html', 'HILAA.html',
      'ISLAT.html', 'KOENE.html', 'LEHMS.html', 'LILAS.html', 'MAGAA.html',
      'MORGK.html', 'OTTIK.html', 'QUICK.html', 'TOMSP.html', 'WANDK.html',
    ], 'html');
  });

  test('13_generate_customer_sales_summary_sql2xlsx', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-sql2xls-cst-sles', 'g-sql2xls-cst-sles',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(['CustomerSalesSummary.xlsx'], 'xlsx');
  });

  test('15_generate_category_region_crosstab_script2html', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-scr2htm-cross', 'g-scr2htm-cross',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(['CategoryRegionCrosstab.html'], 'html');
  });

  test('16_generate_monthly_sales_trend_script2html', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-scr2htm-trend', 'g-scr2htm-trend',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(['MonthlySalesTrend.html'], 'html');
  });

  test('17_generate_supplier_scorecards_script2html', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-scr2htm-supc', 'g-scr2htm-supc',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles([
      'supplier_1_scorecard.html', 'supplier_2_scorecard.html',
      'supplier_3_scorecard.html', 'supplier_4_scorecard.html',
      'supplier_5_scorecard.html', 'supplier_6_scorecard.html',
    ], 'html');
  });

  test('20_generate_adhoc_employee_profile_script2pdf', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-scr2pdf-adhoc', 'g-scr2pdf-adhoc',
      '-p', '"EmployeeID=E001"', '-p', '"FirstName=John"', '-p', '"LastName=Doe"',
      '-p', '"Title=Sales Representative"', '-p', '"City=Seattle"', '-p', '"Country=USA"',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(['E001-John-Doe.pdf'], 'pdf');
  });
});

// ── Merge Test (from samples.spec.ignore) ──

test.describe('CLI — Merge (samples.spec.ignore)', () => {

  test('05_merge_then_burst_invoices (pdf2pdf)', async () => {
    // The merge and the burst write 10 documents through the installation's folders: 7 s on Linux, about 2 min (9 s a
    // document) on Docker Desktop on Windows, whose bind mounts cost about 35 ms per file operation.
    test.setTimeout(Constants.DELAY_FIVE_HUNDRED_SECONDS);
    InterfaceTestHelper.cleanOutputAndLogs();

    const absoluteDir = path.resolve(PORTABLE_DIR);
    const tempDir = path.join(absoluteDir, 'temp');
    fs.mkdirSync(tempDir, { recursive: true });
    // The list file and the paths in it are relative to the installation, where the CLI runs - on the
    // Docker server that is /app inside the container, so host absolute paths would not exist there.
    const listFile = 'temp/merge-cli-test.txt';
    fs.writeFileSync(path.join(absoluteDir, listFile), [
      'samples/burst/Invoices-Oct.pdf',
      'samples/burst/Invoices-Nov.pdf',
      'samples/burst/Invoices-Dec.pdf',
    ].join('\n'));

    const result = InterfaceTestHelper.execCli([
      'job', 'merge', listFile, '-o', 'merged.pdf',
      '-b', '--report-id', 'split-only',
    ], 5 * Constants.DELAY_SIXTY_SECONDS);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles([
      '0011.pdf', '0012.pdf', '0013.pdf', '0014.pdf', '0015.pdf',
      '0016.pdf', '0017.pdf', '0018.pdf', '0019.pdf', 'merged.pdf',
    ], 'pdf');
  });
});

// ── QA Testing Modes (from processing-qa.spec.ignore) ──

test.describe('CLI — QA Testing (processing-qa.spec.ignore)', () => {

  test('burst --testall', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'burst', 'samples/burst/Payslips.pdf',
      '--report-id', 'split-only', '-ta',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(
      Constants.PAYSLIPS_PDF_BURST_TOKENS.map(t => t + '.pdf'), 'pdf',
    );
  });

  test('burst --testlist single token', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'burst', 'samples/burst/Payslips.pdf',
      '--report-id', 'split-only',
      '-tl', 'clyde.grew@northridgehealth.org',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFileCount(1, 'pdf');
  });

  test('burst --testrandom 2', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'burst', 'samples/burst/Payslips.pdf',
      '--report-id', 'split-only',
      '-tr', '2',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFileCount(2, 'pdf');
  });
});

// ── System Commands ──

test.describe('CLI — System Commands', () => {

  test('license check', async () => {
    const result = InterfaceTestHelper.execCli(['system', 'license', 'check']);
    expect(result.exitCode).toEqual(0);
    expect(result.stdout).toMatch(/^License: \S/);
  });

  test('--help shows usage', async () => {
    const result = InterfaceTestHelper.execCli(['--help']);
    expect(result.exitCode).toEqual(0);
    expect(result.stdout).toContain('Usage: DataPallas');
  });

  test('--version shows version from settings.xml', async () => {
    const result = InterfaceTestHelper.execCli(['--version']);
    expect(result.exitCode).toEqual(0);
    const settingsXml = fs.readFileSync(path.join(PORTABLE_DIR, 'config/burst/settings.xml'), 'utf-8');
    const versionMatch = settingsXml.match(/<version>([^<]+)<\/version>/);
    expect(result.stdout.trim()).toEqual(`DataPallas ${versionMatch![1]}`);
  });
});

// ── Job (additional) — status / cancel / generate-QA ──
//
// `job burst`/`generate`/`merge` are covered above by the per-sample tests.
// This block covers the rest of the `job` group that was not previously asserted:
//   - status / cancel: HTTP relay to the running Spring server on :9090
//   - generate --testall / --testlist / --testrandom: QA-mode mixin parity with burst

test.describe('CLI — Job (additional)', () => {

  test('job status --job-id <unknown> exits 1', async () => {
    // Backend responds 404 for an unknown UUID → the error is on the screen, exit 1.
    const result = InterfaceTestHelper.execCli([
      'job', 'status', '--job-id', '00000000-0000-0000-0000-000000000000',
    ]);
    expect(result.exitCode).toEqual(1);
    expect(result.stderr).toContain('Error: Job not found: 00000000-0000-0000-0000-000000000000');
    expect(result.stdout).toEqual('');
  });

  test('job cancel --job-id <unknown> exits 1', async () => {
    // Same 404 path as status; with --json the error is the answer.
    const result = InterfaceTestHelper.execCli([
      'job', 'cancel', '--job-id', '00000000-0000-0000-0000-000000000000', '--json',
    ]);
    expect(result.exitCode).toEqual(1);
    expect(JSON.parse(result.stdout)).toEqual({
      status: 'error',
      message: 'Job not found: 00000000-0000-0000-0000-000000000000',
    });
  });

  test('job generate --testall (csv2html)', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-csv2htm',
      'samples/reports/payslips/Payslips.csv', '-ta',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFiles(Constants.PAYSLIPS_PDF_BURST_TOKENS.map((burstToken) => burstToken + '.html'), 'html');
  });

  test('job generate --testlist single token', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-csv2htm',
      'samples/reports/payslips/Payslips.csv', '-tl', 'kyle.butford@northridgehealth.org',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFileCount(1, 'html');
  });

  test('job generate --testrandom 2', async () => {
    InterfaceTestHelper.cleanOutputAndLogs();
    const result = InterfaceTestHelper.execCli([
      'job', 'generate', '--report-id', 'g-csv2htm',
      'samples/reports/payslips/Payslips.csv', '-tr', '2',
    ]);
    expect(result.exitCode).toEqual(0);
    await InterfaceTestHelper.assertOutputFileCount(2, 'html');
  });
});

// ── Connections ──
//
// Testground seeds only eml-contact.xml (flat file, no database connection
// directory). That's enough to assert:
//   - `connection list` and its filter/format variants dispatch and exit 0
//   - error-path leaf commands (test-database, fetch-schema, run-seed) reach
//     the file-existence check and exit 1 with FileNotFoundException
// Skipped: test-email (placeholder SMTP would hit the network),
// test-query / run-sql / oauth-sign-in (require a real DB or interactive browser).

test.describe('CLI — Connections', () => {

  test('connection list shows the connections (default table format)', async () => {
    const result = InterfaceTestHelper.execCli(['connection', 'list']);
    expect(result.exitCode).toEqual(0);
    expect(result.stdout).toMatch(/^eml-contact\s+email\s*$/m);
  });

  test('connection list --type=email dispatches', async () => {
    const result = InterfaceTestHelper.execCli([
      'connection', 'list', '--type', 'email',
    ]);
    expect(result.exitCode).toEqual(0);
  });

  test('connection list --type=database dispatches', async () => {
    const result = InterfaceTestHelper.execCli([
      'connection', 'list', '--type', 'database',
    ]);
    expect(result.exitCode).toEqual(0);
  });

  test('connection list --json shows the list on the screen', async () => {
    const result = InterfaceTestHelper.execCli([
      'connection', 'list', '--json',
    ]);
    expect(result.exitCode).toEqual(0);
    const answer = JSON.parse(result.stdout);
    expect(answer.status).toEqual('ok');
    expect(answer.details).toContainEqual({ id: 'eml-contact', type: 'email' });
  });

  test('connection test-database --connection-id <missing> exits 1', async () => {
    // BaseCommand.getJob → FileNotFoundException → execution handler → 1.
    const result = InterfaceTestHelper.execCli([
      'connection', 'test-database', '--connection-id', 'db-does-not-exist-zzz',
    ]);
    expect(result.exitCode).toEqual(1);
  });

  test('connection fetch-schema --connection-id <missing> exits 1', async () => {
    const result = InterfaceTestHelper.execCli([
      'connection', 'fetch-schema', '--connection-id', 'db-does-not-exist-zzz',
    ]);
    expect(result.exitCode).toEqual(1);
  });

  test('connection run-seed --script-file <missing> exits 1', async () => {
    // RunSeedCommand checks scriptFile.exists() before getJob → predictable 1.
    const result = InterfaceTestHelper.execCli([
      'connection', 'run-seed',
      '--connection-id', 'db-does-not-exist-zzz',
      '--script-file', 'does-not-exist.groovy',
    ]);
    expect(result.exitCode).toEqual(1);
  });

  test('connection test-sms missing required --from returns picocli usage (exit 2)', async () => {
    // REQUIRED-arg validation only: no Twilio network call.
    const result = InterfaceTestHelper.execCli([
      'connection', 'test-sms', '--to', '+10000000000',
    ]);
    expect(result.exitCode).toEqual(2);
  });
});

// ── System (additional) — feature-request / service ──
//
// `system license check` is covered above. Remaining surface:
//   - feature-request: assert FileNotFoundException path on missing -f
//   - service status: whatever runs on this machine; without Docker, why there is no answer
//   - service: a command without its service name answers with picocli's usage
// Skipped: license activate / deactivate (mutate persistent machine license state).

test.describe('CLI — System (additional)', () => {

  test('system feature-request -f <missing> exits 1', async () => {
    const result = InterfaceTestHelper.execCli([
      'system', 'feature-request', '-f', 'does-not-exist-feature-request.xml',
    ]);
    expect(result.exitCode).toEqual(1);
  });

  test('system service status answers', async () => {
    const result = InterfaceTestHelper.execCli(['system', 'service', 'status', '--json']);
    const answer = JSON.parse(result.stdout);
    if (result.exitCode === 0) expect(Array.isArray(answer.details)).toBe(true);
    else expect(answer).toEqual({ status: 'error', message: expect.stringMatching(/docker/i) });
  });

  test('system service without a service name returns picocli usage (exit 2)', async () => {
    const result = InterfaceTestHelper.execCli(['system', 'service', 'database', 'start']);
    expect(result.exitCode).toEqual(2);
  });
});

// ── Jasper ──
//
// `job jasper` runs a .jrxml on its own. picocli's required-arg validation proves
// it is wired without needing a JDBC fixture for a real run.

test.describe('CLI — Jasper', () => {

  test('job jasper missing required args returns picocli usage (exit 2)', async () => {
    const result = InterfaceTestHelper.execCli(['job', 'jasper']);
    expect(result.exitCode).toEqual(2);
  });
});

