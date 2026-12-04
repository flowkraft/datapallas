"use client";

import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import { CHAT_AGENTS } from "@/lib/chat/agents";
import { isPlanTag } from "@/lib/agent-board/boardLinks";
import {
  ago, blockedCount, closedLabel, colorOf, COLUMNS, cycleDays, daysSince, dependency, dueLabel, dueState, limitOf, overLimit, SLE_DAYS, sleState,
  type BoardInfo, type Card, type ColumnKey, type PlanLink,
} from "@/lib/agent-board/boardTypes";

/* The agents' Kanban boards as the screens show them: one agent's board, the team board (Kanban View) and the short board on an agent's card. */

const nameOf = (agent: string) => CHAT_AGENTS[agent]?.name ?? agent;
function Face({ agent, size }: { agent: string; size: number }) {
  const Avatar = CHAT_AGENTS[agent]?.Avatar;
  return Avatar ? <Avatar size={size} /> : null;
}

/** The count of a column: the number of cards in the file, blocked ones included; the limit shows only when it is exceeded. */
const countLabel = (n: number, over: boolean, lim?: number) => (over && lim !== undefined ? `${n} (limit ${lim})` : String(n));
const blockedIn = (cards: Card[]) => cards.filter((c) => c.blockedBy).length;
const BLOCKED_HINT = "A blocked card keeps its place in the column and in the limit: work goes into unblocking it before anything new is started.";

const DUE_STYLE = { overdue: "bg-error text-error-content", today: "bg-orange-500 text-white", soon: "bg-warning text-warning-content", later: "bg-base-200 text-base-content/70" } as const;
/** The PLANNED stamp: a rubber stamp over the card's right side; the clicks go through it. */
const PLANNED: CSSProperties = { position: "absolute", right: 10, top: 38, transform: "rotate(-12deg)", lineHeight: "18px", letterSpacing: 1.5, pointerEvents: "none", zIndex: 1 };
const CHIP = "text-[11px] leading-4 px-1.5 rounded-lg whitespace-nowrap";

/** What in the file does not follow the format, as a badge (the text is in its tooltip); nothing when the file is right. */
export function BoardProblems({ b }: { b: BoardInfo }) {
  if (!b.problems.length) return null;
  return <span className="badge badge-warning badge-sm ml-1 font-normal" title={b.problems.join("\n")} data-testid="board-problems">{b.problems.length} file problem{b.problems.length === 1 ? "" : "s"}</span>;
}

/** "file changed 34 min ago" (the modification time of the file), and a "stale?" badge when something is in Doing but the file was last touched over a day ago. */
export function BoardUpdated({ b, now }: { b: BoardInfo; now: number }) {
  const stale = b.doing.length > 0 && now - b.updatedAt > 24 * 3600 * 1000;
  return <span className="text-sm text-base-content/60" data-testid="board-updated">file changed {ago(b.updatedAt, now)}{stale && <span className="badge badge-warning badge-sm ml-1 font-normal" data-testid="board-stale">stale?</span>}<BoardProblems b={b} /></span>;
}

/** What a card says besides its title, as small chips: its class of service, its due date, the card it waits for, how long it has been in Doing, how long it took. `brief` leaves out what is not worth a glance. */
function Flags({ c, b, col, now, brief = false }: { c: Card; b: BoardInfo; col: ColumnKey; now: number; brief?: boolean }) {
  const done = col === "done";
  const due = c.due && !done ? dueState(c.due, now) : null;
  const dep = dependency(b, c);
  const wait = c.dependsOn && !done && dep?.column !== "done";
  const days = c.started && col === "doing" ? daysSince(c.started, now) : null;
  const sle = days === null ? null : sleState(days);
  const took = done && c.started && c.closed ? cycleDays(c.started, c.closed) : null;
  return (
    <>
      {c.cls === "expedite" && <span className={`${CHIP} bg-purple-700 text-white`} title="Expedite: it bypasses the limit of Doing, one at a time" data-testid="kb-expedite">⚡ expedite</span>}
      {c.cls === "intangible" && !brief && <span className={`${CHIP} bg-base-200 text-base-content/70`} title="Intangible: necessary, but no deadline and no urgency" data-testid="kb-intangible">intangible</span>}
      {due && c.due && (!brief || due !== "later") && <span className={`${CHIP} ${DUE_STYLE[due]}`} title={`Fixed date${due === "overdue" ? ": overdue" : ""}`} data-testid="kb-due">due {dueLabel(c.due)}</span>}
      {c.dependsOn && !done && <span className={`${CHIP} whitespace-normal ${wait ? "bg-warning/20 text-warning-content" : "bg-success/20 text-success-content"}`} title={`Depends on: ${c.dependsOn}`} data-testid="kb-depends" data-open={wait ? "true" : "false"}>{wait ? "waits for" : "after"}: {c.dependsOn}{wait ? "" : " ✓"}</span>}
      {days !== null && sle !== "ok" && <span className={`${CHIP} ${sle === "late" ? "bg-error text-error-content" : "bg-warning text-warning-content"}`} title={`Expected done in ${SLE_DAYS} days or less`} data-testid="kb-sle" data-state={sle}>day {days}{sle === "late" ? `: late (${SLE_DAYS} expected)` : ` of ${SLE_DAYS}`}</span>}
      {days !== null && sle === "ok" && !brief && <span className="text-[11px] text-base-content/60" title={`Expected done in ${SLE_DAYS} days or less`} data-testid="kb-sle" data-state="ok">day {days}</span>}
      {took !== null && <span className="text-[11px] text-base-content/60" title="From STARTED to CLOSED" data-testid="kb-took">{took === 0 ? "same day" : `took ${took} d`}</span>}
    </>
  );
}

const planName = (p: string) => (p.split("/").pop() ?? p).replace(/\.md$/i, "");
/** A card's links, one list per plan, in the order they came. */
function byPlan(links: PlanLink[]): PlanLink[][] {
  const m = new Map<string, PlanLink[]>();
  for (const l of links) m.set(l.path, [...(m.get(l.path) ?? []), l]);
  return Array.from(m.values());
}

/** The plans whose TODOs the card's plan tags name (lib/agent-board/boardLinks.ts): a chip per plan with its TODOs (✓ once they are all ticked),
 * the plan and each TODO in its tooltip. A plan tag that names no TODO (or several) is a red chip, the reason in its tooltip; the card's other org tags are grey. */
function PlanChips({ c }: { c: Card }) {
  const links = c.plans ?? [], other = (c.tags ?? []).filter((t) => !isPlanTag(t));
  if (!links.length && !c.badTags?.length && !other.length) return null;
  return (
    <div className="flex flex-wrap gap-1 px-2 pb-2" data-testid="kb-plans">
      {byPlan(links).map((ls) => {
        const l = ls[0], all = ls.every((x) => x.done);
        return (
          <span key={l.path} data-testid="kb-plan" data-path={l.path} data-done={all ? "true" : "false"}
            title={`${l.title}\n${l.path}\n\n${ls.map((x) => `TODO ${x.todo} of ${x.of}${x.done ? " (done ✓)" : ""}${x.text ? `: ${x.text}` : ""}`).join("\n")}`}
            className={`${CHIP} whitespace-normal break-all border ${all ? "border-success/40 bg-success/15 text-success" : "border-orange-300 bg-orange-50 text-orange-700"}`}>
            📋 {planName(l.path)} · TODO {ls.map((x) => x.todo).join(", ")}{all ? " ✓" : ""}
          </span>
        );
      })}
      {c.badTags?.map((t) => (
        <span key={t.tag} data-testid="kb-plan-bad" data-tag={t.tag} title={`:${t.tag}:\n\nThis tag links no plan TODO: ${t.why}`}
          className={`${CHIP} whitespace-normal break-all border border-dashed border-error text-error bg-base-100`}>📋 {t.tag} · not found</span>
      ))}
      {other.map((t) => <span key={t} className={`${CHIP} bg-base-200 text-base-content/60`} data-testid="kb-tag">:{t}:</span>)}
    </div>
  );
}

/**
 * One card (a Kanban board task): the title, why it is blocked, and what a glance needs; a click opens what is under it. `agent` (the team board)
 * puts the agent's avatar on the card. The plan TODOs its tags name show under it (PlanChips); a card that links one has a green PLANNED stamp
 * over it, so the planned cards stand out.
 */
function CardView({ c, b, col, color, now, agent }: { c: Card; b: BoardInfo; col: ColumnKey; color: string; now: number; agent?: string }) {
  const [open, setOpen] = useState(false);
  const done = col === "done";
  const blocked = !!c.blockedBy && !done;
  const more = !!c.reference || c.description.length > 0;
  return (
    <div className={`bg-base-100 rounded shadow-sm mb-2 relative ${blocked ? "ring-1 ring-error" : ""} ${done ? "opacity-85" : ""}`} style={{ borderLeft: `4px solid ${color}` }} data-testid="kb-card" data-blocked={blocked ? "true" : "false"} data-plans={c.plans?.length ?? 0}>
      {!!c.plans?.length && <span aria-hidden="true" data-testid="kb-planned" style={PLANNED} className="border-2 border-success rounded text-success bg-base-100/75 px-1.5 text-xs font-extrabold uppercase opacity-90">Planned</span>}
      <button type="button" className="p-2 w-full text-left" data-testid="kb-card-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <div className="flex gap-1 items-start">
          {c.priority && !done && <span title={c.priority === "high" ? "High priority" : "Low priority"} className={`text-xs leading-5 ${c.priority === "high" ? "text-error" : "text-base-content/50"}`} data-testid="kb-priority">{c.priority === "high" ? "▲" : "▼"}</span>}
          <span className="font-semibold flex-1 text-sm break-words" data-testid="kb-card-title">{done && <span className="text-success">✓ </span>}{c.title}</span>
          {agent && <span title={nameOf(agent)} className="shrink-0" data-testid="kb-agent" data-agent={agent}><Face agent={agent} size={24} /></span>}
        </div>
        {blocked && <div className="rounded mt-1 px-2 py-1 bg-error/15 text-error text-xs break-words" title={BLOCKED_HINT} data-testid="kb-blocked">🚩 <b>Blocked:</b> {c.blockedBy}</div>}
        <div className="flex flex-wrap gap-1 mt-1 items-center">
          <Flags c={c} b={b} col={col} now={now} />
          {done && c.closed && <span className="text-[11px] text-base-content/60">{closedLabel(c.closed)}</span>}
          {!open && c.description[0] && <span className="text-xs text-base-content/60 truncate max-w-full">{c.description[0]}</span>}
        </div>
      </button>
      <PlanChips c={c} />
      {open && more && (
        <div className="px-2 pb-2 text-sm" data-testid="kb-detail">
          {c.reference && <div className="mb-1 break-words" data-testid="kb-detail-reference"><b>Reference:</b> {c.reference}</div>}
          {c.description.map((l, i) => <div key={i} className="text-base-content/70 break-words">{l}</div>)}
        </div>
      )}
    </div>
  );
}

function ColumnHead({ name, blocked, over, title, testId, children }: { name: string; blocked: number; over: boolean; title: string; testId: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-2">
      <span><span className="uppercase font-bold text-xs tracking-wide text-base-content/80">{name}</span>{blocked > 0 && <span className="text-error ml-2 text-xs" title={BLOCKED_HINT}>{blocked} blocked</span>}</span>
      <span className={`badge badge-sm ${over ? "badge-error" : "badge-ghost"}`} title={title} data-testid={testId}>{children}</span>
    </div>
  );
}

/** The whole Kanban board of one agent: To Do, Doing and Done side by side, a card per task. */
export function KanbanBoard({ agent, b, now }: { agent: string; b?: BoardInfo; now: number }) {
  if (!b) return <div className="text-base-content/60" data-testid="board-missing">No Kanban board yet.</div>;
  const color = colorOf(agent);
  const blocked = blockedCount(b);
  return (
    <div data-testid="kanban-board">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <BoardUpdated b={b} now={now} />
        {blocked > 0 && <span className="badge badge-error badge-sm font-normal" data-testid="board-blocked-count">{blocked} blocked</span>}
      </div>
      {b.problems.length > 0 && <ul className="alert alert-warning py-2 pl-6 text-sm mb-2 list-disc block" data-testid="board-problem-list">{b.problems.map((m, i) => <li key={i}>{m}</li>)}</ul>}
      <div className="grid gap-3 overflow-x-auto pb-1" style={{ gridTemplateColumns: "repeat(3, minmax(220px, 1fr))" }}>
        {COLUMNS.map((col) => {
          const cards = b[col.key];
          const over = overLimit(b, col.key);
          const lim = limitOf(col.key);
          return (
            <div key={col.key} className={`rounded p-2 bg-base-200 min-h-[120px] ${over ? "ring-2 ring-error" : ""}`} data-testid={`kb-col-${col.key}`}>
              <ColumnHead name={col.name} blocked={blockedIn(cards)} over={over} testId={`kb-count-${col.key}`} title={over ? `More cards than the limit of ${lim} (an expedite card does not count)` : `${cards.length} in the file`}>{countLabel(cards.length, over, lim)}</ColumnHead>
              {cards.length === 0 ? <div className="text-base-content/50 text-sm text-center py-3" data-testid="kb-col-empty">—</div> : cards.map((c, i) => <CardView key={i} c={c} b={b} col={col.key} color={color} now={now} />)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

type Tagged = { agent: string; card: Card; b: BoardInfo };

/** One column of the team board: the cards of every shown agent. To Do and Doing take one card of each agent in turn (each agent's own order is its priority order); Done is newest first. */
function mergeColumn(boards: [string, BoardInfo][], col: ColumnKey): Tagged[] {
  const lists = boards.map(([agent, b]) => b[col].map((card) => ({ agent, card, b })));
  if (col === "done") return lists.flat().sort((a, b) => (b.card.closed ?? "").localeCompare(a.card.closed ?? ""));
  const out: Tagged[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

/** The Kanban View of the Agents page: ONE board with the cards of all the shown agents together, each card with its agent's avatar and colour. The task limit (3 in Doing) is per agent, so a column turns red when any one agent is over it. */
export function TeamKanban({ boards, agents, now }: { boards: Record<string, BoardInfo>; agents: string[]; now: number }) {
  const shown = agents.filter((k) => boards[k]).map((k) => [k, boards[k]] as [string, BoardInfo]);
  if (!shown.length) return <div className="text-base-content/60" data-testid="team-kanban-none">No Kanban board for the agents selected above (Mnemosyne keeps none).</div>;
  const blocked = shown.reduce((n, [, b]) => n + blockedCount(b), 0);
  const bad = shown.filter(([, b]) => b.problems.length > 0);
  return (
    <div data-testid="team-kanban">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="flex items-center gap-1" data-testid="team-kanban-agents">{shown.map(([k]) => <span key={k} title={nameOf(k)}><Face agent={k} size={22} /></span>)}</span>
        <span className="text-sm text-base-content/60">{shown.length} Kanban board{shown.length === 1 ? "" : "s"} together</span>
        {blocked > 0 && <span className="badge badge-error badge-sm font-normal" data-testid="board-blocked-count">{blocked} blocked</span>}
        {bad.length > 0 && <span className="badge badge-warning badge-sm font-normal" title={bad.map(([k, b]) => `${nameOf(k)}:\n${b.problems.join("\n")}`).join("\n\n")} data-testid="board-problems">file problems: {bad.map(([k]) => nameOf(k)).join(", ")}</span>}
      </div>
      <div className="grid gap-3 overflow-x-auto pb-1" style={{ gridTemplateColumns: "repeat(3, minmax(240px, 1fr))" }}>
        {COLUMNS.map((col) => {
          const items = mergeColumn(shown, col.key);
          const lim = limitOf(col.key);
          const over = shown.filter(([, b]) => overLimit(b, col.key)).map(([k]) => nameOf(k));
          return (
            <div key={col.key} className={`rounded p-2 bg-base-200 min-h-[160px] ${over.length ? "ring-2 ring-error" : ""}`} data-testid={`kb-col-${col.key}`}>
              <ColumnHead name={col.name} blocked={blockedIn(items.map((t) => t.card))} over={over.length > 0} testId={`kb-count-${col.key}`} title={lim !== undefined ? `Task limit ${lim} per agent${over.length ? `: exceeded by ${over.join(", ")}` : ""}` : "No task limit"}>{items.length}</ColumnHead>
              {items.length === 0 ? <div className="text-base-content/50 text-sm text-center py-3" data-testid="kb-col-empty">—</div> : items.map((t, i) => <CardView key={`${t.agent}-${i}`} c={t.card} b={t.b} col={col.key} color={colorOf(t.agent)} agent={t.agent} now={now} />)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const Head = ({ children, n, over, limit }: { children: ReactNode; n: number; over: boolean; limit?: number }) => (
  <div className="uppercase font-bold mt-3 mb-1 text-xs tracking-wide text-base-content/80">{children}<span className={`font-normal ${over ? "text-error font-bold" : ""}`}> · {countLabel(n, over, limit)}</span></div>
);

/** A card as a line of the short board: the title, its chips, and under it why it is blocked. */
const mini = (c: Card, b: BoardInfo, col: ColumnKey, now: number) => (
  <>
    {c.priority === "high" && <span className="text-error" title="High priority">▲ </span>}
    {c.title}
    <span className="inline-flex flex-wrap gap-1 ml-1 align-middle"><Flags c={c} b={b} col={col} now={now} brief /></span>
    {c.blockedBy && <div className="text-error text-xs break-words" title={BLOCKED_HINT} data-testid="kb-blocked">🚩 <b>Blocked:</b> {c.blockedBy}</div>}
  </>
);

/** How many cards of a column the short board lists (the rest is "+N more": the Kanban board tab has them all), and what it says when the column has none. */
const SHOWN: Record<ColumnKey, number> = { todo: 6, doing: 99, done: 5 };
const NONE: Record<ColumnKey, string> = { todo: "nothing to do", doing: "nothing running", done: "nothing finished yet" };

/** The short Kanban board on the agent's card: one block per column (To Do, Doing, Done) with the counts of the file. No card around it: the caller owns that. */
export function BoardBody({ agent, b, now }: { agent: string; b?: BoardInfo; now: number }) {
  const color = colorOf(agent);
  if (!b) return <div className="text-sm text-base-content/60" data-testid="board-missing">No Kanban board yet.</div>;
  return (
    <div className="text-sm" data-testid="board-body">
      <div className="flex flex-wrap gap-1" data-testid="board-counts">
        {COLUMNS.map((c) => <span key={c.key} data-testid="board-count" data-column={c.key} data-count={b[c.key].length} className={`badge badge-sm font-normal ${overLimit(b, c.key) ? "badge-error" : "badge-ghost"}`}>{c.name} {countLabel(b[c.key].length, overLimit(b, c.key), limitOf(c.key))}</span>)}
      </div>
      {COLUMNS.map((col) => {
        const cards = b[col.key];
        const shown = cards.slice(0, SHOWN[col.key]);
        const more = cards.length - shown.length;
        return (
          <Fragment key={col.key}>
            <Head n={cards.length} over={overLimit(b, col.key)} limit={limitOf(col.key)}>{col.name}</Head>
            {cards.length === 0 ? <i className="text-base-content/60" data-testid={`board-${col.key}-empty`}>{NONE[col.key]}</i> : col.key === "doing" ? shown.map((c, k) => (
              <div key={k} className="rounded p-2 mb-1" style={{ background: `${color}14`, borderLeft: `4px solid ${color}` }} data-testid="board-doing">
                <div className="font-semibold">{mini(c, b, "doing", now)}</div>
                {(c.reference || c.description[0]) && <div className="text-base-content/60 text-[13px] break-words">{c.description[0] || c.reference}</div>}
              </div>
            )) : col.key === "done" ? (
              <ul className="list-none" data-testid="board-done">
                {shown.map((c, k) => <li key={k}><span className="text-success">✓</span> {c.title}{c.closed && <span className="text-base-content/60"> · {closedLabel(c.closed)}</span>} <span className="inline-flex gap-1"><Flags c={c} b={b} col="done" now={now} brief /></span></li>)}
                {more > 0 && <li className="text-base-content/60">+{more} more</li>}
              </ul>
            ) : (
              <ol className="list-decimal pl-5" data-testid={`board-${col.key}`}>
                {shown.map((c, k) => <li key={k}>{mini(c, b, col.key, now)}</li>)}
                {more > 0 && <li className="text-base-content/60 list-none">+{more} more</li>}
              </ol>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
