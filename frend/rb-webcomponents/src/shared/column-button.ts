/**
 * The button on a column's name that opens its settings, on the Canvas: a table's header and a record's key have the same one.
 * It is drawn here and not by the Canvas, as the names are.
 */
const PENCIL = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z"/><path d="m15 5 4 4"/></svg>';

export function columnButton(id: string, field: string, title: string, open: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  Object.assign(button, { type: 'button', id, className: 'rb-col-settings', title: `Settings of ${title}`, innerHTML: PENCIL });
  button.dataset.field = field;
  button.style.cssText = 'padding:2px;border:none;border-radius:3px;background:Canvas;color:inherit;cursor:pointer;line-height:0;';
  // The header under it sorts when it is clicked, and moves when it is dragged.
  for (const event of ['mousedown', 'touchstart', 'dblclick']) button.addEventListener(event, (e) => e.stopPropagation());
  button.addEventListener('click', (e) => { e.stopPropagation(); open(); });
  return button;
}
