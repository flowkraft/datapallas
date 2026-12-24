/**
 * Data labels (#24): the value of each bar, point and slice written on the chart (`valueLabels true` in the chart's DSL).
 * A small Chart.js plugin, registered once by `rb-chart` and quiet on every chart that does not ask for it.
 */

import { isGoal } from './chart-goal.ts';
import { formatPercent, stackPercentOn } from './stack-percent.ts';
import { numberFormatOf } from './number-settings.ts';
import { writeNumber, type NumberFormat } from './number-format.ts';

export const VALUE_LABELS_PLUGIN_ID = 'rbValueLabels';

/** The number a data point holds: a plain number, or the measured coordinate of a point object. */
export function valueOf(raw: unknown, horizontal = false): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (raw && typeof raw === 'object') {
    const point = raw as Record<string, unknown>;
    const v = horizontal ? point.x : point.y;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  }
  return null;
}

/** Whether a chart's options ask for labels. */
export function valueLabelsOn(options: unknown): boolean {
  return (options as { display?: unknown } | undefined)?.display === true;
}

/** A dataset drawn invisible (what the bars of a waterfall stand on) has nothing to say. */
export const isUnseen = (dataset: any): boolean => dataset?.backgroundColor === 'rgba(0,0,0,0)';

const PIE_TYPES = new Set(['pie', 'doughnut', 'polarArea']);

/** Where a label sits and how it is anchored, for one drawn element. */
export function labelPlacement(
  elementType: string,
  el: { x: number; y: number; base?: number; tooltipPosition?: () => { x: number; y: number } },
  horizontal: boolean,
  stacked: boolean,
): { x: number; y: number; align: CanvasTextAlign; baseline: CanvasTextBaseline } {
  if (PIE_TYPES.has(elementType) && el.tooltipPosition) {
    const p = el.tooltipPosition();
    return { x: p.x, y: p.y, align: 'center', baseline: 'middle' };
  }
  if (elementType === 'bar') {
    // What is below zero hangs down from it, and its number stands under it.
    const isBelow = typeof el.base === 'number' && (horizontal ? el.x < el.base : el.y > el.base);
    if (stacked && typeof el.base === 'number') {
      return horizontal
        ? { x: (el.x + el.base) / 2, y: el.y, align: 'center', baseline: 'middle' }
        : { x: el.x, y: (el.y + el.base) / 2, align: 'center', baseline: 'middle' };
    }
    if (horizontal) return isBelow ? { x: el.x - 4, y: el.y, align: 'right', baseline: 'middle' } : { x: el.x + 4, y: el.y, align: 'left', baseline: 'middle' };
    return isBelow ? { x: el.x, y: el.y + 4, align: 'center', baseline: 'top' } : { x: el.x, y: el.y - 4, align: 'center', baseline: 'bottom' };
  }
  return { x: el.x, y: el.y - 6, align: 'center', baseline: 'bottom' };
}

/** Labels are read at a glance and beside each other: where one of them is in the thousands none has cents, unless the author asked for them. */
function labelText(value: number, how: NumberFormat | undefined, isInThousands: boolean): string {
  const isCents = value !== 0 && Math.abs(value) < 1;
  return writeNumber(value, how?.format === 'currency' && how.decimals === undefined && !how.compact && isInThousands && !isCents ? { ...how, decimals: 0 } : how);
}

interface Box { left: number; right: number; top: number; bottom: number }

/** The place a text takes on the chart. */
function boxOf(at: { x: number; y: number; align: CanvasTextAlign; baseline: CanvasTextBaseline }, width: number): Box {
  const left = at.align === 'left' ? at.x : at.align === 'right' ? at.x - width : at.x - width / 2;
  const top = at.baseline === 'middle' ? at.y - FONT_PX / 2 : at.baseline === 'top' ? at.y : at.y - FONT_PX;
  return { left, right: left + width, top, bottom: top + FONT_PX };
}

const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const FONT_PX = 11;

/**
 * The plugin. A label that would run into another one is left out. What it wrote last is kept on the chart (`$rbValueLabels`), so a reader - a test -
 * can say which labels are on it without reading pixels.
 */
export const valueLabelsPlugin = {
  id: VALUE_LABELS_PLUGIN_ID,
  afterDatasetsDraw(chart: any, _args: unknown, options: unknown) {
    if (!valueLabelsOn(options)) {
      chart.$rbValueLabels = [];
      return;
    }
    const ctx: CanvasRenderingContext2D = chart.ctx;
    const horizontal = chart.options?.indexAxis === 'y';
    const scales = chart.options?.scales || {};
    const stacked = !!(scales.x?.stacked || scales.y?.stacked);
    // A 100% stacked chart (#25) holds shares: its labels say so.
    const percent = stackPercentOn(chart.config?.options);
    const labelled = (chart.data?.datasets || []).filter((ds: any, i: number) => chart.isDatasetVisible(i) && !isUnseen(ds) && !isGoal(ds));
    const isInThousands = labelled.some((ds: any) => (ds.data ?? []).some((v: unknown) => Math.abs(valueOf(v, horizontal) ?? 0) >= 1000));
    const written: string[] = [];
    const taken: Box[] = [];
    ctx.save();
    ctx.font = `${FONT_PX}px system-ui, sans-serif`;
    ctx.fillStyle = (chart.options?.color as string) || '#666';
    (chart.data?.datasets || []).forEach((dataset: any, i: number) => {
      if (!labelled.includes(dataset)) return;
      const meta = chart.getDatasetMeta(i);
      const elementType = PIE_TYPES.has(meta.type) ? meta.type : meta.type === 'bar' ? 'bar' : 'point';
      (meta.data || []).forEach((el: any, j: number) => {
        const value = valueOf(dataset.data?.[j], horizontal);
        if (value === null || !el || el.skip) return;
        const at = labelPlacement(elementType, el, horizontal, stacked);
        const text = percent ? formatPercent(value) : labelText(value, numberFormatOf(dataset), isInThousands);
        const box = boxOf(at, ctx.measureText(text).width);
        if (taken.some((other) => overlap(box, other))) return;
        taken.push(box);
        ctx.textAlign = at.align;
        ctx.textBaseline = at.baseline;
        ctx.fillText(text, at.x, at.y);
        written.push(text);
      });
    });
    ctx.restore();
    chart.$rbValueLabels = written;
  },
};
