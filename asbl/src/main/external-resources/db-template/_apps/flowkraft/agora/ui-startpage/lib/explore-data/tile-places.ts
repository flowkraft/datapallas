// Where the tiles of a canvas stand: while a person holds one of them, to drag it or to pull at its corner, and when there is a new one.

import type { Layout, LayoutItem } from "react-grid-layout";

/** A row of the canvas and the room between two of them, in pixels. */
export const ROW_HEIGHT = 80;
export const ROW_GAP = 12;
/** What a tile has around a text: its header, its lines and the room at the edge. */
const AROUND_TEXT = 43;

/** How many rows a text of this height needs. */
export const rowsForText = (height: number): number => Math.ceil((height + AROUND_TEXT + ROW_GAP) / (ROW_HEIGHT + ROW_GAP));

type Columns = Pick<LayoutItem, "x" | "w">;
type Place = Pick<LayoutItem, "x" | "y" | "w" | "h">;

const share = (a: Columns, b: Columns) => a.x < b.x + b.w && b.x < a.x + a.w;
const covers = (a: LayoutItem, b: LayoutItem) => share(a, b) && a.y < b.y + b.h && b.y < a.y + a.h;

/** Where a tile in these columns comes to rest: on the lowest of the tiles that stand in them. */
const restIn = (columns: Columns, tiles: readonly Place[]) => Math.max(0, ...tiles.filter((tile) => share(tile, columns)).map((tile) => tile.y + tile.h));

/**
 * Where a new tile of this size goes: to the left, below the others. `beside`: next to this one, while its row has room. It has when the tile
 * rests right there: nothing below has to make way for it, and there is no hole above it to slide up to. When the row is full, a taller tile
 * at its left leaves room under the others: four numbers stand two by two beside a chart.
 */
export function placeOfNew<S extends Pick<Place, "w" | "h">>(size: S, others: readonly Place[], columns: number, beside?: Place): S & Place {
  const at = (x: number) => ({ ...size, x, y: restIn({ x, w: size.w }, others) });
  const fits = (place: Place) => place.x + place.w <= columns;
  if (beside) {
    const next = at(beside.x + beside.w);
    if (fits(next) && next.y === beside.y) return next;
    const corners = others.filter((tile) => tile.y <= beside.y && tile.x + tile.w <= beside.x)
      .map((tile) => ({ place: at(tile.x + tile.w), bottom: tile.y + tile.h }))
      .filter(({ place, bottom }) => fits(place) && place.y > beside.y && place.y + size.h <= bottom);
    if (corners.length > 0) return corners.reduce((a, b) => (b.place.x > a.place.x ? b : a)).place;
  }
  return at(0);
}

/** A tile that takes another size where it stands: as wide as the room between its neighbours, so it stays in its row and none of them has to go. */
export function placeInRow<P extends Place>(was: P, size: Pick<Place, "w" | "h">, others: readonly Place[], columns: number): P {
  const beside = others.filter((tile) => tile.y < was.y + was.h && was.y < tile.y + tile.h);
  const from = Math.max(0, ...beside.filter((tile) => tile.x < was.x).map((tile) => tile.x + tile.w));
  const to = Math.min(columns, ...beside.filter((tile) => tile.x > was.x).map((tile) => tile.x));
  const w = Math.min(size.w, Math.max(to - from, was.w));
  return { ...was, x: Math.max(0, Math.min(was.x, to - w)), w, h: size.h };
}

/**
 * The places of all tiles around the one that is held. They are worked out anew from how the tiles stood before it was taken, never from
 * the last step of the way: a tile that made room goes back as soon as it is not in the way any more.
 *
 * A dragged tile changes places with another one once its edge is past the other's middle: the upper edge on the way up, the lower one on the
 * way down. Over a tile of its own size that stands beside it, in its row or in another one, it trades places with that one, and lands exactly
 * on it: no hole is left behind. One that is resized stays, and what it covers goes below it.
 */
export function placesAround(before: Layout, held: LayoutItem): LayoutItem[] {
  const was = before.find((tile) => tile.i === held.i);
  if (!was) return before.map((tile) => ({ ...tile }));
  const isResized = held.w !== was.w || held.h !== was.h;
  const isOver = (tile: LayoutItem) => 2 * Math.abs(tile.x - held.x) <= tile.w && 2 * Math.abs(tile.y - held.y) <= tile.h;
  const other = isResized || isOver(was) ? undefined : before.find((tile) => !share(tile, was) && tile.w === was.w && tile.h === was.h && isOver(tile));
  if (other) {
    const traded = { ...held, x: other.x, y: other.y };
    return placesAround(before.map((tile) => (tile === was ? traded : tile === other ? { ...tile, x: was.x, y: was.y } : tile)), traded);
  }
  const own = isResized ? was.y : held.y > was.y ? held.y + held.h - 0.25 : held.y + 0.25;
  const rank = (tile: LayoutItem) => {
    if (tile === held) return own;
    return isResized ? (covers(tile, { ...held, y: was.y }) ? own + 0.5 : tile.y) : tile.y + tile.h / 2;
  };
  const placed: LayoutItem[] = [];
  const inOrder = before.map((tile) => (tile.i === held.i ? held : tile)).sort((a, b) => rank(a) - rank(b));
  // Each one rests on the lowest of those it shares a column with.
  for (const tile of inOrder) placed.push({ ...tile, y: restIn(tile, placed) });
  return before.map((tile) => placed.find((p) => p.i === tile.i)!);
}
