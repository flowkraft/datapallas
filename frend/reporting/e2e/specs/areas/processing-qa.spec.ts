import * as path from 'path';
const slash = require('slash');

import { test } from '@playwright/test';
import { Page } from 'playwright';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';
import { Helpers } from '../../utils/helpers';
import { ConfigurationTestHelper } from '../../helpers/areas/configuration-test-helper';
import { ConfTemplatesTestHelper } from '../../helpers/areas/conf-templates-test-helper';

//DONE2
test.describe('', async () => {
  electronBeforeAfterAllTest(
    'should correctly split-test-all samples/burst/Payslips.pdf (My Report)',
    async function ({ beforeAfterEach: firstPage }) {
      const sendEmails = false;
      await _splitSendVerifyEmails(
        firstPage,
        sendEmails,
        Constants.PROC_BURST,
        Constants.QA_TA,
      );
    },
  );

  electronBeforeAfterAllTest(
    'should correctly split-test-random2 samples/burst/Payslips.pdf (My Report)',
    async function ({ beforeAfterEach: firstPage }) {
      const sendEmails = false;
      await _splitSendVerifyEmails(
        firstPage,
        sendEmails,
        Constants.PROC_BURST,
        Constants.QA_TR,
      );
    },
  );

  electronBeforeAfterAllTest(
    'should correctly split-test-tokenlist samples/burst/Payslips.pdf (My Report)',
    async function ({ beforeAfterEach: firstPage }) {
      const sendEmails = false;
      await _splitSendVerifyEmails(
        firstPage,
        sendEmails,
        Constants.PROC_BURST,
        Constants.QA_TL,
      );
    },
  );

  test('should correctly split-email-test-all samples/burst/Payslips.pdf (My Report)', async function () {
    //const shouldDeactivateLicenseKey = true;
    const shouldDeactivateLicenseKey = false;

    //reload default "clean" configuration
    await Helpers.restoreDocumentBursterCleanState(shouldDeactivateLicenseKey);

    const firstPage = await Helpers.appStart();

    const sendEmails = true;
    await _splitSendVerifyEmails(
      firstPage,
      sendEmails,
      Constants.PROC_BURST,
      Constants.QA_TA,
    );

    await Helpers.appClose();
  });

  electronBeforeAfterAllTest(
    'should correctly split-email-test-random2 samples/burst/Payslips.pdf (My Report)',
    async function ({ beforeAfterEach: firstPage }) {
      const sendEmails = true;
      await _splitSendVerifyEmails(
        firstPage,
        sendEmails,
        Constants.PROC_BURST,
        Constants.QA_TR,
      );
    },
  );

  electronBeforeAfterAllTest(
    'should correctly split-email-test-tokenlist samples/burst/Payslips.pdf (My Report)',
    async function ({ beforeAfterEach: firstPage }) {
      const sendEmails = true;
      await _splitSendVerifyEmails(
        firstPage,
        sendEmails,
        Constants.PROC_BURST,
        Constants.QA_TL,
      );
    },
  );

  //generate START
  test('should correctly generate-test-all samples/reports/payslips/Payslips.csv (Payslips)', async function () {
    //const shouldDeactivateLicenseKey = true;
    const shouldDeactivateLicenseKey = false;

    //reload default "clean" configuration
    await Helpers.restoreDocumentBursterCleanState(shouldDeactivateLicenseKey);

    await Helpers.setupConfigurationTemplate(
      'Payslips',
      'enableMailMergeCapability',
    );

    const firstPage = await Helpers.appStart();

    const sendEmails = false;
    await _splitSendVerifyEmails(
      firstPage,
      sendEmails,
      Constants.PROC_GENERATE,
      Constants.QA_TA,
    );

    await Helpers.appClose();
  });

  test('should correctly generate-test-random2 samples/reports/payslips/Payslips.csv (Payslips)', async function () {
    //const shouldDeactivateLicenseKey = true;
    const shouldDeactivateLicenseKey = false;

    //reload default "clean" configuration
    await Helpers.restoreDocumentBursterCleanState(shouldDeactivateLicenseKey);

    await Helpers.setupConfigurationTemplate(
      'Payslips',
      'enableMailMergeCapability',
    );

    const firstPage = await Helpers.appStart();

    const sendEmails = false;
    await _splitSendVerifyEmails(
      firstPage,
      sendEmails,
      Constants.PROC_GENERATE,
      Constants.QA_TR,
    );

    await Helpers.appClose();
  });

  test('should correctly generate-test-tokenlist samples/reports/payslips/Payslips.csv (Payslips)', async function () {
    //const shouldDeactivateLicenseKey = true;
    const shouldDeactivateLicenseKey = false;

    //reload default "clean" configuration
    await Helpers.restoreDocumentBursterCleanState(shouldDeactivateLicenseKey);

    await Helpers.setupConfigurationTemplate(
      'Payslips',
      'enableMailMergeCapability',
    );

    const firstPage = await Helpers.appStart();

    const sendEmails = false;
    await _splitSendVerifyEmails(
      firstPage,
      sendEmails,
      Constants.PROC_GENERATE,
      Constants.QA_TL,
    );

    await Helpers.appClose();
  });

  test('should correctly generate-email-test-all samples/reports/payslips/Payslips.csv (Payslips)', async function () {
    //const shouldDeactivateLicenseKey = true;
    const shouldDeactivateLicenseKey = false;

    //reload default "clean" configuration
    await Helpers.restoreDocumentBursterCleanState(shouldDeactivateLicenseKey);

    await Helpers.setupConfigurationTemplate(
      'Payslips',
      'enableMailMergeCapability',
    );

    const firstPage = await Helpers.appStart();

    const sendEmails = true;
    await _splitSendVerifyEmails(
      firstPage,
      sendEmails,
      Constants.PROC_GENERATE,
      Constants.QA_TA,
    );

    await Helpers.appClose();
  });

  test('should correctly generate-email-test-random2 samples/reports/payslips/Payslips.csv (Payslips)', async function () {
    //const shouldDeactivateLicenseKey = true;
    const shouldDeactivateLicenseKey = false;

    //reload default "clean" configuration
    await Helpers.restoreDocumentBursterCleanState(shouldDeactivateLicenseKey);

    await Helpers.setupConfigurationTemplate(
      'Payslips',
      'enableMailMergeCapability',
    );
    const firstPage = await Helpers.appStart();

    const sendEmails = true;
    await _splitSendVerifyEmails(
      firstPage,
      sendEmails,
      Constants.PROC_GENERATE,
      Constants.QA_TR,
    );

    await Helpers.appClose();
  });

  test('should correctly generate-email-test-tokenlist samples/reports/payslips/Payslips.csv (Payslips)', async function () {
    // One long flow: 43 s on Linux, 1.5 min on the Windows VM, over 3 min on its Docker Desktop server, where each of
    // its report lists takes 14-16 s (the list reads every report's settings through the bind mounts).
    test.setTimeout(Constants.DELAY_FIVE_HUNDRED_SECONDS);
    //const shouldDeactivateLicenseKey = true;
    const shouldDeactivateLicenseKey = false;

    //reload default "clean" configuration
    await Helpers.restoreDocumentBursterCleanState(shouldDeactivateLicenseKey);

    await Helpers.setupConfigurationTemplate(
      'Payslips',
      'enableMailMergeCapability',
    );

    const firstPage = await Helpers.appStart();

    const sendEmails = true;
    await _splitSendVerifyEmails(
      firstPage,
      sendEmails,
      Constants.PROC_GENERATE,
      Constants.QA_TL,
    );

    await Helpers.appClose();
  });

  // QA tests the documents Generate would make: the values typed in Generate Reports go with the test job. Sample 24,
  // opened with Try It: its CSV rows, two of the three tested by their tokens (ID column Not Used: a script report
  // numbers its rows from 1), so exactly the first and the third invoices. With no rows sent, its script failed.
  electronBeforeAfterAllTest(
    'should QA-test the CSV rows typed in Generate Reports (sample 24, test-tokenlist 1,3)',
    async function ({ beforeAfterEach: firstPage }) {
      test.setTimeout(Constants.DELAY_FIVE_HUNDRED_SECONDS);

      const rows = [
        'InvoiceNumber,InvoiceDate,CustomerName,CustomerEmail,CustomerAddress,Description,Quantity,UnitPrice,TaxRate',
        'INV-QA-0001,2026-12-01,Alfreds Futterkiste,maria.anders@example.com,"Obere Str. 57, 12209 Berlin, Germany",Consulting services (hours),10,95.00,20',
        'INV-QA-0002,2026-12-02,Around the Horn,thomas.hardy@example.com,"120 Hanover Sq., London WA1 1DP, UK",Monthly website maintenance,1,450.00,20',
        'INV-QA-0003,2026-12-03,Berglunds snabbkop,christina.berglund@example.com,"Berguvsvagen 8, 958 22 Lulea, Sweden",Annual software subscription,3,120.00,25',
      ].join('\n');

      const ft = new FluentTester(firstPage);
      await ft
        .click('#leftMenuSamples')
        .scrollIntoViewIfNeeded('#trGENERATE-ADHOC-MULTIPLE-INVOICES-SCRIPT2PDF')
        .click('#trGENERATE-ADHOC-MULTIPLE-INVOICES-SCRIPT2PDF')
        .click('#btnSampleTryItGENERATE-ADHOC-MULTIPLE-INVOICES-SCRIPT2PDF')
        .clickYesDoThis()
        .waitOnElementToBecomeVisible('#paramRowsEditor')
        .waitOnElementToContainText('#paramRowsCount', '1 document')
        .setValue('#paramRowsEditor', rows)
        .waitOnElementToContainText('#paramRowsCount', '3 documents')
        .waitOnElementToBecomeVisible('#qaReminderLink')
        .click('#qaReminderLink')
        .waitOnElementToBecomeVisible('#goToQa')
        .click('#goToQa')
        .click('#testTokensList')
        .setValue('#listOfTokens', '1,3')
        .click('#btnRunTest')
        .clickYesDoThis()
        .waitOnProcessingToStart(Constants.CHECK_PROCESSING_STATUS_BAR)
        .waitOnProcessingToFinish(Constants.CHECK_PROCESSING_STATUS_BAR)
        .appStatusShouldBeGreatNoErrorsNoWarnings()
        .processingShouldHaveGeneratedOutputFiles(['INV-QA-0001.pdf', 'INV-QA-0003.pdf'], 'pdf');
    },
  );

  // The same for a report with a form, picked in Generate Reports (the list offers samples only after Try It, so a
  // copy of sample 23, a report of its own): other values typed into its form, then the Quality Assurance reminder,
  // Test All: its one document is named by the typed values (with none sent: null-null-null.pdf).
  electronBeforeAfterAllTest(
    'should QA-test the form values typed in Generate Reports (a copy of sample 23 picked from the list, test-all)',
    async function ({ beforeAfterEach: firstPage }) {
      test.setTimeout(Constants.DELAY_FIVE_HUNDRED_SECONDS);

      let ft = new FluentTester(firstPage);
      ft = ft
        .click('#leftMenuSamples')
        .scrollIntoViewIfNeeded('#trGENERATE-ADHOC-EMPLOYEE-PROFILE-SCRIPT2PDF')
        .click('#btnSampleMakeACopyGENERATE-ADHOC-EMPLOYEE-PROFILE-SCRIPT2PDF')
        .waitOnElementToBecomeVisible('#sampleCopyName')
        .setValue('#sampleCopyName', 'My QA Employee Profile')
        .waitOnElementToContainText('#sampleCopyFolder', '/config/reports/my-qa-employee-profile/settings.xml')
        .waitOnElementToBecomeEnabled('#btnSampleMakeACopyConfirm')
        .click('#btnSampleMakeACopyConfirm')
        .waitOnElementToBecomeVisible('#burstFileName')
        .gotoReportGenerationScreen()
        .click('#selectMailMergeClassicReport')
        .waitOnElementToBecomeVisible('span.ng-option-label:has-text("My QA Employee Profile (input Script File)")')
        .click('span.ng-option-label:has-text("My QA Employee Profile (input Script File)")')
        .waitOnElementToBecomeVisible('#EmployeeID')
        .setValue('#EmployeeID', 'E777')
        .setValue('#FirstName', 'Jane')
        .setValue('#LastName', 'Smith')
        .waitOnElementToBecomeEnabled('#btnGenerateReports')
        .waitOnElementToBecomeVisible('#qaReminderLink')
        .click('#qaReminderLink')
        .waitOnElementToBecomeVisible('#goToQa')
        .click('#goToQa')
        .click('#testTokensAll')
        .click('#btnRunTest')
        .clickYesDoThis()
        .waitOnProcessingToStart(Constants.CHECK_PROCESSING_STATUS_BAR)
        .waitOnProcessingToFinish(Constants.CHECK_PROCESSING_STATUS_BAR)
        .appStatusShouldBeGreatNoErrorsNoWarnings()
        .processingShouldHaveGeneratedOutputFiles(['E777-Jane-Smith.pdf'], 'pdf');

      return ConfTemplatesTestHelper.deleteTemplate(ft, 'my-qa-employee-profile');
    },
  );
  //generate END
});

const _splitSendVerifyEmails = async (
  firstPage: Page,
  sendEmails: boolean,
  processingMode: string,
  qaMode: string,
  //expectedOutputEmailFiles: string[]
): Promise<void> => {
  const qaFlowOptions = ['PROC_2_QA', 'QA_DIRECTLY'];
  let randomQAFlowChoice =
    qaFlowOptions[Math.floor(Math.random() * qaFlowOptions.length)];

  let folderName = 'burst';
  let tokenId = '$burst_token$';

  if (processingMode == Constants.PROC_GENERATE) {
    randomQAFlowChoice = 'PROC_2_QA';
    folderName = 'payslips';
    tokenId = '${var17}';
  }

  const ft = new FluentTester(firstPage);

  ft.click('#topMenuBurst');

  if (sendEmails) {
    // STEP0 - CHANGE VALUES — enable email distribution
    ConfigurationTestHelper.loadConfiguration(ft, folderName)
      .click('#btnEnableDisableDistribution')
      .click('#btnSendDocumentsEmail');
    // email message settings
    ConfigurationTestHelper.loadConfiguration(ft, folderName)
      .click('#leftMenuEmailSettings')
      .click('#tab-btn-emailMessageTab')
      .click('#emailToAddress');

    if (processingMode == Constants.PROC_GENERATE) {
      ft.typeText('${col17}');
    } else ft.typeText(tokenId);

    ft.click('#emailSubject')
      .typeText(`Subject ${tokenId}`)
      // email message settings
      .click('.ql-editor')
      .typeText(`Message ${tokenId}`)
      .click('#topMenuBurst');
  }
  ft.appShouldBeReadyToRunNewJobs().appStatusShouldBeGreatNoErrorsNoWarnings();

  if (randomQAFlowChoice == 'PROC_2_QA') {
    if (processingMode == Constants.PROC_BURST) {
      ft.setInputFiles(
        '#burstFileUploadInput',
        path.resolve(
          slash(
            process.env.PORTABLE_EXECUTABLE_DIR + '/samples/burst/Payslips.pdf',
          ),
        ),
      );
    }

    if (processingMode == Constants.PROC_GENERATE) {
      ft.click('#tab-btn-reportGenerationMailMergeTab')
        .click('#selectMailMergeClassicReport')
        .waitOnElementToBecomeVisible(
          'span.ng-option-label:has-text("Payslips (input CSV)")',
        )
        .click('span.ng-option-label:has-text("Payslips (input CSV)")')
        .waitOnElementToBecomeVisible('#browseMailMergeClassicReportInputFile')
        .setInputFiles(
          '#reportingFileUploadInput',
          slash(
            path.resolve(
              process.env.PORTABLE_EXECUTABLE_DIR +
                '/samples/reports/payslips/Payslips.csv',
            ),
          ),
        );
    }

    ft.waitOnElementToBecomeVisible('#qaReminderLink')
      .click('#qaReminderLink')
      .waitOnElementToBecomeVisible('#qaReminder a')
      .elementShouldBeVisible('#qaReminder a')
      .elementShouldBeVisible('#goToQa');

    ft.click('#goToQa');
  }

  if (randomQAFlowChoice == 'QA_DIRECTLY') {
    ft.click('#leftMenuQualityAssurance');
    ft.setInputFiles(
      '#qaFileUploadInput',
      path.resolve(
        slash(
          process.env.PORTABLE_EXECUTABLE_DIR + '/samples/burst/Payslips.pdf',
        ),
      ),
    );
  }

  let listOfTokens =
    'clyde.grew@northridgehealth.org,alfreda.waldback@northridgehealth.org';
  if (processingMode == Constants.PROC_GENERATE) listOfTokens = '0,2';

  if (qaMode === Constants.QA_TA) {
    ft.click('#testTokensAll');
  } else if (qaMode === Constants.QA_TR) {
    ft.click('#testTokensRandom').setValue('#numberOfRandomTokens', '2');
  } else if (qaMode === Constants.QA_TL) {
    ft.click('#testTokensList').setValue('#listOfTokens', listOfTokens);
  }

  if (sendEmails && qaMode !== Constants.QA_TA) {
    ft.click('#startTestEmailServer')
      .clickYesDoThis()
      .waitOnElementToBecomeVisible(
        '#stopTestEmailServer',
        Constants.DELAY_FIVE_THOUSANDS_SECONDS,
      )
      .waitOnProcessingToFinish(Constants.CHECK_PROCESSING_STATUS_BAR);
  }

  ft.click('#btnRunTest')
    .clickNoDontDoThis()
    .click('#btnRunTest')
    .clickYesDoThis()
    .waitOnProcessingToStart(Constants.CHECK_PROCESSING_STATUS_BAR)
    .waitOnProcessingToFinish(Constants.CHECK_PROCESSING_STATUS_BAR)
    .appStatusShouldBeGreatNoErrorsNoWarnings();

  if (qaMode === Constants.QA_TA) {
    if (processingMode == Constants.PROC_BURST) {
      ft.processingShouldHaveGeneratedOutputFiles(
        Constants.PAYSLIPS_PDF_BURST_TOKENS.map(function (burstToken) {
          return burstToken + '.pdf';
        }),
      );
    } else
      ft.processingShouldHaveGeneratedOutputFiles(
        ['0.docx', '1.docx', '2.docx'],
        'docx',
      );
  } else if (qaMode === Constants.QA_TR)
    if (processingMode == Constants.PROC_BURST)
      ft.processingShouldHaveGeneratedNFilesHavingSuffix(2, '.pdf');
    else ft.processingShouldHaveGeneratedNFilesHavingSuffix(2, '.docx');
  else if (qaMode === Constants.QA_TL) {
    if (processingMode == Constants.PROC_BURST)
      ft.processingShouldHaveGeneratedOutputFiles([
        'clyde.grew@northridgehealth.org.pdf',
        'alfreda.waldback@northridgehealth.org.pdf',
      ]);
    else
      ft.processingShouldHaveGeneratedOutputFiles(['0.docx', '2.docx'], 'docx');
  }

  if (sendEmails) {
    if (processingMode == Constants.PROC_BURST) {
      if (qaMode === Constants.QA_TA)
        ft.shouldHaveSentNCorrectEmails(
          qaMode,
          Constants.PAYSLIPS_PDF_BURST_TOKENS.length,
          Constants.ATTACHMENTS_DEFAULT,
        );
      else
        ft.shouldHaveSentNCorrectEmails(
          qaMode,
          2,
          Constants.ATTACHMENTS_DEFAULT,
        );
    } else {
      if (qaMode === Constants.QA_TA)
        ft.shouldHaveSentNCorrectEmails(
          qaMode,
          Constants.PAYSLIPS_PDF_BURST_TOKENS.length,
          Constants.ATTACHMENTS_DEFAULT,
          'docx',
        );
      else
        ft.shouldHaveSentNCorrectEmails(
          qaMode,
          2,
          Constants.ATTACHMENTS_DEFAULT,
          'docx',
        );
    }
  }

  if (sendEmails && qaMode !== Constants.QA_TA) {
    ft.click('#stopTestEmailServer')
      .clickYesDoThis()
      .waitOnElementToBecomeVisible(
        '#startTestEmailServer',
        Constants.DELAY_FIVE_THOUSANDS_SECONDS,
      )
      .waitOnProcessingToFinish(Constants.CHECK_PROCESSING_STATUS_BAR);
  }

  return ft;
};
