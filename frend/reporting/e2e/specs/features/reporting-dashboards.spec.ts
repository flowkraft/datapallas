import { test, expect } from '@playwright/test';
import { electronBeforeAfterAllTest } from '../../utils/common-setup';
import { Constants } from '../../utils/constants';
import { FluentTester } from '../../helpers/fluent-tester';
import { Helpers } from '../../utils/helpers';
import { ConfTemplatesTestHelper } from '../../helpers/areas/conf-templates-test-helper';
import _ from 'lodash';
import { ConnectionsTestHelper } from '../../helpers/areas/connections-test-helper';
import { SelfServicePortalsTestHelper } from '../../helpers/areas/self-service-portals-test-helper';
import { assertDashboardRendersCorrectly, SALES_DASHBOARD, salesDashboardFile } from '../../helpers/dashboard-test-helper';

// The dashboard of the docs page (`bi-analytics/dashboards.mdx`, "Fully Configure Every Aspect of the Dashboards"), built step by step as the
// page says: each file of the shipped sample Sales Dashboard goes into its tab of a new report, and the report is that dashboard.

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

      ft = ConfTemplatesTestHelper.createNewTemplate(ft, SALES_DASHBOARD.name, 'enableMailMergeCapability');

      // ── Phase 2: Configure Report ──
      // Already on the config page of the report after template creation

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
        .setCodeJarContentSingleShot('#groovyScriptEditor', salesDashboardFile('script.groovy'));

      // Set report parameters spec (country filter)
      ft = ft
        .waitOnElementToBecomeEnabled('#tab-btn-tabScriptReportParameters')
        .click('#tab-btn-tabScriptReportParameters')
        .sleep(Constants.DELAY_ONE_SECOND)
        .waitOnElementToBecomeVisible('#paramsSpecEditor')
        .setCodeJarContentSingleShot('#paramsSpecEditor', salesDashboardFile('report-parameters-spec.groovy'))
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
        .setCodeJarContentSingleShot('#codeJarHtmlTemplateEditor', salesDashboardFile('template.html'));

      // Configure Tabulator DSL — click main Tabulator tab, then "Tabulator Options" sub-tab
      ft = ft
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-reportingTabulatorTab')
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-tabulatorOptionsTab')
        .waitOnElementToBecomeVisible('#tabulatorConfigEditor')
        .setCodeJarContentSingleShot('#tabulatorConfigEditor', salesDashboardFile('tabulator-config.groovy'));

      // Configure Chart DSL — click main Chart tab, then "Chart Options" sub-tab
      ft = ft
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-reportingChartTab')
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-chartOptionsTab')
        .waitOnElementToBecomeVisible('#chartConfigEditor')
        .setCodeJarContentSingleShot('#chartConfigEditor', salesDashboardFile('chart-config.groovy'));

      // Configure Pivot Table DSL — click main Pivot Table tab, then "Pivot Table Options" sub-tab
      ft = ft
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-reportingPivotTableTab')
        .sleep(Constants.DELAY_ONE_SECOND)
        .click('#tab-btn-pivotTableOptionsTab')
        .waitOnElementToBecomeVisible('#pivotTableConfigEditor')
        .setCodeJarContentSingleShot('#pivotTableConfigEditor', salesDashboardFile('pivot-config.groovy'));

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
            `${DASHBOARD_BASE_URL}/dashboard/${SALES_DASHBOARD.code}`,
            30,
            2000,
          );

          await page.goto(`${DASHBOARD_BASE_URL}/dashboard/${SALES_DASHBOARD.code}`, {
            timeout: 30000,
            waitUntil: 'networkidle',
          });

          // Assert page title matches report code
          await expect(page).toHaveTitle(SALES_DASHBOARD.code);

          // Assert the dashboard is on the page
          await expect(page.locator('#publishedDashboard')).toBeVisible({ timeout: 10000 });

          // Run shared dashboard assertions — default "-- All --" (unfiltered)
          await assertDashboardRendersCorrectly(page, SALES_DASHBOARD.code);

          // ── Exercise the country parameter filter ──

          // Select "Germany" in the country dropdown
          await page.selectOption('#country', 'Germany');

          // Click Apply — dashboard refreshes with Germany filter, no question asked (#18)
          await page.click('#btnReloadDashboard');
          await expect(page.locator('#btnCancelReload'), 'Apply asks nothing').toHaveCount(0);

          // Wait for filtered data to load
          await page.waitForTimeout(5000);

          // Assert Germany-filtered data across all components
          await assertDashboardRendersCorrectly(page, SALES_DASHBOARD.code, 'Germany');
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
          const viewUrl = `${DASHBOARD_BASE_URL}/api/reports/preview-template?path=templates/reports/${SALES_DASHBOARD.code}/${SALES_DASHBOARD.code}-dashboard.html`;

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
          await assertDashboardRendersCorrectly(page, SALES_DASHBOARD.code);
        } finally {
          await SelfServicePortalsTestHelper.closeExternalBrowser(browser);
        }
      });

      // ── Phase 4: Cleanup ──

      ft = ConfTemplatesTestHelper.deleteTemplate(ft, SALES_DASHBOARD.code);

      ft = ConnectionsTestHelper.deleteAndAssertDatabaseConnection(
        ft,
        `db-${_.kebabCase(connectionName)}-sqlite\\.xml`,
        'sqlite',
      );

      return ft;
    },
  );
});

