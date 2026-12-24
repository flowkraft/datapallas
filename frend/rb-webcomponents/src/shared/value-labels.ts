/**
 * What is written on the drawing itself (`valueLabels` in the chart's DSL): the number of each bar, the share of each slice, the
 * name of each point. A small Chart.js plugin, registered once by `rb-chart` and quiet on every chart that has none.
 */

import { isGoal } from './chart-goal.ts';
import { amountsOf, areShares, isSlices, shareOf, writeShare } from './chart-parts.ts';
import { isTrendLine } from './chart-points.ts';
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

/** What is written: the number, its share of all (of the first step in a funnel), or both. */
export type LabelText = 'number' | 'percent' | 'both';

type Place = { x: number; y: number; align: CanvasTextAlign; baseline: CanvasTextBaseline };

/** Where a label sits and how it is anchored, for one drawn bar or point. `isInside`: in the middle of its bar. */
export function labelPlacement(
  elementType: string, el: { x: number; y: number; base?: number; options?: { radius?: number } }, horizontal: boolean, isInside: boolean,
): Place {
  if (elementType !== 'bar') {
    // Above its point, and above the whole bubble.
    return { x: el.x, y: el.y - 6 - (elementType === 'bubble' ? el.options?.radius ?? 0 : 0), align: 'center', baseline: 'bottom' };
  }
  if (isInside && typeof el.base === 'number') {
    return horizontal
      ? { x: (el.x + el.base) / 2, y: el.y, align: 'center', baseline: 'middle' }
      : { x: el.x, y: (el.y + el.base) / 2, align: 'center', baseline: 'middle' };
  }
  // What is below zero hangs down from it, and its number stands under it.
  const isBelow = typeof el.base === 'number' && (horizontal ? el.x < el.base : el.y > el.base);
  if (horizontal) return isBelow ? { x: el.x - 4, y: el.y, align: 'right', baseline: 'middle' } : { x: el.x + 4, y: el.y, align: 'left', baseline: 'middle' };
  return isBelow ? { x: el.x, y: el.y + 4, align: 'center', baseline: 'top' } : { x: el.x, y: el.y - 4, align: 'center', baseline: 'bottom' };
}

/** Where the name of a point can stand: above it, else under it, else on its right or on its left. */
function aroundPoint(above: Place, { x, y }: { x: number; y: number }): Place[] {
  const away = y - above.y;
  return [
    above, { ...above, y: y + away, baseline: 'top' },
    { x: x + away, y, align: 'left', baseline: 'middle' }, { x: x - away, y, align: 'right', baseline: 'middle' },
  ];
}

/** The middle of a slice, and how much room there is: along its width and from its inner to its outer edge. */
function sliceRoom(el: any): Place & { along: number; across: number } {
  const { x, y, startAngle, endAngle, innerRadius, outerRadius } = el;
  const at = innerRadius + (outerRadius - innerRadius) * (innerRadius > 0 ? 0.5 : 0.65);
  const [middle, turn] = [(startAngle + endAngle) / 2, Math.min(endAngle - startAngle, Math.PI)];
  return {
    x: x + Math.cos(middle) * at, y: y + Math.sin(middle) * at, align: 'center', baseline: 'middle',
    along: 2 * at * Math.sin(turn / 2), across: outerRadius - innerRadius,
  };
}

/** Text that is read on this color: light on a dark one, dark on a light one. */
export function textOn(color: unknown, otherwise: string): string {
  const text = String(color ?? '');
  const hex = /^#([0-9a-f]{6})$/i.exec(text)?.[1];
  const parts = hex ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) : /^rgba?\(/.test(text) ? (text.match(/[\d.]+/g) ?? []).map(Number) : [];
  // A color one sees through is as light or as dark as the page behind it.
  if (parts.length < 3 || (parts[3] ?? 1) < 0.7) return otherwise;
  return 0.299 * parts[0] + 0.587 * parts[1] + 0.114 * parts[2] > 130 ? '#1f2937' : '#ffffff';
}

/** Labels are read at a glance and beside each other: where one of them is in the thousands none has cents, unless the author asked for them. */
function labelText(value: number, how: NumberFormat = {}, isInThousands: boolean): string {
  const isCents = value !== 0 && Math.abs(value) < 1;
  const isAmount = how.format === undefined || how.format === 'number' || how.format === 'currency';
  return writeNumber(value, isAmount && how.decimals === undefined && !how.compact && isInThousands && !isCents ? { ...how, decimals: 0 } : how);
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
const LINE_PX = 13;

/** What one element of a series says: its number, its share, both, or the name of its point. */
function textsOf(chart: any, dataset: any, index: number, text: LabelText, isInThousands: boolean): string[] {
  const horizontal = chart.options?.indexAxis === 'y';
  const point = dataset.data?.[index];
  if (point && typeof point === 'object' && point.name) return [point.name];
  const value = valueOf(amountsOf(dataset)[index], horizontal);
  if (value === null) return [];
  // A 100% stacked chart (#25) holds shares: its labels say so.
  if (stackPercentOn(chart.config?.options)) return [formatPercent(value)];
  const share = text === 'number' ? undefined : shareOf(chart, dataset, index);
  const number = labelText(value, numberFormatOf(dataset), isInThousands);
  if (share === undefined) return [number];
  if (text === 'percent') return [writeShare(share)];
  return areShares(chart, dataset) ? [number] : [number, writeShare(share)];
}

/** With more points than this only a few names find a place at all: they keep away from each other, not from every point. */
const POINTS_KEPT_FREE = 500;

/** The room the points of a chart take, each with its element. The name of one never stands on another. */
function pointsOn(chart: any, datasets: any[]): { el: any; box: Box }[] {
  const els = datasets.flatMap((ds) => (ds.data?.some((p: any) => p?.name) ? chart.getDatasetMeta(chart.data.datasets.indexOf(ds)).data ?? [] : []));
  if (els.length > POINTS_KEPT_FREE) return [];
  return els.map((el: any) => {
    const r = (el.options?.radius ?? 3) * 0.9;
    return { el, box: { left: el.x - r, right: el.x + r, top: el.y - r, bottom: el.y + r } };
  });
}

/**
 * The plugin. A label that would run into another one, or out of its slice, is left out. What it wrote last is kept on the chart
 * (`$rbValueLabels`), so a reader - a test - can say which labels are on it without reading pixels.
 */
export const valueLabelsPlugin = {
  id: VALUE_LABELS_PLUGIN_ID,
  afterDatasetsDraw(chart: any, _args: unknown, options: any) {
    if (!valueLabelsOn(options)) {
      chart.$rbValueLabels = [];
      return;
    }
    const ctx: CanvasRenderingContext2D = chart.ctx;
    const horizontal = chart.options?.indexAxis === 'y';
    const scales = chart.options?.scales || {};
    const stacked = !!(scales.x?.stacked || scales.y?.stacked);
    const onPage = (chart.options?.color as string) || '#666';
    const labelled = (chart.data?.datasets || []).filter((ds: any, i: number) => chart.isDatasetVisible(i) && !isGoal(ds) && !isTrendLine(ds));
    const isInThousands = labelled.some((ds: any) => amountsOf(ds).some((v: unknown) => Math.abs(valueOf(v, horizontal) ?? 0) >= 1000));
    const written: string[] = [];
    const taken: Box[] = [];
    const points = pointsOn(chart, labelled);
    /** Writes a text at the first of these places that has room for it, and never half outside of the chart. A name (it has several
     *  places) does not stand on the numbers of an axis either. */
    const write = (text: string, places: Place[], color: string, own?: unknown) => {
      const width = ctx.measureText(text).width;
      const [left, bottom]: [number, number] = places.length > 1 && chart.chartArea ? [chart.chartArea.left, chart.chartArea.bottom] : [0, Infinity];
      const inside = (at: Place): Place => (at.align === 'center' && chart.width > left + width ? { ...at, x: Math.min(Math.max(at.x, left + width / 2 + 1), chart.width - width / 2 - 1) } : at);
      const isFree = (box: Box) => (left === 0 || box.left >= left) && box.bottom <= bottom && !taken.some((other) => overlap(box, other)) && !points.some((point) => point.el !== own && overlap(box, point.box));
      const at = places.map(inside).find((place) => isFree(boxOf(place, width)));
      if (!at) return;
      taken.push(boxOf(at, width));
      ctx.fillStyle = color;
      ctx.textAlign = at.align;
      ctx.textBaseline = at.baseline;
      ctx.fillText(text, at.x, at.y);
      written.push(text);
    };
    ctx.save();
    ctx.font = `${FONT_PX}px system-ui, sans-serif`;
    (chart.data?.datasets || []).forEach((dataset: any, i: number) => {
      if (!labelled.includes(dataset)) return;
      const meta = chart.getDatasetMeta(i);
      // Where all the steps of a waterfall end is the number people look for: its label has the first choice of a place.
      const total: number | undefined = chart.data.rbTotalIndex;
      const inOrder: [any, number][] = (meta.data || []).map((el: any, j: number) => [el, j]);
      inOrder.sort(([, a], [, b]) => Number(b === total) - Number(a === total));
      inOrder.forEach(([el, j]) => {
        if (!el || el.skip || (isSlices(meta.type) && chart.getDataVisibility?.(j) === false)) return;
        const texts = textsOf(chart, dataset, j, options.text ?? 'number', isInThousands);
        if (texts.length === 0) return;
        const own = Array.isArray(dataset.backgroundColor) ? dataset.backgroundColor[j] : dataset.backgroundColor;

        if (isSlices(meta.type)) {
          // Both of them, else the one that fits, else nothing: a thin slice has its share in the legend's tooltip.
          const room = sliceRoom(el);
          const fits = (lines: string[]) => {
            const width = Math.max(...lines.map((text) => ctx.measureText(text).width));
            return width <= room.across - 4 && width <= Math.max(room.along - 4, LINE_PX * 2) && lines.length * LINE_PX <= room.along;
          };
          const lines = fits(texts) ? texts : fits(texts.slice(-1)) ? texts.slice(-1) : [];
          lines.forEach((text, n) => write(text, [{ ...room, y: room.y + (n - (lines.length - 1) / 2) * LINE_PX }], textOn(own, onPage)));
          return;
        }
        const text = texts.length > 1 ? `${texts[0]} (${texts[1]})` : texts[0];
        const isFunnel = dataset.rbOfFirst === true;
        const isOutside = isFunnel && ctx.measureText(text).width > Math.abs(el.x - el.base) - 8;
        const isInside = (stacked || isFunnel) && !isOutside;
        const at = isOutside ? { x: Math.max(el.x, el.base) + 6, y: el.y, align: 'left' as const, baseline: 'middle' as const } : labelPlacement(meta.type, el, horizontal, isInside);
        write(text, dataset.data[j]?.name ? aroundPoint(at, el) : [at], isInside && meta.type === 'bar' ? textOn(own, onPage) : onPage, el);
      });
    });
    ctx.restore();
    chart.$rbValueLabels = written;
  },
};
