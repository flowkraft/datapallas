import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellsOf, frameOf, noteOfAverages, noteOfPoints, noteOfUnknown, onlySome, type Outline, placeOfOutline, placesOf, pointsOf, radiusOf, shadesFor, withInsets } from './map-data.ts';

const drawn = (rows: Record<string, unknown>[], field: string) => placesOf(rows, 'world_countries', 'country', field);
const box = (west: number, south: number, east: number, north: number) => [[[west, south], [east, south], [east, north], [west, north], [west, south]]];
const outline = (name: string, ...parts: number[][][][]): Outline => ({ properties: { name }, geometry: { type: 'MultiPolygon', coordinates: parts } });

test('one country written in two ways is one place: amounts are added up, a price is averaged', () => {
  const rows = [{ country: 'UK', revenue: 100, price: 4 }, { country: 'United Kingdom', revenue: '900', price: 8 }, { country: 'DEU', revenue: 7, price: 1 }];
  assert.deepEqual([...drawn(rows, 'revenue').places].map(([code, p]) => [code, p.value]), [['GB', 1000], ['DE', 7]]);
  assert.equal(drawn(rows, 'price').places.get('GB')!.value, 6);
  assert.equal(drawn(rows, '').places.get('GB')!.value, 2);
});

test('what is not on the map is said, with how much of all it is', () => {
  const rows = [['Germany', 120], ['France', 80], ['Atlantis', 600], ['Narnia', 300], ['EMEA', 40]].map(([country, orders]) => ({ country, orders, price: orders }));
  const [{ places, unknown }, byPrice] = [drawn(rows, 'orders'), drawn(rows, 'price')];
  assert.equal(noteOfUnknown(places, unknown, 'orders', {}), 'Not on the map: Atlantis, Narnia and EMEA (940 of 1,140)');
  assert.equal(noteOfUnknown(byPrice.places, byPrice.unknown, 'price', {}), 'Not on the map: Atlantis, Narnia and EMEA');
  const many = drawn(['a1', 'b2', 'c3', 'd4', 'e5', null].map((country) => ({ country, orders: 1 })), 'orders');
  assert.equal(noteOfUnknown(many.places, many.unknown, 'orders', {}), 'Not on the map: a1, b2, c3 and 3 more (6 of 6)');
  assert.equal(noteOfUnknown(places, new Map(), 'orders', {}), undefined);
});

test('an average of several rows is said, a sum is not', () => {
  const rows = [['UK', 4], ['United Kingdom', 8], ['France', 3], ['Spain', 1], ['Spain', 2]].map(([country, n]) => ({ country, revenue: n, price: n }));
  const said = (field: string) => noteOfAverages(drawn(rows, field).places.values(), field);
  assert.deepEqual([said('price'), said('revenue'), said('')], ['The average of several rows: UK and Spain', undefined, undefined]);
  const all = ['Spain', 'Italy', 'France', 'Peru', 'Chile'].flatMap((country) => [{ country, price: 1 }, { country, price: 3 }]);
  assert.equal(noteOfAverages(drawn(all, 'price').places.values(), 'price'), 'The average of several rows: Spain, Italy, France and 2 more');
  assert.equal(noteOfAverages(drawn(all.slice(0, 1), 'price').places.values(), 'price'), undefined);
});

test('an answer that stops after its first rows has no total of a place', () => {
  assert.equal(onlySome(10_000, 10_000, 21), 'Only the first 10,000 rows are read, so each place would show only a part.');
  assert.deepEqual([onlySome(9_999, 10_000, 21), onlySome(24_000, 0, 21), onlySome(20, 20, 20)], [undefined, undefined, undefined], 'all of them, no limit, one row for each place');
  assert.notEqual(onlySome(20, 20, 0), undefined, 'a square is larger than the places in it');
});

test('points: no position, half of one and 0, 0 are counted and not drawn', () => {
  const rows = [{ lat: 1, lon: 2, n: 5 }, { lat: '46.9', lon: '7.4', n: 50 }, { lat: null, lon: 3, n: 1 }, { lat: 0, lon: 0, n: 1 }, { lat: 5252, lon: 1, n: 1 }];
  const { points, without } = pointsOf(rows, 'lat', 'lon', 'n');
  assert.deepEqual([points.map((p) => p.lat), without], [[46.9, 1], 3]);
  assert.equal(noteOfPoints(without, rows.length), 'Not on the map: 3 of 5 rows, without a position');
  assert.equal(noteOfPoints(0, 5), undefined);
});

test('a point four times as large has twice the radius, over the smallest one', () => {
  const [whole, quarter] = [radiusOf(400, 400, 10) - 3, radiusOf(100, 400, 10) - 3];
  assert.equal(whole, quarter * 2);
  assert.equal(radiusOf(-5, 400, 10), 3);
  assert.equal(radiusOf(null, 400, 10), 3);
});

test('a heat map keeps the cells of a query that has them, and makes its own for points', () => {
  const at = (lat: number, lon: number, value = 1) => ({ lat, lon, value, row: {} });
  const grouped = Array.from({ length: 20 }, (_, i) => at(40 + (i % 4) * 2, Math.floor(i / 4) * 2.5));
  const own = cellsOf(grouped, 'orders');
  assert.equal(own.length, 20);
  assert.deepEqual([own[0].north - own[0].south, own[0].east - own[0].west], [2, 2.5]);
  const points = Array.from({ length: 900 }, (_, i) => at(41 + ((i * 7.31) % 13), -4 + ((i * 3.77) % 22)));
  const made = cellsOf(points, 'orders');
  assert.ok(made.length > 100 && made.length < 900, String(made.length));
  assert.equal(made.reduce((sum, c) => sum + c.value!, 0), 900);
});

test('shades: pale to full, another color below zero with zero in the middle, one value is the full color', () => {
  const up = shadesFor([1, 5, 9], '#509ee3')!;
  assert.deepEqual([up.min, up.max, up.of(9), up.of(1)], [1, 9, 'rgba(80, 158, 227, 1)', 'rgba(80, 158, 227, 0.22)']);
  const both = shadesFor([-5, 10], '#509ee3')!;
  assert.deepEqual([both.min, both.max], [-10, 10]);
  assert.deepEqual([both.of(-5), both.of(5), both.of(-0.01), both.of(0)], ['rgba(214, 39, 40, 0.61)', 'rgba(80, 158, 227, 0.61)', 'rgba(214, 39, 40, 0.221)', 'rgba(80, 158, 227, 0.22)']);
  assert.equal(shadesFor([7, null], '#509ee3')!.of(7), 'rgba(80, 158, 227, 1)');
  assert.equal(shadesFor([null], '#509ee3'), null);
  assert.equal(shadesFor([0, 10], '#509ee3', ['#000000', '#ffffff'])!.of(5), 'rgba(128, 128, 128, 1)');
});

test('an outline without a code is told by its name', () => {
  assert.equal(placeOfOutline({ properties: { name: 'France', 'ISO3166-1-Alpha-2': '-99' }, geometry: null }, 'world_countries', ''), 'FR');
  assert.equal(placeOfOutline({ id: '41', properties: { name: 'Oregon' }, geometry: null }, 'us_states', ''), 'OR');
  assert.equal(placeOfOutline({ properties: { zone: 'n1' }, geometry: null }, 'world_countries', 'zone'), 'N1');
});

test('the frame leaves out what is small and far away, and keeps the islands next to it', () => {
  const france = outline('France', box(-5, 42, 8, 51), box(-54, 2, -52, 6), box(8, 41, 10, 43));
  assert.deepEqual(frameOf([france]), [[41, -5], [51, 10]]);
  assert.equal(frameOf([]), null);
});

test('Alaska and Hawaii stand below the other states', () => {
  const [alaska, hawaii, texas] = withInsets([outline('Alaska', box(-168, 55, -141, 71)), outline('Hawaii', box(-160, 19, -155, 22)), outline('Texas', box(-106, 26, -94, 36))]);
  assert.deepEqual(frameOf([texas]), [[26, -106], [36, -94]]);
  const [[south, west], [north, east]] = frameOf([alaska, hawaii])!;
  assert.ok(south > 20 && north < 31 && west > -125 && east < -100, JSON.stringify([south, west, north, east]));
});
