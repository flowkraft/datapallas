// Share links for a published dashboard.
//
// A share link lets someone WITHOUT a DataPallas account open one dashboard. It is long-lived on
// purpose — a person pastes it into an email — so its protection is unguessability plus the ability
// to revoke, not a short expiry. The server stores only a hash, which is why an existing link can
// never be shown again: it is displayed once at creation, and otherwise reissued.
//
// The calls to DataPallas are in the Agora's one client of it, lib/rb-api.ts; here are what they
// carry and how the dialog writes them.

import type { ParamMeta } from "@/lib/stores/canvas-store";

/**
 * The values a link forces on every data request made with it.
 *
 * A single value for an ordinary parameter, a list for a multi-value one. Empty/absent means the
 * link shows the whole report.
 */
export type LockedParams = { [name: string]: string | string[] };

/**
 * What the link says its recipient IS — the attribute bag behind `${dp_attr_<name>}`.
 *
 * Not a lock: it names no parameter the report declares, the viewer never sees it, and any widget's
 * SQL can filter on it (`WHERE customer_id = ${dp_attr_customer_id}`). Names are lower-case
 * letters, digits and `_`, starting with a letter — the server refuses anything else, because a
 * name that cannot be written as `${dp_attr_…}` is a filter that would silently never apply.
 */
export type CallerAttributes = { [name: string]: string };

export interface ShareLink {
  id: number;
  reportId: string;
  /** null when the link never expires and can only be revoked. */
  expiresAt: string | null;
  createdAt: string;
  /** Fixed for the life of the link — to change them, create a new link and revoke this one. */
  lockedParams?: LockedParams;
  /** Who the recipient is, on the same terms. */
  attributes?: CallerAttributes;
}

/**
 * One parameter as the report declares it in `<report>-report-parameters-spec.groovy`: the same
 * flat keys as a canvas's parameters.
 *
 * Passed through to <rb-parameters> untouched, so the lock value is chosen with exactly the control
 * the viewer would get (the same select options, date picker, number box, multi-select).
 */
export type ReportParameter = ParamMeta;

/**
 * The DataPallas address a page outside this app reaches it at, which share links and the embed code
 * are written with: the Agora's DP_PUBLIC_URL setting when it is set (a reverse proxy, another host
 * name), else this page's own host with the port of the DataPallas address the Agora is configured
 * with (app/api/datapallas-address). Asked once per page.
 */
let addressPromise: Promise<string> | null = null;
export function dataPallasAddress(): Promise<string> {
  if (!addressPromise) {
    addressPromise = fetch("/api/datapallas-address", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : {}))
      .catch(() => ({}))
      .then((answer: { url?: string | null; port?: string }) =>
        answer.url || `${window.location.protocol}//${window.location.hostname}${answer.port ? `:${answer.port}` : ""}`);
  }
  return addressPromise;
}

/** Share links are relative to the DataPallas server, not to this app. */
export function absoluteShareUrl(url: string, server: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${server}${url}`;
}

/** What a web page pastes to show this dashboard: the components' script and the dashboard's tag. */
export function embedSnippet(reportId: string, token: string, server: string): string {
  return [
    `<script src="${server}/rb-webcomponents/rb-webcomponents.umd.js"></script>`,
    `<rb-report`,
    `  report-id="${reportId}"`,
    `  api-base-url="${server}/api"`,
    `  embed-token="${token}">`,
    `</rb-report>`,
  ].join("\n");
}

/** "customer_id = 4711" — what a link says its recipient is, in the links table. */
export function describeAttributes(attributes?: CallerAttributes): string {
  const entries = Object.entries(attributes ?? {});
  if (entries.length === 0) return "\u2014";
  return entries.map(([name, value]) => `${name} = ${value}`).join(", ");
}

/** "region = EU, year = 2026" — what a link's locks look like in the links table. */
export function describeLocks(lockedParams?: LockedParams): string {
  const entries = Object.entries(lockedParams ?? {});
  if (entries.length === 0) return "—";
  return entries
    .map(([name, value]) => `${name} = ${Array.isArray(value) ? value.join(", ") : value}`)
    .join(", ");
}
