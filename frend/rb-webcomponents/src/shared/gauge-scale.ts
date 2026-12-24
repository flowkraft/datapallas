/**
 * The scale of a gauge: its ends and its colored bands.
 *
 * What the author leaves out follows from the rest: the ends from the number, so the needle is never stuck at
 * one of them, and the three bands from the ends, in equal parts.
 */
export interface GaugeBand { to: number; color: string }
export interface GaugeScale { min: number; max: number; bands: GaugeBand[] }

const COLORS = ['#ef8c8c', '#f9d45c', '#88bf4d'];

/** The next round number, not far above the value: 18,000 gives 20,000 and 21.2 million gives 25 million. */
function roundUp(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8].find((step) => step * power >= value * (1 - 1e-9)) ?? 10) * power;
}

/** The scale to draw, or the words that say why there is none. */
export function gaugeScale(value: number, given: { min?: number; max?: number; bands?: GaugeBand[] }): GaugeScale | string {
  const max = given.max ?? (value <= 100 && (given.min ?? 0) < 100 ? 100 : roundUp(Math.max(Math.abs(value), Math.abs(given.min ?? 0)) * 2));
  const min = given.min ?? (value < 0 ? -roundUp(Math.abs(value) * 2) : 0);
  if (!(min < max)) return `The gauge ends at ${max}, which is not more than its start, ${min}.`;
  const own = given.bands?.length ? given.bands : null;
  if (own?.some((band, i) => i > 0 && !(own[i - 1].to < band.to))) {
    return `The bands of the gauge end at ${own.map((band) => band.to).join(', ')}: each one has to end after the one before it.`;
  }
  return { min, max, bands: own ?? COLORS.map((color, i) => ({ to: min + ((max - min) * (i + 1)) / COLORS.length, color })) };
}
