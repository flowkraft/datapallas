/**
 * What a dashboard says once for all its widgets: the currency of its money, how its numbers are written, the colors of its charts.
 * It stands as attributes on the element around them (`data-currency="EUR"`), on a published page and on the Canvas alike, and
 * each widget reads it there for whatever it does not say itself.
 */
import { writeLike, type DashboardNumbers } from './number-format.ts';

export interface DashboardValues extends DashboardNumbers {
  /** The set of colors its charts are drawn in. */
  palette?: string;
}

/** The element around the widgets of a dashboard. */
export const DASHBOARD_ROOT = '.rb-dashboard-root, [data-dashboard]';
const SAID = ['data-currency', 'data-decimals', 'data-compact', 'data-locale', 'data-palette'];

/** The dashboard an element stands on, also from inside a component that keeps its inside to itself. */
function rootOf(el: Element): Element | null {
  const host = (el.getRootNode?.() as ShadowRoot | undefined)?.host;
  return el.closest(DASHBOARD_ROOT) ?? (host ? rootOf(host) : null);
}

/** What the attributes of a dashboard say. A value that cannot be one is not said. */
export function dashboardValues(root: Pick<Element, 'getAttribute'>): DashboardValues {
  const said = (name: string) => root.getAttribute(name)?.trim() ?? '';
  const decimals = said('data-decimals');
  return {
    ...(/^[a-z]{3}$/i.test(said('data-currency')) ? { currency: said('data-currency').toUpperCase() } : {}),
    ...(/^\d+$/.test(decimals) ? { decimals: Math.min(Number(decimals), 10) } : {}),
    ...(said('data-compact') === 'true' ? { compact: true } : {}),
    ...(said('data-palette') ? { palette: said('data-palette') } : {}),
  };
}

/** How many widgets go by their dashboard now. The page writes like it for as long as there is one. */
let followers = 0;

/** Tells a widget what its dashboard says, at once when it says anything, and again whenever that changes. Returns how to stop. */
export function followDashboard(el: Element, tell: (values: DashboardValues) => void): () => void {
  const root = rootOf(el);
  if (!root) return () => {};
  const read = () => {
    writeLike(root.getAttribute('data-locale') ?? undefined);
    tell(dashboardValues(root));
  };
  if (SAID.some((name) => root.hasAttribute(name))) read();
  followers++;
  const watch = new MutationObserver(read);
  watch.observe(root, { attributes: true, attributeFilter: SAID });
  return () => {
    watch.disconnect();
    if (--followers === 0) writeLike(undefined);
  };
}
