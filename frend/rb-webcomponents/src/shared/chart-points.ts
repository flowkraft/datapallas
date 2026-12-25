/**
 * The points of a scatter and of a bubble chart: one for each row, where its two numbers say, with the name of the row to read
 * when one points at it, and for a bubble a third number as its size.
 *
 * Pure, so `npm test` asks it directly - see chart-points.test.ts.
 */
import { writeName } from './cell-format.ts';
import { seriesName, tickWriter } from './chart-axes.ts';
import { nameForReader } from './column-titles.ts';
import { formatOfColumn, inDashboard, numberIn, writeNumber, type DashboardNumbers, type NumberFormat } from './number-format.ts';
import { numberFormatOf, numbersSaid } from './number-settings.ts';

type Row = Record<string, unknown>;
type Dict = Record<string, any>;

export interface Point { x: number; y: number; size?: number; r?: number; name?: string }
/** Which column each part of a point comes from. */
export interface PointColumns { x: string; name?: string; size?: string }

const textOf = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/** The column that names the rows: the text that is another one in every row, else the first text. */
function namesOfPoints(rows: Row[], split: string | undefined): string | undefined {
  const texts = Object.keys(rows[0]).filter((key) => key !== split && rows.some((row) => typeof row[key] === 'string'));
  return texts.find((key) => new Set(rows.map((row) => row[key])).size === rows.length) ?? texts[0];
}

export function pointsOf(settings: Dict, rows: Row[], byName: (names: string[]) => number[]): { datasets: any[]; points: PointColumns } {
  const numbers = Object.keys(rows[0]).filter((key) => rows.some((row) => numberIn(row[key]) !== null) && !rows.some((row) => typeof row[key] === 'string' && numberIn(row[key]) === null));
  const x: string = settings.labelField || numbers[0];
  const series: Dict[] = settings.datasets?.length ? settings.datasets : numbers.filter((key) => key !== x).slice(0, 1).map((field) => ({ field }));
  const split: string | undefined = settings.seriesField;
  const [name, size] = [namesOfPoints(rows, split), settings.type === 'bubble' ? (settings.bubbleSizeField as string | undefined) : undefined];
  // A row without one of its two numbers has no place.
  const drawn = (own: Row[], field: string): Point[] => own.flatMap((row) => {
    const [at, y] = [numberIn(row[x]), numberIn(row[field])];
    return at === null || y === null ? [] : [{ x: at, y, ...(size ? { size: numberIn(row[size]) ?? 0 } : {}), ...(name ? { name: textOf(row[name]) } : {}) }];
  });
  const titled = (one: Dict) => one.label || (one.field ? nameForReader(one.field) : undefined);
  const points = { x, name, size };
  if (!split || !series[0]?.field) return { points, datasets: series.map((one) => (one.field ? { ...one, label: titled(one), data: drawn(rows, one.field) } : one)) };

  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const value = textOf(row[split]);
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value)!.push(row);
  }
  const names = [...groups.keys()];
  const { field } = series[0];
  return { points, datasets: byName(names).map((i) => ({ label: names[i] || '(none)', field, splitBy: split, rbTitle: titled(series[0]), data: drawn(groups.get(names[i])!, field) })) };
}

/** The largest bubble and the smallest, in pixels: the one does not hide the others, the other is still there to point at. */
const [LARGEST, SMALLEST] = [22, 3];
/** Every bubble while no number says how large it is. */
const SAME = 6;

/** What is read as large is the bubble's area, so its radius goes with the root of its number. */
const radiusOf = (size: number | undefined, largest: number): number =>
  (size === undefined ? SAME : size <= 0 || largest <= 0 ? SMALLEST : Math.max(SMALLEST, LARGEST * Math.sqrt(size / largest)));

/**
 * Points as Chart.js draws them. `columns` says where each number comes from; data drawn already has none. `asked` is how the
 * chart writes its numbers: its `format` is that of the numbers it draws upwards, the rest holds for all three.
 */
export function asPoints(type: string, { data, options }: Dict, columns: PointColumns | undefined, isTrend: boolean, asked: NumberFormat = {}, dashboard: DashboardNumbers = {}): Dict {
  const all: Point[] = data.datasets.flatMap((ds: any) => (Array.isArray(ds.data) ? ds.data : []));
  const largest = all.reduce((most, p) => Math.max(most, p?.size ?? 0), 0);
  const datasets: any[] = type !== 'bubble' ? data.datasets.map((ds: any) => ({ pointRadius: 3.5, pointHoverRadius: 5, ...ds }))
    : data.datasets.map((ds: any) => ({ ...ds, data: (ds.data ?? []).map((p: Point) => ({ ...p, r: p.r ?? radiusOf(p.size, largest) })) }));
  if (!columns) return { type, data: { ...data, datasets }, options };

  const { format, currency, ...rest } = numbersSaid(asked);
  const said = { ...(currency ? { currency } : {}), ...(format ? {} : rest) };
  const howOf = (column: string | undefined, pick: (p: Point) => unknown): NumberFormat | undefined => {
    const values = all.map(pick);
    return column ? inDashboard({ ...formatOfColumn(column, values), ...said }, column, values, dashboard) : undefined;
  };
  const [across, bySize] = [howOf(columns.x, (p) => p.x), howOf(columns.size, (p) => p.size)];
  const isPlain = across?.format === 'number' || across?.format === 'raw';
  const titles = [...new Set(datasets.map((ds) => ds.rbTitle ?? ds.label))];
  const titleOf = (text: string) => ({ display: true, text });
  const label = (item: any) => {
    const p: Point = item.raw;
    return [
      ...(item.dataset.splitBy ? [`${nameForReader(item.dataset.splitBy)}: ${seriesName(item.dataset)}`] : []),
      `${item.dataset.rbTitle ?? item.dataset.label}: ${writeNumber(p.y, numberFormatOf(item.dataset))}`,
      `${options.scales?.x?.title?.text || nameForReader(columns.x)}: ${writeNumber(p.x, across)}`,
      ...(columns.size ? [`${nameForReader(columns.size)}: ${writeNumber(p.size, bySize)}`] : []),
    ];
  };
  const tooltip = options.plugins?.tooltip ?? {};
  const { x = {}, y = {}, ...others } = options.scales ?? {};
  if (isTrend) datasets.push(...trendOf(all));
  return {
    type,
    data: { ...data, datasets, rbNamedBy: columns.name },
    options: {
      ...options,
      plugins: { ...options.plugins, tooltip: {
        // Points on the same place are many tooltips on each other: one is said.
        filter: (_item: any, i: number) => i === 0,
        displayColors: datasets.length > 1,
        ...tooltip,
        callbacks: { title: (items: any[]) => writeName(columns.name, items[0]?.raw?.name), label, ...tooltip.callbacks },
      } },
      // Two axes of numbers: each says which one it has.
      scales: {
        ...others,
        x: { ...x, title: { ...titleOf(nameForReader(columns.x)), ...x.title }, ticks: { maxRotation: 0, autoSkipPadding: 12, ...(isPlain ? {} : { callback: tickWriter(across!) }), ...x.ticks } },
        y: { ...y, title: { ...titleOf(titles.join(', ')), ...y.title } },
      },
    },
  };
}

/** What is drawn as the line of the trend, and is no series of its own. */
export const isTrendLine = (dataset: any): boolean => dataset?.rbTrend === true;

/** The straight line that is the least away from all points together, from the first to the last of them; none where they stand above each other. */
function trendOf(points: Point[]): any[] {
  const n = points.length;
  if (n < 3) return [];
  const mean = (of: (p: Point) => number) => points.reduce((sum, p) => sum + of(p), 0) / n;
  const [mx, my] = [mean((p) => p.x), mean((p) => p.y)];
  const spread = points.reduce((sum, p) => sum + (p.x - mx) ** 2, 0);
  if (spread === 0) return [];
  const slope = points.reduce((sum, p) => sum + (p.x - mx) * (p.y - my), 0) / spread;
  const [first, last] = points.reduce(([a, b], p) => [Math.min(a, p.x), Math.max(b, p.x)], [Infinity, -Infinity]);
  const at = (x: number) => ({ x, y: my + slope * (x - mx) });
  return [{ type: 'line', rbTrend: true, data: [at(first), at(last)], pointRadius: 0, pointHoverRadius: 0, pointHitRadius: 0, borderWidth: 2, borderDash: [6, 4], order: -1, fill: false }];
}
