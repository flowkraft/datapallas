import { COLUMNS, type Boards, type ColumnKey } from "../agent-board/boardFormat";

/*
 * What the Plans tab of the Agora window and the Plans view of /agents show, decided apart from the screens (PlansTab.tsx, PlanPane.tsx,
 * components/agents-lc/PlansView.tsx). Client-safe: the plans come from /api/agent-plans (src/services/agent-plans/planFiles.ts).
 */

/** A plan in the lists: its path as the agents see it, `shown` its path below agents-headquarter, `group` the shared lobby or the office
 * (`agent`: the office's agent), `writer` the agent in charge of it, its TODOs (as the slides count them), when it was changed (ms). */
export type PlanRow = { path: string; shown: string; group: string; agent?: string; writer: string; title: string; done: number; total: number; modified: number };
/** A plan's file as /api/agent-plans/file gives it: what a save must name is its `version`. */
export type PlanFile = PlanRow & { text: string; version: string };

export const LOBBY_GROUP = "shared-lobby";
/** A group's name: "Shared lobby", else the office's agent. */
export const groupName = (group: string, nameOf: (k: string) => string) => (group === LOBBY_GROUP ? "Shared lobby" : nameOf(group.replace(/^office-/, "")));

/** The plans that match a search (the file, the title, the agent in charge, the group's name); all for none. */
export function planHits(rows: PlanRow[], q: string, nameOf: (k: string) => string): PlanRow[] {
  const query = q.trim().toLowerCase();
  if (!query) return rows;
  return rows.filter((r) => [r.shown, r.title, nameOf(r.writer), groupName(r.group, nameOf)].some((x) => x.toLowerCase().includes(query)));
}

export type PlanLine = { kind: "group"; group: string; agent?: string; n: number } | { kind: "plan"; row: PlanRow };
/** The tree's lines: each group (the lobby, then the offices, in the rows' order) with how many plans, then its plans unless it is folded (a
 * search shows every match). */
export function planLines(rows: PlanRow[], q: string, folded: string[], nameOf: (k: string) => string): PlanLine[] {
  const hits = planHits(rows, q, nameOf), searching = !!q.trim();
  const count = new Map<string, number>();
  hits.forEach((r) => count.set(r.group, (count.get(r.group) ?? 0) + 1));
  const out: PlanLine[] = [];
  hits.forEach((r, i) => {
    if (i === 0 || hits[i - 1].group !== r.group) out.push({ kind: "group", group: r.group, ...(r.agent ? { agent: r.agent } : {}), n: count.get(r.group) ?? 0 });
    if (searching || !folded.includes(r.group)) out.push({ kind: "plan", row: r });
  });
  return out;
}

/** The plan to show: the one asked for (a card's tag, the Plans view), else the one shown, else the one the user worked on last, else the
 * newest; each only while it is listed. */
export function planToShow(rows: PlanRow[], o: { asked?: string; shown?: string; last?: string }): PlanRow | undefined {
  for (const p of [o.asked, o.shown, o.last]) { const r = p ? rows.find((x) => x.path === p) : undefined; if (r) return r; }
  return rows.reduce<PlanRow | undefined>((a, r) => (!a || r.modified > a.modified ? r : a), undefined);
}

/** A Kanban card that links a TODO of the plan (its plan tag): whose board, its title, its column. */
export type TodoCard = { agent: string; title: string; column: ColumnKey; tag: string };
/** The cards of the agents' boards that link each TODO of the plan at `path` (TODO number -> cards); none while the boards are switched off. */
export function cardsByTodo(boards: Boards | null | undefined, path: string): Map<number, TodoCard[]> {
  const out = new Map<number, TodoCard[]>();
  for (const [agent, b] of Object.entries(boards?.boards ?? {})) {
    for (const col of COLUMNS) {
      for (const c of b[col.key] ?? []) {
        for (const p of c.plans ?? []) {
          if (p.path !== path) continue;
          const list = out.get(p.todo) ?? [];
          list.push({ agent, title: c.title, column: col.key, tag: p.tag });
          out.set(p.todo, list);
        }
      }
    }
  }
  return out;
}

/** A plan read again while it is shown (PlanPane reads it every few seconds): the plan to show (the one shown when its version is the
 * same) and whether it changed under the user (a later read found another version: an agent's change), which the pane tells once. Pure:
 * React may call the pane's state update with it more than once (Strict Mode does), so the pane tells it outside that update. */
export function planRead(shown: PlanFile | null | undefined, read: PlanFile, first: boolean): { file: PlanFile; changed: boolean } {
  if (shown && shown.version === read.version) return { file: shown, changed: false };
  return { file: read, changed: !!shown && !first };
}

/** "Implement": what the plan's agent is asked (decision 39: it works through the open TODOs itself). */
export function implementLine(path: string, open: number): string {
  return `Implement the plan ${path}: work through its ${open === 1 ? "open TODO" : `${open} open TODOs`} in order, doing the work yourself; tick each `
    + `TODO in the plan (- [x]) when its "Done when" holds, keep your Kanban board in step, and tell me when they are done or what stops you.`;
}

/** The time a plan was changed, short: "today 14:05", "3 Nov". */
export function changedLabel(ms: number, now = Date.now()): string {
  const d = new Date(ms), t = new Date(now);
  const same = d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth() && d.getDate() === t.getDate();
  const two = (n: number) => String(n).padStart(2, "0");
  return same ? `today ${two(d.getHours())}:${two(d.getMinutes())}` : `${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]}${d.getFullYear() === t.getFullYear() ? "" : ` ${d.getFullYear()}`}`;
}
