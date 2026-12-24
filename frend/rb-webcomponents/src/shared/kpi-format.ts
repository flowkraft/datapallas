/**
 * How a tile writes a change and a share of a goal, and what it shows for no value.
 *
 * Pure, so `npm test` asks it directly - see kpi-format.test.ts.
 */
import { writeNumber, type NumberFormat } from './number-format.ts';

/** Which way a number went. A change that rounds to nothing is flat. */
export type Direction = 'up' | 'down' | 'flat';

/**
 * How far a number moved: "16.2%", and which way. A percentage moves by points: from 34% to 36% it is "2.0 points", and 5.9%
 * would be read as those points. From zero or from a loss there is no percentage, so the amount itself is written.
 */
export function changeOf(current: number, prior: number, how: NumberFormat = {}): { text: string; direction: Direction } {
  const moved = Math.abs(current - prior);
  const points = how.format === 'percent' ? moved * 100 : how.format === 'percent100' ? moved : undefined;
  const text = points !== undefined ? `${writeNumber(points, { decimals: 1 })} points`
    : prior > 0 ? writeNumber(moved / prior, { format: 'percent', decimals: 1 })
    : writeNumber(moved, how);
  const isNothing = points !== undefined ? points < 0.05 : prior > 0 ? moved / prior < 0.0005 : moved === 0;
  return { text, direction: isNothing ? 'flat' : current > prior ? 'up' : 'down' };
}

/** How much of a goal is reached, as a progress bar writes it. 99.96% is not all of it, and a little is not nothing. */
export function shareOfGoal(share: number): string {
  const percent = share * 100;
  const isClose = percent > 0 && (percent < 1 || (percent < 100 && Math.round(percent) === 100));
  const shown = isClose ? Math.floor(percent * 10) / 10 : Math.round(percent);
  return shown === 0 && percent > 0 ? '< 0.1%' : writeNumber(shown, { format: 'percent100', decimals: isClose ? 1 : 0 });
}

/** What a number tile shows for a query that answered no value: a dash, not an empty tile. */
export const NO_VALUE = '—';
