/**
 * What a map draws, read off the rows of its query: the value of each country or state, the points, the cells of a heat map,
 * the color of each, what part of the world to look at, and what is not on the map.
 *
 * Pure, so `npm test` asks it directly - see map-data.test.ts.
 */
import { isCut, onlyAPart } from '../../shared/first-rows.ts';
import { addsUp, numberIn, writeNumber, type NumberFormat } from '../../shared/number-format.ts';
import { placeOf, type MapRegion } from '../../shared/places.ts';
import { paletteOf, seenThrough } from '../../shared/chart-colors.ts';

type Row = Record<string, unknown>;
/** South-west and north-east, as Leaflet takes them: latitude first. */
export type Bounds = [[number, number], [number, number]];

// ── The numbers ─────────────────────────────────────────────────────────────

/** The numbers of several rows as one: amounts and counts are added up, an average or a price is averaged. */
export function together(values: (number | null)[], field: string): number | null {
  const numbers = values.filter((v): v is number => v !== null);
  if (numbers.length === 0) return null;
  const sum = numbers.reduce((all, n) => all + n, 0);
  return addsUp(field) ? sum : sum / numbers.length;
}

/** The value of a row, or 1 for a map without numbers: it counts its rows. */
const valueOf = (row: Row, field: string) => (field ? numberIn(row[field]) : 1);

// ── Countries and states ────────────────────────────────────────────────────

export interface Place {
  /** What the data calls it. */
  name: string;
  value: number | null;
  /** The rows of it. A click answers with the first. */
  rows: Row[];
}

/** The rows by their place, and the values of the rows whose place nobody knows by the name they have. */
export function placesOf(rows: Row[], region: MapRegion, placeField: string, field: string): { places: Map<string, Place>; unknown: Map<string, number | null> } {
  const known = new Map<string, Row[]>();
  const others = new Map<string, Row[]>();
  for (const row of rows) {
    const code = placeOf(region, row[placeField]);
    const name = String(row[placeField] ?? '').trim() || '(none)';
    const [list, key] = code ? [known, code] : [others, name];
    const same = list.get(key);
    if (same) same.push(row);
    else list.set(key, [row]);
  }
  const valueOfAll = (list: Row[]) => together(list.map((row) => valueOf(row, field)), field);
  return {
    places: new Map([...known].map(([code, list]) => [code, { name: String(list[0][placeField]).trim(), value: valueOfAll(list), rows: list }])),
    unknown: new Map([...others].map(([name, list]) => [name, valueOfAll(list)])),
  };
}

const NAMED = 3;
const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** What is not on a map, for its reader: "Not on the map: Atlantis and EMEA (640 of 1,140)". Undefined when all of it is. */
export function noteOfUnknown(places: Map<string, Place>, unknown: Map<string, number | null>, field: string, how: NumberFormat): string | undefined {
  if (unknown.size === 0) return undefined;
  const names = [...unknown.keys()];
  const said = names.length > NAMED + 1 ? [...names.slice(0, NAMED), `${names.length - NAMED} more`] : names;
  const left = together([...unknown.values()], field);
  const all = together([...[...places.values()].map((p) => p.value), ...unknown.values()], field);
  const share = addsUp(field) && left !== null && all !== null ? ` (${writeNumber(left, how)} of ${writeNumber(all, how)})` : '';
  return `Not on the map: ${listed(said)}${share}`;
}

/** Why the places are not drawn: the answer stops after its first rows, and places with several rows would have only a part of them.
 *  `places`: how many have a row, or 0 for squares, which are larger than the places in them. */
export const onlySome = (rows: number, limit: number, places: number): string | undefined =>
  (isCut(rows, limit) && rows > places ? onlyAPart(rows, 'place') : undefined);

/** Which places show an average of several rows, for their reader: nobody sees it on the map. */
export function noteOfAverages(places: Iterable<Place>, field: string): string | undefined {
  if (addsUp(field)) return undefined;
  const names = [...places].filter((place) => place.rows.length > 1).map((place) => place.name);
  if (names.length === 0) return undefined;
  return `The average of several rows: ${listed(names.length > NAMED + 1 ? [...names.slice(0, NAMED), `${names.length - NAMED} more`] : names)}`;
}

// ── Points ──────────────────────────────────────────────────────────────────

export interface Point { lat: number; lon: number; value: number | null; row: Row }

/** The rows that have a position, the largest first so that no small one is hidden, and how many have none. A place at 0, 0 is one nobody found: there is only sea. */
export function pointsOf(rows: Row[], latitudeField: string, longitudeField: string, field: string): { points: Point[]; without: number } {
  const points: Point[] = [];
  for (const row of rows) {
    const [lat, lon] = [numberIn(row[latitudeField]), numberIn(row[longitudeField])];
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) continue;
    points.push({ lat, lon, value: valueOf(row, field), row });
  }
  points.sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  return { points, without: rows.length - points.length };
}

export const noteOfPoints = (without: number, all: number): string | undefined =>
  (without > 0 ? `Not on the map: ${writeNumber(without)} of ${writeNumber(all)} rows, without a position` : undefined);

/** How large a point is drawn, in pixels from its middle: twice the value, twice the area. */
export function radiusOf(value: number | null, largest: number, points: number): number {
  const most = points > 300 ? 11 : points > 60 ? 15 : 20;
  return value === null || value <= 0 || largest <= 0 ? 3 : 3 + (most - 3) * Math.sqrt(value / largest);
}

// ── The cells of a heat map ─────────────────────────────────────────────────

export interface Cell { south: number; west: number; north: number; east: number; value: number | null; rows: Row[] }

/** So many cells side by side, at most, are still seen one by one. */
const MOST_CELLS = 60;
const GOOD_CELLS = 30;

/** The step a query cut its numbers in, when it did: all of them stand on it, and they are few. */
function ownStep(values: number[]): number | undefined {
  const all = [...new Set(values)].sort((a, b) => a - b);
  if (all.length < 2) return undefined;
  const step = Math.min(...all.slice(1).map((v, i) => v - all[i]));
  const places = all.map((v) => (v - all[0]) / step);
  const isOnIt = places.every((p) => Math.abs(p - Math.round(p)) < 0.01);
  return isOnIt && places[places.length - 1] <= MOST_CELLS ? step : undefined;
}

const roundStep = (step: number) => {
  const ten = 10 ** Math.floor(Math.log10(step));
  return ([1, 2, 5, 10].find((n) => n * ten >= step) ?? 10) * ten;
};

/** The points in cells of the same size: the ones a query made with its own groups, else the map's own. */
export function cellsOf(points: Point[], field: string): Cell[] {
  if (points.length === 0) return [];
  const [lats, lons] = [points.map((p) => p.lat), points.map((p) => p.lon)];
  const [ownLat, ownLon] = [ownStep(lats), ownStep(lons)];
  const ends = (values: number[]) => values.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
  const [[south, north], [west, east]] = [ends(lats), ends(lons)];
  // A degree from west to east is shorter than one from south to north, the more so far from the equator: a cell is a square.
  const narrow = Math.max(0.2, Math.cos(((south + north) / 2) * (Math.PI / 180)));
  const size = roundStep(Math.max(north - south, (east - west) * narrow, 0.05) / GOOD_CELLS);
  const isOwn = ownLat !== undefined && ownLon !== undefined;
  const [latStep, lonStep] = isOwn ? [ownLat, ownLon] : [size, size / narrow];
  const [latFrom, lonFrom] = isOwn ? [south, west] : [0, 0];

  const cells = new Map<string, Point[]>();
  for (const point of points) {
    const at = `${Math.floor((point.lat - latFrom) / latStep + 1e-6)}|${Math.floor((point.lon - lonFrom) / lonStep + 1e-6)}`;
    const inside = cells.get(at);
    if (inside) inside.push(point);
    else cells.set(at, [point]);
  }
  return [...cells].map(([at, inside]) => {
    const [y, x] = at.split('|').map(Number);
    const [cellSouth, cellWest] = [latFrom + y * latStep, lonFrom + x * lonStep];
    return {
      south: cellSouth, west: cellWest, north: cellSouth + latStep, east: cellWest + lonStep,
      value: together(inside.map((p) => p.value), field), rows: inside.map((p) => p.row),
    };
  });
}

// ── The colors ──────────────────────────────────────────────────────────────

export interface Shades {
  /** The colors from the smallest value to the largest, for a legend: the stops of a CSS gradient. */
  stops: string[];
  min: number;
  max: number;
  of(value: number): string;
}

const rgba = (color: string): number[] => {
  const parts = /^rgba?\(([^)]+)\)$/.exec(seenThrough(color, 1))?.[1].split(/[\s,/]+/).map(Number);
  const alpha = /^rgba\([^)]*[,/]\s*([\d.]+)\s*\)$/.exec(color)?.[1];
  return parts && parts.length >= 3 ? [parts[0], parts[1], parts[2], alpha === undefined ? 1 : Number(alpha)] : [128, 128, 128, 1];
};

/** The color at a place between the first stop (0) and the last (1). */
function between(stops: string[], share: number): string {
  if (stops.length < 2) return stops[0];
  const at = Math.max(0, Math.min(1, share)) * (stops.length - 1);
  const i = Math.min(Math.floor(at), stops.length - 2);
  const [from, to] = [rgba(stops[i]), rgba(stops[i + 1])];
  const mixed = from.map((part, n) => part + (to[n] - part) * (at - i));
  return `rgba(${mixed.slice(0, 3).map(Math.round).join(', ')}, ${Number(mixed[3].toFixed(3))})`;
}

/** What is below zero is drawn in: red, or blue on a map that is red itself. */
const belowZero = (color: string): string => {
  const [red, blue] = [paletteOf('warm')![0], paletteOf('cool')![0]];
  return color === red ? blue : red;
};

/** The palest shade is still seen, on a white page and on a dark one, and is not taken for a place without data. */
const PALEST = 0.22;

/**
 * One color for each value, from a pale shade to the full color, so that a country with half the value looks like half of it. What is
 * below zero has another color, and then zero is in the middle. `own`: the colors an author names, from the smallest to the largest.
 */
export function shadesFor(values: (number | null)[], color: string, own: string[] = []): Shades | null {
  const numbers = values.filter((v): v is number => v !== null);
  if (numbers.length === 0) return null;
  let [min, max] = numbers.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
  const under = belowZero(color);
  const [over, below] = [[seenThrough(color, PALEST), seenThrough(color, 1)], [seenThrough(under, 1), seenThrough(under, PALEST)]];
  if (own.length === 0 && min < 0 && max > 0) {
    // Two scales that meet at zero, so that a small loss is still seen to be a loss.
    const most = Math.max(-min, max);
    [min, max] = [-most, most];
    return { stops: [below[0], `${below[1]} 50%`, `${over[0]} 50%`, over[1]], min, max, of: (value) => (value < 0 ? between(below, 1 + value / most) : between(over, value / most)) };
  }
  const stops = own.length > 0 ? own : min < 0 ? below : over;
  const isOne = min === max;
  return { stops, min, max, of: (value) => (isOne ? (own.length > 0 || min >= 0 ? stops[stops.length - 1] : stops[0]) : between(stops, (value - min) / (max - min))) };
}

// ── The outlines ────────────────────────────────────────────────────────────

type Ring = number[][];
export interface Outline { id?: unknown; properties?: Record<string, unknown> | null; geometry: { type: string; coordinates: any } | null }

const polygonsOf = (outline: Outline): Ring[][] =>
  (outline.geometry?.type === 'Polygon' ? [outline.geometry.coordinates] : outline.geometry?.type === 'MultiPolygon' ? outline.geometry.coordinates : []);

/** The names and codes an outline can have, the ones of a map of the world and of the US that people use most. */
const CODES = ['ISO3166-1-Alpha-2', 'ISO_A2', 'iso_a2', 'ISO2', 'STUSPS', 'postal', 'abbr', 'ISO3166-1-Alpha-3', 'ISO_A3', 'iso_a3', 'name', 'NAME', 'ADMIN'];

/** The place an outline is of. `key`: the property an author's own outlines say it in. Natural Earth has no code for France, Norway and Kosovo ("-99"): they are told by name. */
export function placeOfOutline(outline: Outline, region: MapRegion, key: string): string {
  const said = (name: string) => (name === 'id' ? outline.id : outline.properties?.[name]);
  if (key) return placeOf(region, said(key)) ?? String(said(key) ?? '').toUpperCase();
  for (const name of [...CODES, 'id']) {
    const place = typeof said(name) === 'string' ? placeOf(region, said(name)) : null;
    if (place) return place;
  }
  return '';
}

/** The first ring of a part, its ends and its size, in square degrees as they are at the equator. */
function measured(part: Ring[]): { bounds: Bounds; size: number } {
  let [south, west, north, east, twice] = [90, 180, -90, -180, 0];
  const ring = part[0] ?? [];
  ring.forEach(([lon, lat], i) => {
    [south, west, north, east] = [Math.min(south, lat), Math.min(west, lon), Math.max(north, lat), Math.max(east, lon)];
    const [nextLon, nextLat] = ring[(i + 1) % ring.length];
    twice += lon * nextLat - nextLon * lat;
  });
  return { bounds: [[south, west], [north, east]], size: Math.abs(twice / 2) * Math.cos(((south + north) / 2) * (Math.PI / 180)) };
}

const joined = (a: Bounds | null, b: Bounds): Bounds => (a === null ? b
  : [[Math.min(a[0][0], b[0][0]), Math.min(a[0][1], b[0][1])], [Math.max(a[1][0], b[1][0]), Math.max(a[1][1], b[1][1])]]);

/** In degrees. */
const NEAR = 3;

/** The part of the map these outlines fill, without what lies far away and is small: French Guiana does not make France half the world, and Hawaii not the US the Pacific. */
export function frameOf(outlines: Outline[]): Bounds | null {
  let frame: Bounds | null = null;
  for (const outline of outlines) {
    const parts = polygonsOf(outline).map(measured).sort((a, b) => b.size - a.size);
    if (parts.length === 0) continue;
    const [[south, west], [north, east]] = parts[0].bounds;
    for (const { bounds, size } of parts) {
      const [lat, lon] = [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2];
      const isNear = lat > south - NEAR && lat < north + NEAR && lon > west - NEAR && lon < east + NEAR;
      if (isNear || size * 6 >= parts[0].size) frame = joined(frame, bounds);
    }
  }
  return frame;
}

/** Where Alaska and Hawaii stand on a map of the US, and how large: below the others, as every printed map has them. */
const INSETS: Record<string, { from: [number, number]; to: [number, number]; scale: number }> = {
  AK: { from: [64, -152], to: [26.5, -116.5], scale: 0.35 },
  HI: { from: [20.5, -157.5], to: [25.5, -104.5], scale: 1 },
};

export function withInsets(outlines: Outline[]): Outline[] {
  return outlines.map((outline) => {
    const inset = INSETS[placeOfOutline(outline, 'us_states', '')];
    if (!inset || !outline.geometry) return outline;
    const { from, to, scale } = inset;
    const moved = ([lon, lat]: number[]) => {
      const newLat = to[0] + (lat - from[0]) * scale;
      // The islands behind the date line belong on the left.
      const east = ((lon > 0 ? lon - 360 : lon) - from[1]) * Math.cos(lat * (Math.PI / 180));
      return [to[1] + (east * scale) / Math.cos(newLat * (Math.PI / 180)), newLat];
    };
    const deep = (part: any): any => (typeof part[0] === 'number' ? moved(part) : part.map(deep));
    return { ...outline, geometry: { ...outline.geometry, coordinates: deep(outline.geometry.coordinates) } };
  });
}

