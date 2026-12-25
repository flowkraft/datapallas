// Where the tiles of a canvas stand: while a person holds one of them, to drag it or to pull at its corner, and when there is a new one.

import type { Layout, LayoutItem } from "react-grid-layout";

type Columns = Pick<LayoutItem, "x" | "w">;
type Place = Pick<LayoutItem, "x" | "y" | "w" | "h">;

const share = (a: Columns, b: Columns) => a.x < b.x + b.w && b.x < a.x + a.w;
const covers = (a: LayoutItem, b: LayoutItem) => share(a, b) && a.y < b.y + b.h && b.y < a.y + a.h;

/** Where a tile in these columns comes to rest: on the lowest of the tiles that stand in them. */
const restIn = (columns: Columns, tiles: readonly Place[]) => Math.max(0, ...tiles.filter((tile) => share(tile, columns)).map((tile) => tile.y + tile.h));

/**
 * Where a new tile of this size goes: to the left, below the others. `beside`: next to this one, while its row has room. It has when the tile
 * rests right there: nothing below has to make way for it, and there is no hole above it to slide up to.
 */
export function placeOfNew<S extends Pick<Place, "w" | "h">>(size: S, others: readonly Place[], columns: number, beside?: Place): S & Place {
  const x = beside ? beside.x + beside.w : 0;
  if (beside && x + size.w <= columns && restIn({ x, w: size.w }, others) === beside.y) return { ...size, x, y: beside.y };
  return { ...size, x: 0, y: restIn({ x: 0, w: size.w }, others) };
}

/**
 * The places of all tiles around the one that is held. They are worked out anew from how the tiles stood before it was taken, never from
 * the last step of the way: a tile that made room goes back as soon as it is not in the way any more.
 *
 * A dragged tile changes places with another one once its edge is past the other's middle: the upper edge on the way up, the lower one on the
 * way down. One that is resized stays, and what it covers goes below it.
 */
export function placesAround(before: Layout, held: LayoutItem): LayoutItem[] {
  const was = before.find((tile) => tile.i === held.i);
  if (!was) return before.map((tile) => ({ ...tile }));
  const isResized = held.w !== was.w || held.h !== was.h;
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
