/**
 * What the tiles with one number have in common, `rb-gauge`, `rb-progress` and `rb-trend`: their name on top, the way their number
 * stands there, and what stands there without one. A published `rb-value` stands in a card that looks the same
 * (`.value-card` in DashboardFileGenerator.java).
 */
import { NO_VALUE } from './kpi-format.ts';
import { numberIn } from './number-format.ts';

/** The column a tile shows: the one it is told, or the first with a number in it. */
export function numberColumn(rows: Record<string, unknown>[], told: string | undefined): string {
  const row = rows[0] ?? {};
  return told || Object.keys(row).find((key) => numberIn(row[key]) !== null) || '';
}

/** A tile with its name in it; what it shows is added below. */
export function tile(name: string, componentId: string): HTMLElement {
  const title = box('flex:none;margin-bottom:6px;font-size:11px;font-weight:600;line-height:1.375;letter-spacing:0.6px;'
    + 'text-transform:uppercase;color:color-mix(in oklab, currentColor 70%, transparent);', name);
  if (componentId) title.id = `tileTitle-${componentId}`;
  return box('display:flex;flex-direction:column;justify-content:center;height:100%;padding:8px;box-sizing:border-box;'
    + 'font-family:inherit;', title);
}

/** The number of a tile; a dash when there is none. */
export const figure = (text: string = NO_VALUE): HTMLElement =>
  box('font-size:22px;font-weight:600;line-height:1.1;color:inherit;overflow-wrap:anywhere;', text);

/** A few pale words beside or under the number. */
export const note = (text: string): HTMLElement =>
  box('font-size:12px;color:color-mix(in oklab, currentColor 60%, transparent);', text);

export function box(style: string, ...inside: (string | Node)[]): HTMLElement {
  const el = document.createElement('div');
  el.style.cssText = style;
  el.append(...inside);
  return el;
}
