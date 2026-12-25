// Where the tiles of a canvas stand while a person holds one of them, to drag it or to pull at its corner.

import type { Layout, LayoutItem } from "react-grid-layout";

const share = (a: LayoutItem, b: LayoutItem) => a.x < b.x + b.w && b.x < a.x + a.w;
const covers = (a: LayoutItem, b: LayoutItem) => share(a, b) && a.y < b.y + b.h && b.y < a.y + a.h;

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
  for (const tile of inOrder) placed.push({ ...tile, y: Math.max(0, ...placed.filter((other) => share(other, tile)).map((other) => other.y + other.h)) });
  return before.map((tile) => placed.find((p) => p.i === tile.i)!);
}
