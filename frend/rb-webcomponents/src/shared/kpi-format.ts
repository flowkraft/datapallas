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

/** What a number tile shows for a query that answered no value: a dash, not an empty tile. */
export const NO_VALUE = '—';
