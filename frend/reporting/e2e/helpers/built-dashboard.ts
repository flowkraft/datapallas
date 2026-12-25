// ═══════════════════════════════════════════════════════════════════════════════
// built-dashboard.ts
// A dashboard a test builds the way a person does, and what its published page answers.
//
//   const dashboard = await buildDashboard(page, [ …steps… ]);
//   await dashboard.open({ value: 2, chart: 1 });
//   const [revenue] = await dashboard.rowsOf('revenue');
//
// The steps are the words the Dashboard Demos are written in (`dashboard-demos/recipe.ts`), done by the same runner. Every widget has a key in
// them, and is asked for by it afterwards: no test counts tiles to find its own.
// ═══════════════════════════════════════════════════════════════════════════════

import { expect, type Page } from '@playwright/test';

import type { Step } from './dashboard-demos/recipe';
import { runSteps } from './dashboard-demos/recipe-runner';
import { canvasComponentId, expectPublishedTiles, type WidgetState } from './dashboard-test-helper';
import { publishDashboard } from './explore-data-test-helper';

const SERVER_URL = 'http://localhost:9090';

export type Row = Record<string, unknown>;

export interface BuiltDashboard {
  canvasId: string;
  reportId: string;
  url: string;
  /** The name each widget has on the published page, by its key in the steps. */
  componentIds: Record<string, string>;
  /** Opens the published page and finds on it exactly these tiles, each one a widget of the canvas. */
  open(tiles: Record<string, number>): Promise<void>;
  /** The rows a widget of the published page draws, with these values of the dashboard's filters. */
  rowsOf(key: string, filters?: Record<string, string | number>): Promise<Row[]>;
}

/** Does the steps on the canvas that is open, publishes it, and says where to find what was built. */
export async function buildDashboard(page: Page, steps: Step[]): Promise<BuiltDashboard> {
  await runSteps(page, steps, 'the dashboard');
  return publishedFrom(page, steps.flatMap((step) => ('key' in step ? [step.key] : [])));
}

/** Publishes the canvas that is open. `keys`: what the test calls its widgets, in the order they were added. */
export async function publishedFrom(page: Page, keys: string[]): Promise<BuiltDashboard> {
  const canvasId = page.url().split('/').pop()!;
  const { reportId, dashboardUrl } = await publishDashboard(page);
  const canvas: { state: string } = await (await page.request.get(`${SERVER_URL}/api/canvases/${canvasId}`)).json();
  const widgets = JSON.parse(canvas.state).widgets as WidgetState[];
  expect(widgets, 'every widget of the test is on the canvas, and no other').toHaveLength(keys.length);
  const componentIds = Object.fromEntries(keys.map((key, i) => [key, canvasComponentId(widgets[i])]));
  const byType: Record<string, string[]> = {};
  for (const widget of widgets) (byType[widget.type] ??= []).push(canvasComponentId(widget));

  return {
    canvasId, reportId, url: dashboardUrl, componentIds,
    async open(tiles) {
      await page.goto(dashboardUrl);
      await page.waitForLoadState('networkidle');
      await expectPublishedTiles(page, byType, tiles);
    },
    rowsOf(key, filters = {}) {
      const asked = new URLSearchParams({ componentId: componentIds[key] });
      for (const [filter, value] of Object.entries(filters)) asked.set(filter, String(value));
      // Asked by the page itself, as its own tiles do.
      return page.evaluate(async ([report, query]) => {
        const answer = await (await fetch(`/api/reports/${report}/data?${query}`)).json();
        return answer.data as Row[];
      }, [reportId, asked.toString()]);
    },
  };
}
