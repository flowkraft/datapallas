import { test, expect } from '@playwright/test';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';
import { Helpers } from '../../utils/helpers';
import { E2E_ASSEMBLY_EXTERNAL_RESOURCES_FOLDER_PATH } from '../../utils/paths';
import { ConfTemplatesTestHelper } from '../../helpers/areas/conf-templates-test-helper';
import _ from 'lodash';
import * as fs from 'fs';
import * as path from 'path';
import { ConnectionsTestHelper } from '../../helpers/areas/connections-test-helper';
import { SelfServicePortalsTestHelper } from '../../helpers/areas/self-service-portals-test-helper';
import { assertDashboardRendersCorrectly } from '../../helpers/dashboard-test-helper';

// A dashboard as files, built the way the docs page says (`bi-analytics/dashboards.mdx`, "A Dashboard as Files"): each file of the
// shipped sample Sales Dashboard goes into its tab of a new report, and the report is that dashboard. The page shows excerpts of the
// same files, and `DocsPagesTest` compares them.

const SAMPLE = path.join(E2E_ASSEMBLY_EXTERNAL_RESOURCES_FOLDER_PATH, 'db-template/config/samples/g-dashboard');

/** A file of the sample, for the report of this test. */
const fileOf = (name: string) =>
  fs.readFileSync(path.join(SAMPLE, `g-dashboard-${name}`), 'utf8').replace(/g-dashboard/g, 'my-dashboard');

const DASHBOARD_BASE_URL = 'http://localhost:9090';

// ── Test Suite ──

test.describe('DataPallas - Dashboard Report E2E', async () => {

  FluentTester.setGlobalClickWaitMs(Constants.DELAY_ONE_SECOND);

  electronBeforeAfterAllTest(
    '(sqlite) should create, configure, and verify a Northwind Sales Dashboard end-to-end',
    async ({ beforeAfterEach: firstPage }) => {
      test.setTimeout(Constants.DELAY_FIVE_HUNDRED_SECONDS);

      let ft = new FluentTester(firstPage);

      // ── Phase 1: Configure the Database Connection ──

      const connectionName = 'Northwind';
      ft = ConnectionsTestHelper.createAndAssertNewDatabaseConnection(
        ft,
        connectionName,
        'sqlite',
      );

      // Test Connection & Fetch Database Schema
      const connectionFileId = `db-${_.kebabCase(connectionName)}-sqlite\\.xml`;
      ft = ft
        .clickAndSelectTableRow(`#${connectionFileId}`)
        .waitOnElementToBecomeEnabled('#btnEdit')
        .click('#btnEdit')
        .waitOnElementToBecomeEnabled('#btnTestDbConnection')
        .click('#btnTestDbConnection')
        .confirmDialogShouldBeVisible()
        .clickYesDoThis()
        .waitOnElementToBecomeDisabled('#btnTestDbConnection')
        .waitOnElementToHaveClass('#btnTestDbConnectionIcon', 'animate-spin')
        .waitOnElementNotToHaveClass('#btnTestDbConnectionIcon', 'animate-spin')
        .waitOnToastToBecomeVisible(
          'success',
          'Successfully connected to the database',
          Constants.DELAY_HUNDRED_SECONDS,
        )
        // Navigate to Database Schema tab to verify schema was loaded
        .click('#tab-btn-databaseSchemaTab')
        .waitOnElementToBecomeInvisible(
          'span:has-text("To load the schema, please ensure your connection details are configured")',
        )
        .waitOnElementToBecomeVisible('#databaseSchemaPicklistContainer')
        .waitOnElementToContainText('#databaseSchemaPicklistContainer', 'Orders')
        .click('#btnCloseDbConnectionModal')
        .waitOnElementToBecomeInvisible('#btnCloseDbConnectionModal');

      ft = ConfTemplatesTestHelper.createNewTemplate(ft, 'My Dashboard', 'enableMailMergeCapability');

      // ── Phase 2: Configure Report ──
      // Already on My Dashboard config page after template creation

      ft = ft
        .waitOnElementToBecomeVisible('#leftMenuReportingSettings')
        .waitOnElementToBecomeEnabled('#leftMenuReportingSettings')
        .sleep(3 * Constants.DELAY_ONE_SECOND)
        .click('#leftMenuReportingSettings')
        .waitOnElementToBecomeVisible('#dsTypes')
        .waitOnElementToBecomeEnabled('#dsTypes');

      // Set datasource type to Dashboard (auto-sets output type to output.dashboard)
      ft = ft.dropDownSelectOptionHavingValue('#dsTypes', 'ds.dashboard');

      // Set the groovy data-fetching script
      ft = ft
        // The empty script the app loads after the choice of the data source: pasted before it, the script would be lost
        .waitOnElementToContainText('#groovyScriptEditor', '// Groovy Datasource Script')
        .setCodeJarContentSingleShot('#groovyScriptEditor', fileOf('script.groovy'));

      // Set report parameters spec (country filter)
      ft = ft
        .waitOnElementToBecomeEnabled('#tab-btn-tabScriptReportParameters')
        .click('#tab-btn-tabScriptReportParameters')
        .sleep(Constants.DELAY_ONE_SECOND)
        .waitOnElementToBecomeVisible('#paramsSpecEditor')
        .setCodeJarContentSingleShot('#paramsSpecEditor', fileOf('report-parameters-spec.groovy'))
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-tabScriptCode')
        .waitOnElementToBecomeVisible('#groovyScriptEditor')
        .sleep(Constants.DELAY_ONE_SECOND);

      // Test the groovy script — first click shows "logs not empty" info dialog (logs exist
      // from DB connection test), then params modal appears; second run executes the script
      ft = ft
        .waitOnElementToBecomeVisible('#btnTestScript')
        .click('#btnTestScript')
        .infoDialogShouldBeVisible()
        .clickOkOnInfoDialog()
        .click('#btnClearLogs')
        .confirmDialogShouldBeVisible()
        .clickYesDoThis()
        .waitOnElementToBecomeDisabled('#btnClearLogs')
        .waitOnElementToBecomeVisible('#btnGreatNoErrorsNoWarnings')
        .appStatusShouldBeGreatNoErrorsNoWarnings()
        .click('#btnTestScript')
        .confirmDialogShouldBeVisible()
        .clickYesDoThis()
        .waitOnElementToBecomeVisible('#btnTestQueryRun')
        .click('#btnTestQueryRun')
        .sleep(5 * Constants.DELAY_ONE_SECOND)
        .appStatusShouldBeGreatNoErrorsNoWarnings();

      // Configure the dashboard HTML template
      ft = ft
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-reportingTemplateOutputTab')
        .waitOnElementToBecomeVisible('#codeJarHtmlTemplateEditor')
        .sleep(3 * Constants.DELAY_ONE_SECOND)
        .setCodeJarContentSingleShot('#codeJarHtmlTemplateEditor', fileOf('template.html'));

      // Configure Tabulator DSL — click main Tabulator tab, then "Tabulator Options" sub-tab
      ft = ft
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-reportingTabulatorTab')
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-tabulatorOptionsTab')
        .waitOnElementToBecomeVisible('#tabulatorConfigEditor')
        .setCodeJarContentSingleShot('#tabulatorConfigEditor', fileOf('tabulator-config.groovy'));

      // Configure Chart DSL — click main Chart tab, then "Chart Options" sub-tab
      ft = ft
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-reportingChartTab')
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-chartOptionsTab')
        .waitOnElementToBecomeVisible('#chartConfigEditor')
        .setCodeJarContentSingleShot('#chartConfigEditor', fileOf('chart-config.groovy'));

      // Configure Pivot Table DSL — click main Pivot Table tab, then "Pivot Table Options" sub-tab
      ft = ft
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-reportingPivotTableTab')
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-pivotTableOptionsTab')
        .waitOnElementToBecomeVisible('#pivotTableConfigEditor')
        .setCodeJarContentSingleShot('#pivotTableConfigEditor', fileOf('pivot-config.groovy'));

      // Wait for all configs to save
      ft = ft.sleep(3 * Constants.DELAY_ONE_SECOND);

      // ── Phase 3: Assert Dashboard Works ──

      // 3a. Assert via Shareable Dashboard URL
      ft.actions.push(async () => {
        const { browser, context, page } = await SelfServicePortalsTestHelper.createExternalBrowser();
        // A signed-in viewer, as on the Server a dashboard page opens only for a session (or a share link).
        await Helpers.signInBrowserContext(context);

        try {
          await SelfServicePortalsTestHelper.waitForServerReady(
            page,
            `${DASHBOARD_BASE_URL}/dashboard/my-dashboard`,
            30,
            2000,
          );

          await page.goto(`${DASHBOARD_BASE_URL}/dashboard/my-dashboard`, {
            timeout: 30000,
            waitUntil: 'networkidle',
          });

          // Assert page title matches report code
          await expect(page).toHaveTitle('my-dashboard');

          // Assert the dashboard is on the page
          await expect(page.locator('#publishedDashboard')).toBeVisible({ timeout: 10000 });

          // Run shared dashboard assertions — default "-- All --" (unfiltered)
          await assertDashboardRendersCorrectly(page, 'my-dashboard');

          // ── Exercise the country parameter filter ──

          // Select "Germany" in the country dropdown
          await page.selectOption('#country', 'Germany');

          // Click Apply — dashboard refreshes with Germany filter, no question asked (#18)
          await page.click('#btnReloadDashboard');
          await expect(page.locator('#btnCancelReload'), 'Apply asks nothing').toHaveCount(0);

          // Wait for filtered data to load
          await page.waitForTimeout(5000);

          // Assert Germany-filtered data across all components
          await assertDashboardRendersCorrectly(page, 'my-dashboard', 'Germany');
        } finally {
          await SelfServicePortalsTestHelper.closeExternalBrowser(browser);
        }
      });

      // 3b. Assert via "View in Browser" (template preview URL)
      ft.actions.push(async () => {
        const { browser, context, page } = await SelfServicePortalsTestHelper.createExternalBrowser();
        // A signed-in viewer, as on the Server a dashboard page opens only for a session (or a share link).
        await Helpers.signInBrowserContext(context);

        try {
          const viewUrl = `${DASHBOARD_BASE_URL}/api/reports/preview-template?path=templates/reports/my-dashboard/my-dashboard-dashboard.html`;

          await SelfServicePortalsTestHelper.waitForServerReady(
            page,
            viewUrl,
            30,
            2000,
          );

          await page.goto(viewUrl, {
            timeout: 30000,
            waitUntil: 'networkidle',
          });

          // Run shared dashboard assertions (DOM + API)
          await assertDashboardRendersCorrectly(page, 'my-dashboard');
        } finally {
          await SelfServicePortalsTestHelper.closeExternalBrowser(browser);
        }
      });

      // ── Phase 4: Cleanup ──

      ft = ConfTemplatesTestHelper.deleteTemplate(ft, 'my-dashboard');

      ft = ConnectionsTestHelper.deleteAndAssertDatabaseConnection(
        ft,
        `db-${_.kebabCase(connectionName)}-sqlite\\.xml`,
        'sqlite',
      );

      return ft;
    },
  );
});

