// The goal of a chart: a line across it, a line through time, or a mark over each bar.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/chart-goal.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { applyGoal, GOAL_LINE_PLUGIN_ID, goalLinePlugin, isGoal } from './chart-goal.ts';
import { numberFormatOf, setNumberFormat } from './number-settings.ts';

const chart = (type = 'bar', options: any = {}): any => {
  const series = { label: 'Revenue', data: [50, 120] };
  setNumberFormat(series, { format: 'currency', currency: 'EUR' });
  return { type, data: { labels: ['web', 'store'], datasets: [series] }, options };
};
const withGoal = (config: any, goal: any) => { applyGoal(config, goal, '#333'); return config; };

describe('a goal that is the same everywhere', () => {
  test('is a line with its name, written as the numbers of the chart, and the axis reaches it', () => {
    const config = withGoal(chart(), { value: 200 });
    assert.deepEqual(config.options.plugins[GOAL_LINE_PLUGIN_ID], { value: 200, axis: 'y', color: '#333', text: 'Goal €200' });
    assert.equal(config.options.scales.y.suggestedMax, 200);
    assert.equal(config.data.datasets.length, 1);
  });

  test('has its cents where it has some, or where the chart was asked for them', () => {
    const cents = chart();
    setNumberFormat(cents.data.datasets[0], { format: 'currency', currency: 'EUR', decimals: 2 });
    assert.equal(withGoal(cents, { value: 200 }).options.plugins[GOAL_LINE_PLUGIN_ID].text, 'Goal €200.00');
    assert.equal(withGoal(chart(), { value: 199.5 }).options.plugins[GOAL_LINE_PLUGIN_ID].text, 'Goal €199.50');
  });

  test('a row chart is measured along x', () => {
    assert.equal(withGoal(chart('bar', { indexAxis: 'y' }), { value: 1, label: 'Budget' }).options.plugins[GOAL_LINE_PLUGIN_ID].axis, 'x');
  });

  test('a column with one and the same goal is that line too', () => {
    const config = withGoal(chart(), { values: [100, null, 100], label: 'Target' });
    assert.equal(config.options.plugins[GOAL_LINE_PLUGIN_ID].text, 'Target €100');
    assert.equal(config.data.datasets.length, 1);
  });

  test('no goal, no line', () => {
    assert.deepEqual(withGoal(chart(), { values: [null, null] }).options, {});
    assert.deepEqual(withGoal(chart(), {}).options, {});
  });
});

describe('a goal for each name', () => {
  test('is a mark over its bar', () => {
    const goal = withGoal(chart(), { values: [60, 100], label: 'Target' }).data.datasets[1];
    assert.ok(isGoal(goal));
    assert.deepEqual([goal.type, goal.showLine, goal.pointStyle, goal.data], ['line', false, 'line', [60, 100]]);
    assert.equal(numberFormatOf(goal)?.currency, 'EUR');
    assert.equal(goal.pointRadius({ chart: { chartArea: { left: 0, right: 200, top: 0, bottom: 100 } } }), 40);
  });

  test('is a dashed line through time', () => {
    const goal = withGoal(chart('line'), { values: [60, 100] }).data.datasets[1];
    assert.deepEqual([goal.showLine, goal.pointRadius, goal.borderDash], [undefined, 0, [6, 4]]);
  });
});

describe('the line itself', () => {
  const pen = () => {
    const calls: any[] = [];
    const say = (name: string) => (...args: unknown[]) => calls.push([name, ...args]);
    return { calls, ctx: { save() {}, restore() {}, beginPath() {}, stroke() {}, setLineDash() {}, measureText: () => ({ width: 40 }), moveTo: say('moveTo'), lineTo: say('lineTo'), fillText: say('fillText') } };
  };
  const on = (line: any) => {
    const { calls, ctx } = pen();
    const scale = { min: 0, max: 100, getPixelForValue: (v: number) => 100 - v };
    goalLinePlugin.afterDatasetsDraw({ ctx, scales: { x: scale, y: scale }, chartArea: { left: 10, right: 210, top: 0, bottom: 100 } }, {}, line);
    return calls;
  };

  test('goes from one side to the other, its name on it', () => {
    assert.deepEqual(on({ value: 40, axis: 'y', text: 'Goal 40' }), [['moveTo', 10, 60], ['lineTo', 210, 60], ['fillText', 'Goal 40', 170, 57]]);
    assert.deepEqual(on({ value: 40, axis: 'x', text: 'Goal 40' }), [['moveTo', 60, 0], ['lineTo', 60, 100], ['fillText', 'Goal 40', 64, 96]]);
  });

  test('is not drawn off the chart, nor on one without a goal', () => {
    assert.deepEqual(on({ value: 140, axis: 'y', text: '' }), []);
    assert.deepEqual(on(undefined), []);
  });
});
