import * as path from 'path';
const slash = require('slash');

import { expect, test } from '@playwright/test';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';

//DONE2
test.describe('', async () => {
  electronBeforeAfterAllTest(
    'should correctly split samples/burst/Payslips.pdf (My Report)',
    async ({ beforeAfterEach: firstPage }) => {
      //long running test
      test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

      const expectedOutputFiles = Constants.PAYSLIPS_PDF_BURST_TOKENS.map(
        function (burstToken) {
          return burstToken + '.pdf';
        },
      );

      const ft = new FluentTester(firstPage);

      await ft
        .click('#burstFile')

        .typeText(
          path.resolve(
            slash(
              process.env.PORTABLE_EXECUTABLE_DIR +
                '/samples/burst/Payslips.pdf',
            ),
          ),
        )
        .setInputFiles(
          '#burstFileUploadInput',
          slash(
            path.resolve(
              process.env.PORTABLE_EXECUTABLE_DIR +
                '/samples/burst/Payslips.pdf',
            ),
          ),
        )
        .click('#btnBurst')
        .clickYesDoThis()
        .waitOnProcessingToStart(Constants.CHECK_PROCESSING_JAVA)
        .waitOnProcessingToFinish(Constants.CHECK_PROCESSING_LOGS)
        .processingShouldHaveGeneratedOutputFiles(expectedOutputFiles)
        .appStatusShouldBeGreatNoErrorsNoWarnings();
    },
  );

  electronBeforeAfterAllTest(
    'a Burst that DataPallas does not answer is said, and the next click on Burst does it (My Report)',
    async ({ beforeAfterEach: firstPage }) => {
      //long running test
      test.setTimeout(Constants.DELAY_FIVE_THOUSANDS_SECONDS);

      const SUBMIT = /\/api\/jobs$/;
      const payslips = slash(path.resolve(process.env.PORTABLE_EXECUTABLE_DIR + '/samples/burst/Payslips.pdf'));

      await firstPage.route(SUBMIT, (route) => route.abort('connectionrefused'));
      await new FluentTester(firstPage)
        .click('#burstFile')
        .setInputFiles('#burstFileUploadInput', payslips)
        .click('#btnBurst')
        .clickYesDoThis();
      await expect(firstPage.locator('.toast .alert-error')).toHaveText('DataPallas did not answer, so what you just did may not have worked.');
      await firstPage.unroute(SUBMIT);

      return new FluentTester(firstPage)
        .click('#btnBurst')
        .clickYesDoThis()
        .waitOnProcessingToStart(Constants.CHECK_PROCESSING_JAVA)
        .waitOnProcessingToFinish(Constants.CHECK_PROCESSING_LOGS)
        .processingShouldHaveGeneratedOutputFiles(Constants.PAYSLIPS_PDF_BURST_TOKENS.map((burstToken) => burstToken + '.pdf'))
        .appStatusShouldBeGreatNoErrorsNoWarnings();
    },
  );
});
