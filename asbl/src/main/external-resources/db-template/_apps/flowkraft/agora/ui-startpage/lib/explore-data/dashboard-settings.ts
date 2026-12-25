// What is said once for a whole dashboard, in its settings: its currency, how its numbers and dates are written, its colors, how
// often it asks its data again. A widget follows it for whatever it does not say itself.
import type { DashboardSettings } from "@/lib/stores/canvas-store";

/** The settings with some of them changed. One that is as it comes is not kept: no decimals said, numbers in full, our own colors. */
export function withDashboard(settings: DashboardSettings, change: DashboardSettings): DashboardSettings {
  const all = Object.entries({ ...settings, ...change });
  return Object.fromEntries(all.filter(([part, value]) => value !== undefined && value !== "" && value !== false && !(part === "palette" && value === "default")));
}

const KEY = "rb-last-dashboard";
/** What one dashboard passes on to the next. How often it asks its data again is its own. */
const PASSED_ON = ["currency", "decimals", "compact", "locale", "palette"] as const;

/** What the next dashboard of the person at this browser starts with: what they said last, on whichever dashboard. What a sample came
 *  with is nobody's choice, and is not among it. */
export function lastDashboard(): DashboardSettings {
  try {
    const said = JSON.parse(localStorage.getItem(KEY) ?? "{}") as DashboardSettings;
    return Object.fromEntries(PASSED_ON.filter((part) => said[part] !== undefined).map((part) => [part, said[part]]));
  } catch {
    return {}; // no storage, or something else in it
  }
}

/** A person changed the settings of a dashboard: what is another value now is what they want, or do not want any more. */
export function rememberDashboard(before: DashboardSettings, now: DashboardSettings): void {
  const changed = PASSED_ON.filter((part) => before[part] !== now[part]);
  if (changed.length === 0) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...lastDashboard(), ...Object.fromEntries(changed.map((part) => [part, now[part]])) }));
  } catch { /* storage not available */ }
}

const CONNECTION = "rb-last-connection";
/** The connection a person at this browser picked last: the next dashboard asks it too. */
export function lastConnection(): string | null {
  try { return localStorage.getItem(CONNECTION); } catch { return null; }
}
export function rememberConnection(code: string): void {
  try { if (code) localStorage.setItem(CONNECTION, code); } catch { /* storage not available */ }
}

/** The languages a dashboard can be written in: those most readers of one are at home in. Any other one can stand in the canvas. */
const LANGUAGES = ["en-US", "en-GB", "de-DE", "de-CH", "fr-FR", "es-ES", "it-IT", "pt-BR", "nl-NL", "pl-PL", "sv-SE", "ja-JP", "en-IN"];

/** Each of them as its numbers and dates look: "1.234,56 · 30. Sept. 2026 · German (Germany)". */
export function writings(set: string | undefined): { value: string; label: string }[] {
  const names = new Intl.DisplayNames(["en"], { type: "language" });
  const day = new Date(2026, 8, 30);
  const how = { year: "numeric", month: "short", day: "numeric" } as const;
  return [...LANGUAGES, ...(set && !LANGUAGES.includes(set) ? [set] : [])].map((tag) => ({
    value: tag,
    label: `${(1234.56).toLocaleString(tag)} · ${day.toLocaleDateString(tag, how)} · ${names.of(tag)}`,
  }));
}
