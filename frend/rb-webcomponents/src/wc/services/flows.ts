/**
 * The flows a Sankey diagram draws, read off the rows of its query: each pair of names once, with all its rows added up. Two things
 * no such drawing can show are turned into what it can: names that go in a circle stand on both sides, and more names than there is
 * room for are drawn as one.
 *
 * Pure, so `npm test` asks it directly - see flows.test.ts.
 */
import { readableName } from '../../shared/cell-format.ts';
import { nameForReader } from '../../shared/column-titles.ts';
import { firstRows, isCut, onlyAPart, severalRows } from '../../shared/first-rows.ts';
import { addsUp, numberIn, writeNumber, type NumberFormat } from '../../shared/number-format.ts';

type Row = Record<string, unknown>;
export type Side = 'from' | 'to';

export interface FlowNode {
  /** The name in the data, or undefined for the one that stands for many. */
  name?: string;
  label: string;
  /** The column a click on it filters by. */
  side: Side;
}
/** `from` and `to`: places in the list of nodes. */
export interface Flow { from: number; to: number; value: number }
export interface Flows {
  nodes: FlowNode[];
  flows: Flow[];
  /** A name can stand in the middle, with flows that reach it and leave it. */
  isChain: boolean;
  /** What a reader has to know of what is not drawn. */
  note?: string;
  /** Why nothing is drawn. */
  problem?: string;
}

const NONE = '(none)';
const NAMED = 3;

interface Pair { from: string; to: string; value: number }

function pairsOf(rows: Row[], sourceField: string, targetField: string, field: string): Pair[] {
  const pairs = new Map<string, Pair>();
  for (const row of rows) {
    const [from, to] = [row[sourceField], row[targetField]].map((name) => String(name ?? '').trim() || NONE);
    const key = JSON.stringify([from, to]);
    const pair = pairs.get(key) ?? { from, to, value: 0 };
    pair.value += field ? numberIn(row[field]) ?? 0 : 1;
    pairs.set(key, pair);
  }
  // The largest first, so that no small flow is hidden, and so that the same rows in another order are the same drawing.
  return [...pairs.values()].sort((a, b) => b.value - a.value || (a.from + a.to < b.from + b.to ? -1 : 1));
}

/** Does following the flows ever come back to a name? */
function goesInCircles(pairs: Pair[]): boolean {
  const next = new Map<string, string[]>();
  for (const { from, to } of pairs) next.set(from, [...(next.get(from) ?? []), to]);
  const [open, done] = [new Set<string>(), new Set<string>()];
  const comesBack = (name: string): boolean => {
    if (open.has(name)) return true;
    if (done.has(name)) return false;
    open.add(name);
    const found = (next.get(name) ?? []).some(comesBack);
    open.delete(name);
    done.add(name);
    return found;
  };
  return [...next.keys()].some(comesBack);
}

function totals(pairs: Pair[], side: Side): [string, number][] {
  const all = new Map<string, number>();
  for (const pair of pairs) all.set(pair[side], (all.get(pair[side]) ?? 0) + pair.value);
  return [...all].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
}

/** The names of one side that are drawn by themselves, the largest first, and how many are drawn as one. */
function kept(pairs: Pair[], side: Side, room: number): { names: string[]; others: number } {
  const names = totals(pairs, side).map(([name]) => name);
  return names.length <= room ? { names, others: 0 } : { names: names.slice(0, room - 1), others: names.length - room + 1 };
}

/** More steps than this in a chain, and no browser lays them out in time. */
const MOST_IN_A_CHAIN = 200;

/** `room`: how many names there is place for, one under the other. `limit`: the most rows the question reads. */
export function flowsOf(rows: Row[], columns: { sourceField: string; targetField: string; field: string }, room: number, how: NumberFormat = {}, limit = 0): Flows {
  const { sourceField, targetField, field } = columns;
  const pairs = pairsOf(rows, sourceField, targetField, field);
  const isSome = isCut(rows.length, limit);
  if (rows.length > pairs.length && (isSome || !addsUp(field))) {
    const problem = isSome ? onlyAPart(rows.length, 'flow') : `${severalRows([sourceField, targetField])}, and their ${nameForReader(field)} does not add up.`;
    return { nodes: [], flows: [], isChain: false, problem };
  }
  const drawn = pairs.filter((pair) => pair.value > 0);
  const below = pairs.filter((pair) => pair.value < 0);
  const notDrawn = below.length > 0
    ? `Below zero and not drawn: ${below.slice(0, NAMED).map((p) => `${readableName(p.from)} → ${readableName(p.to)} (${writeNumber(p.value, how)})`).join(', ')}${below.length > NAMED ? ` and ${below.length - NAMED} more` : ''}`
    : undefined;
  const note = [isSome ? firstRows(rows.length) : undefined, notDrawn].filter(Boolean).join('. ') || undefined;

  const [sources, targets] = [new Set(drawn.map((p) => p.from)), new Set(drawn.map((p) => p.to))];
  const isChain = [...sources].some((name) => targets.has(name)) && sources.size + targets.size <= MOST_IN_A_CHAIN && !goesInCircles(drawn);
  if (isChain) {
    const names = [...new Set([...sources, ...targets])];
    const places = new Map(names.map((name, i) => [name, i]));
    return {
      nodes: names.map((name) => ({ name, label: name, side: sources.has(name) ? 'from' : 'to' })),
      flows: drawn.map((p) => ({ from: places.get(p.from)!, to: places.get(p.to)!, value: p.value })),
      isChain, note,
    };
  }

  const nodes: FlowNode[] = [];
  const placesOn = (side: Side) => {
    const { names, others } = kept(drawn, side, Math.max(2, room));
    const places = new Map(names.map((name) => [name, nodes.push({ name, label: name, side }) - 1]));
    const last = others > 0 ? nodes.push({ label: `Other (${writeNumber(others)})`, side }) - 1 : -1;
    return (name: string) => places.get(name) ?? last;
  };
  const [placeFrom, placeTo] = [placesOn('from'), placesOn('to')];
  const together = new Map<string, Flow>();
  for (const pair of drawn) {
    const [from, to] = [placeFrom(pair.from), placeTo(pair.to)];
    const flow = together.get(`${from}|${to}`) ?? { from, to, value: 0 };
    flow.value += pair.value;
    together.set(`${from}|${to}`, flow);
  }
  return { nodes, flows: [...together.values()], isChain, note };
}
