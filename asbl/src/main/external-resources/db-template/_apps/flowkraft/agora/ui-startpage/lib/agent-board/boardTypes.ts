/** What the screens know about a Kanban board (client-safe: no file access here; the reader is src/services/agent-board/boardReader.ts). */
import { COLUMNS, type BoardInfo, type ColumnKey } from "./boardFormat";

export { BOARD_AGENTS, COLUMNS, dependency, type BoardInfo, type Boards, type Card, type ColumnKey, type PlanLink } from "./boardFormat";

/** Each board keeper's colour: the edge of its cards, so the team board tells them apart at a glance (the avatar says who, too). */
export const BOARD_COLORS: Record<string, string> = { athena: "#7c3aed", hephaestus: "#c2410c", hermes: "#0369a1", apollo: "#b45309" };
export const colorOf = (agent: string) => BOARD_COLORS[agent] ?? "#6b7280";

export const limitOf = (key: ColumnKey) => COLUMNS.find((c) => c.key === key)?.limit;
/** What counts against a column's limit: every card, blocked ones too (a blocked card keeps its place), except an Expedite card, which bypasses the limit. */
export const limitCount = (b: BoardInfo, key: ColumnKey) => b[key].filter((c) => c.cls !== "expedite").length;
export const overLimit = (b: BoardInfo, key: ColumnKey) => { const l = limitOf(key); return l !== undefined && limitCount(b, key) > l; };
export const blockedCount = (b: BoardInfo) => b.todo.concat(b.doing).filter((c) => c.blockedBy).length;

/** The service level expectation: a card in Doing is done in 6 days or less; from day 5 on it is flagged, past day 6 it is late. */
export const SLE_DAYS = 6;
const dayOf = (stamp: string) => { const m = /(\d{4})-(\d\d)-(\d\d)/.exec(stamp); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : NaN; };
/** Whole days from the STARTED stamp to now (0 = started today). */
export const daysSince = (stamp: string, now = Date.now()) => { const t = new Date(now); return Math.round(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 86400000 - dayOf(stamp)); };
/** Days from STARTED to CLOSED of a finished card (0 = the same day). */
export const cycleDays = (started: string, closed: string) => Math.round(dayOf(closed) - dayOf(started));
export const sleState = (days: number): "ok" | "flag" | "late" => (days > SLE_DAYS ? "late" : days >= SLE_DAYS - 1 ? "flag" : "ok");

export function ago(ms: number, now = Date.now()): string {
  const m = Math.max(0, Math.floor((now - ms) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-10-08 Thu 14:30" -> "8 Oct 14:30" (anything else is shown as written). */
export function closedLabel(s?: string): string {
  const m = s && /(\d{4})-(\d\d)-(\d\d)(?:\s+\w+)?(?:\s+(\d\d:\d\d))?/.exec(s);
  return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1] ?? m[2]}${m[4] ? " " + m[4] : ""}` : s || "";
}

/** "overdue" (before today), "today", "soon" (within 3 days) or "later". */
export function dueState(due: string, now = Date.now()): "overdue" | "today" | "soon" | "later" {
  const d = new Date(`${due}T00:00:00`), t = new Date(now);
  const days = Math.round((d.getTime() - new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) / 86400000);
  return days < 0 ? "overdue" : days === 0 ? "today" : days <= 3 ? "soon" : "later";
}
export const dueLabel = (due: string) => closedLabel(due);
