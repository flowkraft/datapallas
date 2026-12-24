// What an e2e run does before and after its tests, and must NOT happen on a DataPallas that is in use: emptying its
// folders, loading the demo data again, stopping and starting the Agora, making and deleting connections. Each is
// answered here with "done". The tests' own steps stay as they are written.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { chromium } from '@playwright/test';

import { Place, placesOfRecipe } from './code';

/** The sample connections every DataPallas has, on the same data as the connections the tests make for themselves. */
const SAMPLE_CONNECTIONS: Record<string, string> = {
  sqlite: 'rbt-sample-northwind-sqlite-4f2',
  duckdb: 'rbt-sample-northwind-duckdb-4f2',
};

/** The recipe a dashboard demo is being built from, and the step it is at: its story, told by its own steps. */
export const recipeNow: { steps: any[]; places: Place[]; index: number } = { steps: [], places: [], index: 0 };

export function skipPreparation(): void {
  const { Helpers } = require('../utils/helpers');
  const { SelfServicePortalsTestHelper } = require('../helpers/areas/self-service-portals-test-helper');
  const { ConnectionsTestHelper } = require('../helpers/areas/connections-test-helper');
  const cubeStories = require('../helpers/cube-stories-test-helper');
  const dashboardDemos = require('../helpers/dashboard-demos-test-helper');
  const exploreData = require('../helpers/explore-data-test-helper');
  const recipeRunner = require('../helpers/dashboard-demos/recipe-runner');
  const done = async (): Promise<void> => {};

  Helpers.restoreDocumentBursterCleanState = done;
  SelfServicePortalsTestHelper.startApp = done;
  SelfServicePortalsTestHelper.stopApp = done;
  ConnectionsTestHelper.createAndAssertNewDatabaseConnection = done;
  ConnectionsTestHelper.deleteAndAssertDatabaseConnection = done;
  cubeStories.reseedCubeDemoData = done;
  dashboardDemos.reseedDashDemoData = done;

  // The specs open DataPallas's own screens only for the work skipped above: an empty page is enough.
  Helpers.browserLaunch = async () => {
    Helpers.currentBrowser = await chromium.launch();
    Helpers.currentBrowserContext = await Helpers.currentBrowser.newContext();
    Helpers.firstPage = await Helpers.currentBrowserContext.newPage();
    return { browser: Helpers.currentBrowser, context: Helpers.currentBrowserContext };
  };

  const codeOf = (_name: string, vendor: string): string => {
    const code = SAMPLE_CONNECTIONS[vendor];
    if (!code) throw new Error(`step-through has no sample connection for ${vendor}`);
    return code;
  };
  exploreData.toConnectionCode = codeOf;
  exploreData.selectConnection = async (page: any, name: string, vendor: string) => {
    await page.locator('#selectConnection').waitFor({ state: 'visible' });
    await page.locator('#selectConnection').selectOption(codeOf(name, vendor));
    await page.locator('#schemaBrowserTablesList').waitFor({ state: 'visible' });
  };

  const { runRecipe } = recipeRunner;
  recipeRunner.runRecipe = async (page: any, recipe: any, options: any = {}) => {
    Object.assign(recipeNow, { steps: recipe.steps, places: placesOfRecipe(recipe), index: 0 });
    try {
      return await runRecipe(page, recipe, {
        ...options,
        capture: async (step: any, index: number) => {
          await options.capture?.(step, index);
          recipeNow.index = index + 1;
        },
      });
    } finally {
      recipeNow.steps = [];
    }
  };
}
