import { seenThrough } from './chart-colors.ts';

/**
 * The color of the page where an element stands: every layer behind it, painted one over the other. A table that takes the look of
 * its page has no ground of its own, and a column that stays while the others scroll needs one, or they show through it.
 */
export function colorUnder(element: Element): string {
  const paint = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  if (!paint) return '';
  const layers: string[] = ['white'];
  for (let e: Element | null = element; e; e = e.parentElement ?? (e.getRootNode() as ShadowRoot).host ?? null) layers.splice(1, 0, getComputedStyle(e).backgroundColor);
  for (const color of layers) {
    paint.fillStyle = color;
    paint.fillRect(0, 0, 1, 1);
  }
  const [red, green, blue] = paint.getImageData(0, 0, 1, 1).data;
  return `rgb(${red}, ${green}, ${blue})`;
}

/** What a drawing takes from the page it stands on: a canvas knows no `currentColor`. */
export interface PageColors { text: string; grid: string; page: string }

export function pageColors(element: Element): PageColors {
  const text = getComputedStyle(element).color.trim() || '#333';
  return { text, grid: seenThrough(text, 0.12), page: colorUnder(element) };
}

/** Calls back once the page has changed its colors: a theme is an attribute of the page, and one that fades from the old colors to the new
 *  ones has these at the end. Returns how to stop. */
export function onThemeChange(then: () => void): () => void {
  let isOver = false;
  const watch = new MutationObserver(() => requestAnimationFrame(async () => {
    await Promise.allSettled(document.getAnimations().filter((one) => 'transitionProperty' in one).map((one) => one.finished));
    if (!isOver) then();
  }));
  for (const page of [document.documentElement, document.body]) watch.observe(page, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
  return () => { isOver = true; watch.disconnect(); };
}
