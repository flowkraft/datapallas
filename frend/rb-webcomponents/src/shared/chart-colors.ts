/**
 * The color sets a chart, or a whole dashboard, is drawn in: the ones the Canvas offers, `palette` names in a chart's DSL and
 * `<rb-chart>` draws. None named is the first one.
 *
 * This file stands in two places, word for word, as `number-format.ts` does: change both.
 *
 * Pure: `npm test` asks it directly, see chart-colors.test.ts.
 */

export interface Palette { id: string; label: string; colors: readonly string[] }

export const PALETTES: readonly Palette[] = [
  { id: 'default', label: 'Default', colors: ['#509ee3', '#88bf4d', '#a989c5', '#ef8c8c', '#f9d45c', '#f2a86f', '#98d9d9', '#7172ad'] },
  { id: 'warm', label: 'Warm', colors: ['#d62728', '#ff7f0e', '#ffbb78', '#8c564b', '#e377c2', '#f7b6d2', '#bcbd22', '#dbdb8d'] },
  { id: 'cool', label: 'Cool', colors: ['#1f77b4', '#aec7e8', '#2ca02c', '#98df8a', '#9467bd', '#c5b0d5', '#17becf', '#9edae5'] },
  { id: 'pastel', label: 'Pastel', colors: ['#a8dadc', '#f4a261', '#e9c46a', '#2a9d8f', '#e76f51', '#457b9d', '#8ecae6', '#90be6d'] },
  // Greys that are seen on a white page and on a dark one.
  { id: 'mono', label: 'Mono', colors: ['#64748b', '#a3aebd', '#475569', '#c3cad5', '#7f8c9f'] },
];

/** The colors of the set with this name, or undefined for a name nobody knows. */
export const paletteOf = (id: string | undefined): readonly string[] | undefined => PALETTES.find((p) => p.id === id)?.colors;

/** `#509ee3` a step darker, for each step. */
function darker(color: string, steps: number): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return color;
  const by = 0.72 ** steps;
  return '#' + [0, 2, 4].map((at) => Math.round(parseInt(hex.slice(at, at + 2), 16) * by).toString(16).padStart(2, '0')).join('');
}

/** The color of the n-th line, bar or slice. Beyond the end of the set the same colors come again, darker each time. */
export function colorAt(colors: readonly string[], index: number): string {
  return darker(colors[index % colors.length], Math.floor(index / colors.length));
}

/** The color, seen through: `alpha` 0 is nothing, 1 is all of it. */
export function seenThrough(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  const parts = hex ? [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)) : /^rgba?\(([^)]+)\)/.exec(color)?.[1].split(/[\s,/]+/).slice(0, 3);
  if (parts) return `rgba(${parts.join(', ')}, ${alpha})`;
  // `oklch(0.84 0.01 252)`, as a page of today says it.
  const space = /^(\w+)\(([^)/]+)(?:\/[^)]*)?\)$/.exec(color);
  return space ? `${space[1]}(${space[2].trim()} / ${alpha})` : color;
}
