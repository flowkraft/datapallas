// Where the tiles of a canvas go while one of them is dragged or resized (`lib/explore-data/tile-places.ts`).

import { placesAround, rowsForText } from '@/lib/explore-data/tile-places';

type Tile = [name: string, x: number, y: number, w: number, h: number];
const layout = (...tiles: Tile[]) => tiles.map(([i, x, y, w, h]) => ({ i, x, y, w, h }));
const said = (tiles: Array<{ i: string; x: number; y: number }>) => tiles.map(({ i, x, y }) => `${i} ${x},${y}`).join('  ');

/** The places after the way a tile is held along, each step from what the last one left, as the grid tells it. */
function along(before: ReturnType<typeof layout>, name: string, ...way: Array<Partial<{ x: number; y: number; w: number; h: number }>>) {
  let held = before.find((tile) => tile.i === name)!;
  let now = before;
  for (const step of way) { held = { ...held, ...step }; now = placesAround(before, held); }
  return said(now);
}

describe('The tiles of a canvas around the one that is held', () => {
  const KPIS = layout(['words', 0, 0, 12, 1], ['a', 0, 1, 3, 2], ['b', 3, 1, 3, 2], ['c', 6, 1, 3, 2], ['d', 9, 1, 3, 2], ['chart', 0, 3, 8, 4], ['gauge', 0, 7, 3, 3]);

  it('stay where they are as long as nothing is moved', () => {
    for (const tile of KPIS) expect(said(placesAround(KPIS, tile))).toBe(said(KPIS));
  });

  it('go back once the tile has passed them', () => {
    // The gauge goes up over the last number and on to the free place beside the chart.
    expect(along(KPIS, 'gauge', { x: 5, y: 5 }, { x: 9, y: 1 }, { x: 8, y: 3 })).toBe('words 0,0  a 0,1  b 3,1  c 6,1  d 9,1  chart 0,3  gauge 8,3');
    // While it is over the number, the number makes room.
    expect(along(KPIS, 'gauge', { x: 9, y: 1 })).toBe('words 0,0  a 0,1  b 3,1  c 6,1  d 9,4  chart 0,3  gauge 9,1');
  });

  it('change places with a tile that is dragged past their middle, up and down', () => {
    const two = layout(['a', 0, 0, 6, 2], ['b', 0, 2, 6, 2]);
    expect(along(two, 'a', { y: 1 })).toBe('a 0,0  b 0,2');
    expect(along(two, 'a', { y: 2 })).toBe('a 0,2  b 0,0');
    expect(along(two, 'b', { y: 1 })).toBe('a 0,0  b 0,2');
    expect(along(two, 'b', { y: 0 })).toBe('a 0,2  b 0,0');
  });

  it('trade places when they are of one size and stand beside each other', () => {
    expect(along(KPIS, 'd', { x: 0 })).toBe('words 0,0  a 9,1  b 3,1  c 6,1  d 0,1  chart 0,3  gauge 0,7');
    expect(along(KPIS, 'b', { x: 4 })).withContext('not over the next one yet').toContain('b 4,1');
    expect(along(KPIS, 'b', { x: 5, y: 2 })).withContext('nearly there is there').toBe('words 0,0  a 0,1  b 6,1  c 3,1  d 9,1  chart 0,3  gauge 0,7');
    expect(along(KPIS, 'b', { x: 6 }, { x: 9 }, { x: 3 })).withContext('and back').toBe(said(KPIS));
    expect(along(layout(['chart', 0, 0, 6, 4], ['map', 6, 0, 6, 4]), 'map', { x: 0 })).toBe('chart 6,0  map 0,0');
    const corner = layout(['chart', 0, 0, 6, 4], ['a', 6, 0, 3, 2], ['b', 9, 0, 3, 2], ['c', 6, 2, 3, 2], ['d', 9, 2, 3, 2]);
    expect(along(corner, 'b', { x: 6, y: 2 })).withContext('from one row to another').toBe('chart 0,0  a 6,0  b 6,2  c 9,0  d 9,2');
    const list = layout(['a', 0, 0, 6, 2], ['b', 0, 2, 6, 2], ['c', 0, 4, 6, 2]);
    expect(along(list, 'c', { y: 0 })).withContext('above each other they stay in order').toBe('a 0,2  b 0,4  c 0,0');
  });

  it('make room at the top for a tile that is taller than they are', () => {
    expect(along(layout(['low', 0, 0, 6, 1], ['tall', 6, 0, 6, 5]), 'tall', { x: 0 })).toBe('low 0,5  tall 0,0');
  });

  it('go below a tile that is made larger, and come back when it is made smaller', () => {
    const three = layout(['a', 0, 0, 4, 3], ['b', 4, 0, 4, 3], ['c', 0, 3, 8, 2]);
    expect(along(three, 'a', { w: 6 })).toBe('a 0,0  b 4,3  c 0,6');
    expect(along(three, 'a', { w: 6 }, { w: 6, h: 5 }, { w: 4, h: 2 })).toBe('a 0,0  b 4,0  c 0,3');
  });

  it('go below a tile that is made larger also where they begin higher than it', () => {
    expect(along(layout(['top', 0, 0, 4, 2], ['held', 0, 2, 4, 2], ['tall', 4, 0, 4, 6]), 'held', { w: 6 })).toBe('top 0,0  held 0,2  tall 4,4');
  });
});

describe('The tile of a text', () => {
  it('has the rows its lines need: a title one, a note of three lines two', () => {
    expect([24, 36, 3 * 24, 10 * 24].map(rowsForText)).toEqual([1, 1, 2, 4]);
  });
});
