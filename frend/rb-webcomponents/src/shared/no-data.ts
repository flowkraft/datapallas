/**
 * What a tile of a dashboard says when its query answers no rows (#30): the words its author wrote in the Canvas (`data-no-data` on its
 * grid item), else the ones the Canvas shows. Each time its widget says what it fetched (`dataFetched`), an empty answer puts the words
 * (`tileNoData-<component id>`) in the widget's place, and an answer with rows brings it back. A cube keeps its place: its field tree is
 * the way back from a question without an answer.
 */
import { DATA_WIDGET_TAGS } from './slicer-selections.ts';

export const NO_DATA_ATTR = 'data-no-data';
/** A tile of a dashboard made on the Canvas. */
const TILE = '.grid-item';
export const NO_ROWS = 'No rows to show.';

/** How many rows a widget says it fetched, or null when it does not say. */
export function rowsFetched(detail: unknown): number | null {
  const d = detail as { data?: unknown; totalRows?: unknown } | undefined;
  if (Array.isArray(d?.data)) return d!.data.length;
  if (typeof d?.totalRows === 'number') return d.totalRows;
  return null;
}

/** Show the words, or take them away, for one widget of a tile. */
export function showNoData(item: Element, widget: HTMLElement, rows: number | null): void {
  const message = item.getAttribute(NO_DATA_ATTR) || NO_ROWS;
  const id = `tileNoData-${widget.getAttribute('component-id') ?? ''}`;
  let box = item.querySelector(`[id="${id}"]`) as HTMLElement | null;
  if (rows === 0) {
    if (!box) {
      box = item.ownerDocument.createElement('div');
      box.id = id;
      box.className = 'rb-no-data';
      box.setAttribute('style', 'padding: 12px; font-size: 13px; text-align: center;');
      item.appendChild(box);
    }
    box.textContent = message;
    // A gauge, a progress bar and a trend write their name themselves: without it nobody knows what there is none of.
    const name = widget.querySelector('[id^="tileTitle-"]');
    if (name) box.prepend(name.cloneNode(true));
    widget.style.display = 'none';
  } else if (rows !== null) {
    box?.remove();
    widget.style.display = '';
  }
}

/** Listen to every data widget that stands in a tile, and to the ones that replace them. */
export function wireNoData(root: Element | null | undefined): void {
  if (!root || (root as any).__rbNoData) return;
  (root as any).__rbNoData = true;
  const heard = new WeakSet<Element>();
  const listen = (widget: Element) => {
    const item = widget.closest(`[${NO_DATA_ATTR}], ${TILE}`);
    if (!item || heard.has(widget) || widget.matches('rb-cube-renderer')) return;
    heard.add(widget);
    widget.addEventListener('dataFetched', (event: Event) =>
      showNoData(item, widget as HTMLElement, rowsFetched((event as CustomEvent).detail)));
  };
  root.querySelectorAll(DATA_WIDGET_TAGS).forEach(listen);
  new MutationObserver((changes) => {
    for (const change of changes) {
      change.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) return;
        if (node.matches(DATA_WIDGET_TAGS)) listen(node);
        node.querySelectorAll(DATA_WIDGET_TAGS).forEach(listen);
      });
    }
  }).observe(root, { childList: true, subtree: true });
}
