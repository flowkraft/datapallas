/**
 * The look of the page for a locked frame, which knows nothing of the page around it: without it the frame is black text on a dark
 * dashboard. Its text, its ground and its font are those the widget has where it stands, and the names of the theme's colors mean the same
 * in it as around it. `--color-1` to `--color-8` are the colors the charts of the dashboard are drawn in.
 */
import { colorAt } from './chart-colors.ts';
import { colorUnder } from './color-under.ts';

/** The colors of the theme a person may name in their HTML, those that the page has. */
const OF_THE_THEME = [
  '--color-base-200', '--color-base-300', '--color-primary', '--color-primary-content', '--color-secondary', '--color-accent',
  '--color-info', '--color-success', '--color-warning', '--color-error',
];

/** Nothing of the page may end the rule it stands in, or the style. */
const isPlain = (value: string) => value !== '' && !/[<>{};]/.test(value);

export function lookOf(element: Element, chartColors: readonly string[]): string {
  const style = getComputedStyle(element);
  const names: Record<string, string> = { '--color-base-100': colorUnder(element), '--color-base-content': style.color };
  for (const name of OF_THE_THEME) names[name] = style.getPropertyValue(name).trim();
  for (let i = 0; i < 8; i++) names[`--color-${i + 1}`] = colorAt(chartColors, i);
  const rules = (all: Record<string, string>) => Object.entries(all).filter(([, value]) => isPlain(value)).map(([name, value]) => `${name}:${value}`).join(';');
  // The frame is drawn on what is behind it only while both have the same scheme: another one gets a ground of its own from the browser.
  return `:root{${rules({ 'color-scheme': style.colorScheme, ...names })}}`
    + `html,body{height:100%}body{${rules({ margin: '0', background: 'transparent', color: style.color, 'font-family': style.fontFamily, 'font-size': style.fontSize, 'line-height': '1.5' })}}`
    // A dashboard is printed black on white, whatever its theme; a bar that is only a ground keeps it.
    + '@media print{:root{--color-base-content:#000;print-color-adjust:exact}body{color:#000}}';
}
