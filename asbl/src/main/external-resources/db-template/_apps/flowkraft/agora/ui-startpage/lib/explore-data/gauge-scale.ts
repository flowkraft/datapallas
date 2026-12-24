/**
 * The scale of a gauge: its two ends and, for who wants them, its colored ranges. What the author leaves out follows from
 * the rest.
 *
 * This file stands in two places, word for word, because the Canvas (`ui-startpage/lib/explore-data/gauge-scale.ts`) and
 * the web components (`rb-webcomponents/src/shared/gauge-scale.ts`) are built apart. `number-format.tests.ts` fails when
 * the two differ: change both.
 *
 * Pure: no page, no text but the reason why a scale cannot be drawn.
 */

/** One colored range. The ranges that do not say where they end share the room up to the next one that does; the last one
 *  always goes to the end of the scale. Without a color it has the one of its place: bad, middling, good. */
export interface GaugeBand { to?: number; color?: string }
export interface GaugeEnds { min?: number; max?: number }
export interface GaugeScale { min: number; max: number; bands: { to: number; color: string }[] }

const [BAD, MIDDLING, GOOD] = ['#ef8c8c', '#f9d45c', '#88bf4d'];

/** The next round number, not far above the value: 18,000 gives 20,000 and 21.2 million gives 25 million. */
function roundUp(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8].find((s) => s * power >= value * (1 - 1e-9)) ?? 10;
  return Number((step * power).toPrecision(3));
}

/** The ends for a number that says nothing about them: room to grow, with the number about half way. A share ends at all of
 *  it, and a number below zero has zero in the middle. */
function endsFor(value: number, format?: string): { min: number; max: number } {
  if (format === 'percent' && value >= 0 && value <= 1) return { min: 0, max: 1 };
  if (value === 0 || (format === 'percent100' && value > 0 && value <= 100)) return { min: 0, max: 100 };
  const end = roundUp(Math.abs(value) * 2);
  return value < 0 ? { min: -end, max: end } : { min: 0, max: end };
}

/** The ends of the scale: the author's, and for the one that is left open what suits the number. */
export function gaugeEnds(value: number, given: GaugeEnds = {}, format?: string): { min: number; max: number } {
  const open = endsFor(value, format);
  const length = open.max - open.min;
  const min = given.min ?? (given.max !== undefined && given.max <= open.min ? given.max - length : open.min);
  return { min, max: given.max ?? (min >= open.max ? min + length : open.max) };
}

/** The colored ranges on a scale. `isTurned`: a high number is bad news, the colors go the other way round. */
export function gaugeBands(bands: GaugeBand[] | undefined, { min, max }: { min: number; max: number }, isTurned = false): GaugeScale['bands'] {
  if (!bands?.length) return [];
  const last = bands.length - 1;
  const step = 10 ** (Math.floor(Math.log10(max - min)) - 3);
  const said = (i: number) => (i === last ? max : bands[i].to);
  const to: number[] = [];
  bands.forEach((_, i) => {
    let next = i;
    while (typeof said(next) !== 'number') next += 1;
    const from = i === 0 ? min : to[i - 1];
    const even = from + (said(next)! - from) / (next - i + 1);
    to.push(next === i ? said(i)! : Number((Math.round(even / step) * step).toPrecision(12)));
  });
  const colors = bands.map((band, i) => band.color || (i === last ? GOOD : i === 0 ? BAD : MIDDLING));
  if (isTurned) colors.reverse();
  return to.map((end, i) => ({ to: end, color: colors[i] }));
}

/** The scale to draw, or the words that say why there is none. */
export function gaugeScale(
  value: number, given: GaugeEnds & { bands?: GaugeBand[]; higherIsWorse?: boolean }, format?: string,
): GaugeScale | string {
  const ends = gaugeEnds(value, given, format);
  if (!(ends.min < ends.max)) return `The gauge ends at ${ends.max}, which is not more than its start, ${ends.min}.`;
  const said = (given.bands ?? []).map((band) => band.to).filter((to) => typeof to === 'number') as number[];
  if (said.some((to, i) => i > 0 && !(said[i - 1] < to))) {
    return `The ranges of the gauge end at ${said.join(', ')}: each one has to end after the one before it.`;
  }
  return { ...ends, bands: gaugeBands(given.bands, ends, given.higherIsWorse === true) };
}
