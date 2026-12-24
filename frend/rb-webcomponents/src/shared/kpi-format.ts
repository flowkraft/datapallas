/**
 * How a trend tile writes a change, and what a tile shows for no value.
 *
 * A change of 0.0% was drawn "▼ 0.0% vs prior" in the red of a fall. A change that rounds to nothing
 * is said flat, with no arrow and no colour of its own.
 *
 * Pure, so `npm test` asks it directly - see kpi-format.test.ts.
 */
import { writeNumber } from './number-format.ts';

export type TrendTone = 'up' | 'down' | 'flat';

/** A change against the period before, as a trend tile writes it, and which way it went. */
export function trendDelta(delta: number): { text: string; tone: TrendTone } {
  const shown = `${writeNumber(Math.abs(delta), { format: 'percent', decimals: 1 })} vs prior`;
  if (Math.abs(delta) < 0.0005) return { text: shown, tone: 'flat' };
  return delta > 0 ? { text: `▲ ${shown}`, tone: 'up' } : { text: `▼ ${shown}`, tone: 'down' };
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
