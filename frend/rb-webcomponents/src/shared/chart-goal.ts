/**
 * The goal of a chart: one line across it for a goal that is the same everywhere, a dashed line through time for one that is
 * not, and a mark over each bar where every name has its own.
 *
 * Pure but for the line, which is drawn on the chart's canvas - see chart-goal.test.ts.
 */
import { numberFormatOf, setNumberFormat } from './number-settings.ts';
import { writeNumber, writeTick } from './number-format.ts';

export const GOAL_LINE_PLUGIN_ID = 'rbGoalLine';

export interface Goal { value?: number; values?: (number | null)[]; label?: string }

/** What a goal is drawn with: a line, or marks. */
export const isGoal = (dataset: any): boolean => dataset?.rbGoal === true;

/** The goal on every bar and moment, or undefined where they differ. */
function sameEverywhere(values: (number | null)[]): number | undefined {
  const said = values.filter((v): v is number => v !== null);
  return said.length > 0 && said.every((v) => v === said[0]) ? said[0] : undefined;
}

/** Puts the goal on a built chart, in place. Its numbers are written as those of the first series. */
export function applyGoal(config: any, goal: Goal, color: string): void {
  const value = goal.value ?? (goal.values && sameEverywhere(goal.values));
  const own = goal.values?.some((v) => v !== null) ? goal.values : undefined;
  if (value === undefined && !own) return;
  const options = (config.options = { ...(config.options || {}) });
  const isRow = options.indexAxis === 'y';
  const label = goal.label || 'Goal';

  if (value !== undefined) {
    const axis = isRow ? 'x' : 'y';
    const scale = options.scales?.[axis] ?? {};
    options.scales = { ...options.scales, [axis]: {
      ...scale, suggestedMin: Math.min(value, scale.suggestedMin ?? value), suggestedMax: Math.max(value, scale.suggestedMax ?? value),
    } };
    const how = numberFormatOf(config.data.datasets?.[0]);
    // A round goal is written as somebody says it, €2,500,000: cents only where they are asked for.
    const text = Number.isInteger(value) && how?.decimals === undefined ? writeTick(value, how) : writeNumber(value, how);
    options.plugins = { ...options.plugins, [GOAL_LINE_PLUGIN_ID]: { value, axis, color, text: `${label} ${text}` } };
    return;
  }

  const isTime = config.type === 'line';
  const dataset = {
    // Over the bars and the lines, not under them.
    type: 'line', label, data: own, rbGoal: true, order: -1, stack: 'goal', fill: false,
    borderColor: color, backgroundColor: color, borderWidth: 2, borderDash: [6, 4],
    ...(isRow ? { indexAxis: 'y' } : {}),
    // A bar has a mark across its whole width; between two names there is nothing to connect.
    ...(isTime ? { pointRadius: 0 } : {
      showLine: false, pointStyle: 'line', rotation: isRow ? 90 : 0,
      pointRadius: (ctx: any) => {
        const area = ctx.chart?.chartArea;
        const length = area ? (isRow ? area.bottom - area.top : area.right - area.left) : 0;
        return Math.max(4, (length / Math.max(1, own!.length)) * 0.4);
      },
    }),
  };
  setNumberFormat(dataset, numberFormatOf(config.data.datasets?.[0]) ?? {});
  config.data = { ...config.data, datasets: [...config.data.datasets, dataset] };
}

/** The line of a goal that is the same everywhere, from one side of the chart to the other, with its name on it. */
export const goalLinePlugin = {
  id: GOAL_LINE_PLUGIN_ID,
  afterDatasetsDraw(chart: any, _args: unknown, line: any) {
    const scale = chart.scales?.[line?.axis];
    if (!scale || typeof line.value !== 'number' || line.value < scale.min || line.value > scale.max) return;
    const { ctx, chartArea: area } = chart;
    const at = scale.getPixelForValue(line.value);
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = line.color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    if (line.axis === 'x') { ctx.moveTo(at, area.top); ctx.lineTo(at, area.bottom); } else { ctx.moveTo(area.left, at); ctx.lineTo(area.right, at); }
    ctx.stroke();
    ctx.font = '11px system-ui, sans-serif';
    const width = ctx.measureText(line.text).width;
    if (line.axis === 'x') {
      ctx.textBaseline = 'bottom';
      ctx.fillText(line.text, at + 4 + width > area.right ? at - 4 - width : at + 4, area.bottom - 4);
    } else {
      ctx.textBaseline = at - 14 < area.top ? 'top' : 'bottom';
      ctx.fillText(line.text, area.right - width, at + (at - 14 < area.top ? 4 : -3));
    }
    ctx.restore();
  },
};
