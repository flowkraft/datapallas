/*
 * The address of a web page inside a dashboard, as a person gives it: copied from the browser with or without its https://, or the whole
 * piece of HTML a site hands out under "Embed".
 *
 * Pure: no React, no store.
 */

type Read = { is: "value"; value: string } | { is: "wrong"; why: string };

const LOCAL = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i;

export function readAddress(text: string): Read {
  let typed = text.trim();
  if (!typed) return { is: "value", value: "" };
  const wrong = (why: string): Read => ({ is: "wrong", why });
  if (typed.startsWith("<")) {
    const inside = /<iframe\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(typed);
    if (!inside) return wrong("There is no address in this code");
    typed = (inside[1] ?? inside[2]).trim().replace(/&amp;/g, "&");
  }
  if (typed.startsWith("//")) typed = `https:${typed}`;
  // "localhost:3000" has a port, not a scheme.
  const scheme = /^([a-z][a-z0-9+.-]*):(?!\d)/i.exec(typed)?.[1].toLowerCase();
  if (scheme && scheme !== "https" && scheme !== "http") return wrong(`An address starts with https://, not with ${scheme}:`);
  if (!scheme) {
    const site = typed.split(/[/?#]/)[0];
    if (!LOCAL.test(site) && !/^[^\s.]+(?:\.[^\s.]+)+$/.test(site)) return wrong("Give the whole address, as https://example.com");
    typed = `${LOCAL.test(site) ? "http" : "https"}://${typed}`;
  }
  try {
    const { href, hostname } = new URL(typed);
    return hostname ? { is: "value", value: href } : wrong("Give the whole address, as https://example.com");
  } catch {
    return wrong("No browser can open this address");
  }
}

/** The site of an address, which is what a page without a title is known by. */
export function siteOf(address: string): string {
  try { return new URL(address).host; } catch { return ""; }
}

/** True where a browser refuses to show the page: one that is not secure inside a dashboard that is. */
export const isShutOut = (address: string, dashboard: string): boolean => {
  const { protocol, host } = new URL(address);
  return protocol === "http:" && !LOCAL.test(host) && dashboard === "https:";
};
