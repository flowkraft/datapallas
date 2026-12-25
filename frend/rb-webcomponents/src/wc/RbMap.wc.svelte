<svelte:options customElement={{ tag: "rb-map", shadow: "none" }} />

<!-- @component A report's rows on a map: countries or states coloured by a value, points, or a heat map. -->

<!--
  rb-map — a map, drawn with Leaflet.

  mapType:
    - "region": each country (or US state) in a shade of one color by its value. It is drawn from the outlines the product
      serves itself, so it needs no internet, and stands on the page as a chart does, light or dark.
    - "pin": a point for each row with a latitude and a longitude, as large as its value.
    - "grid": a heat map: the points in cells, each in a shade by what is in it.
    - "auto" (default): "pin" when the data has a latitude and a longitude, else "region".
  The street map under points and cells comes from OpenStreetMap. Where it cannot be reached the outlines of the countries stand in,
  and a line under the map says so. `tileUrl` / `attribution` name another street map.

  ── Consumer modes (same as every other rb-* component) ────────────────────
  1. Self-contained: `report-id` + `api-base-url` attributes; the component fetches config + data.
     Config: { mapOptions: { regionField, field, mapType, ... } }.
  2. Props-pushed: el.data = [{ country: "Germany", sales: 12345 }, ...], el.options = { regionField: "country", field: "sales" }.

  What is not on the map is said under it (`widgetMapNote-<component id>`), so its colors never pass for all of the data.
-->

<script context="module" lang="ts">
  import leafletCss from 'leaflet/dist/leaflet.css?inline';
  import { fetchOnceMoreIfUnanswered } from '../shared/rb-client';
  import type { MapRegion } from '../shared/places';
  import type { Outline } from './services/map-data';

  /** The outlines the product serves. An author's own are named by `geoJsonUrl`. */
  const OUTLINES: Record<MapRegion, string> = { world_countries: "/geojson/countries.geojson", us_states: "/geojson/us-states.geojson" };

  const outlinesByUrl = new Map<string, Promise<Outline[]>>();
  function outlinesFrom(url: string): Promise<Outline[]> {
    let asked = outlinesByUrl.get(url);
    if (!asked) {
      asked = fetchOnceMoreIfUnanswered(url)
        .then((r) => { if (!r.ok) throw new Error(`The outlines of the map could not be loaded (${r.status}).`); return r.json(); })
        .then((geo) => geo.features as Outline[])
        .catch((e) => { outlinesByUrl.delete(url); throw e; });
      outlinesByUrl.set(url, asked);
    }
    return asked;
  }

  function addLeafletCss() {
    if (document.getElementById("rb-map-leaflet-css")) return;
    const style = document.createElement("style");
    style.id = "rb-map-leaflet-css";
    style.textContent = leafletCss;
    // Before the styles of the component, which say more.
    document.head.prepend(style);
  }

  // The world as the tiles draw it: Web Mercator stops at 85.0511 degrees north and south.
  const TILES_WORLD = [[-85.0511, -180], [85.0511, 180]];
  /** The street map goes on at the sides, where the world starts again. */
  const TILES_AROUND = [[-85.0511, -540], [85.0511, 540]];
  /** Closer than this a single town fills the box, and nobody knows where it is. */
  const CLOSEST = { tiles: 12, outlines: 7 };
  /** The pixels of a tile, with one more: between two scales of the street map the seams between its tiles would show. */
  const TILE = "257px";
  /** So many columns of a row are read in one glance. */
  const MOST_LINES = 8;
</script>

<script lang="ts">
  import { onMount, afterUpdate, onDestroy, tick, createEventDispatcher } from "svelte";
  import { cellFormatOf, writeCellText } from '../shared/cell-format';
  import { firstRows, isCut } from '../shared/first-rows';
  import { PALETTES, paletteOf } from '../shared/chart-colors';
  import { nameForReader } from '../shared/column-titles';
  import { findLatitudeColumn, findLongitudeColumn, isStateColumnName } from "../shared/map-column-names";
  import { inDashboard, numberIn, writeNumber, type NumberFormat } from '../shared/number-format';
  import { onThemeChange } from '../shared/color-under';
  import { followDashboard, type DashboardValues } from '../shared/dashboard-values';
  import { placeName, regionsOf } from '../shared/places';
  import { rbClient } from '../shared/rb-client';
  import { isLightColor } from '../shared/readable-text';
  import { reportQuery } from '../shared/report-query';
  import { CROSS_FILTER_EVENT } from '../shared/slicer-selections';
  import {
    cellsOf, frameOf, noteOfAverages, noteOfPoints, noteOfUnknown, onlySome, placeOfOutline, placesOf, pointsOf, radiusOf, shadesFor, withInsets,
    type Bounds, type Shades,
  } from './services/map-data';

  type Row = Record<string, unknown>;

  export let reportId: string = "";
  export let apiBaseUrl: string = "";
  /** Short-lived token minted by the embedding page's server; unlocks only this report. */
  export let embedToken: string = '';
  /** This widget's client: the address and embed token as they are when it asks. */
  const client = () => rbClient(apiBaseUrl, embedToken);
  export let componentId: string = "";
  export let reportParams: Record<string, string> = {};
  export let testMode: boolean = false;

  /** A click on a country, a state or a point selects its value for the whole dashboard, the way a slicer pick does. */
  export let clicksFilter: boolean = false;
  /** The most rows its question reads. With so many there are more, and the total of a place would be only a part of it. */
  export let rowLimit: number = 0;

  export let data: Record<string, any>[] = [];
  export let options: {
    mapType?: "auto" | "region" | "pin" | "grid";
    /** Without one the names in the data say it. */
    region?: "auto" | MapRegion;
    /** The column with the countries or states; on a map of points, the one with their names. */
    regionField?: string;
    /** The number. Without one the map counts its rows. */
    field?: string;
    /** What the number is called. */
    label?: string;
    format?: string;
    currency?: string;
    decimals?: number;
    compact?: boolean;
    prefix?: string;
    suffix?: string;
    latitudeField?: string;
    longitudeField?: string;
    /** The name of a color set (`chart-colors.ts`): the map is drawn in shades of its first color. */
    palette?: string;
    /** Colors of an author's own, from the smallest value to the largest. */
    colorScale?: string[];
    legend?: boolean;
    clicksFilter?: boolean;
    geoJsonUrl?: string;
    /** The property of an author's own outlines that holds the name or the code of the place. */
    geoJsonKey?: string;
    tileUrl?: string;
    attribution?: string;
    zoom?: number | null;
    center?: [number, number] | null;
    fitBounds?: boolean;
  } = {};

  export let width: string | number | undefined = undefined;
  export let height: string | number | undefined = undefined;

  let container: HTMLDivElement;
  /** What the dashboard around it says for all its widgets. */
  let dashboard: DashboardValues = {};
  let stopFollowing: (() => void) | undefined;
  /** How its number is written. */
  let how: NumberFormat = {};
  let selfFetchLoading = false;
  let error: string | null = null;
  let problem = "";
  let note = "";
  let legend: { title: string; shades?: Shades; sizes?: number[]; ends: string[] } | null = null;
  /** Alaska and Hawaii stand where a legend is on every other map. */
  let isUsMap = false;
  let legendBox: HTMLElement | undefined;
  /** Points stand in the corner of the legend, and there are fewer at the top right. */
  let isLegendAbove = false;
  const dispatch = createEventDispatcher();

  $: clicks = clicksFilter || options?.clicksFilter === true;
  /** Everything a drawing is made of: another one of these is another drawing. */
  $: wanted = { data, options, rowLimit, dashboard };

  let L: any = null;
  let map: any = null;
  let shapes: any = null;
  let tiles: any = null;
  let pointsRenderer: any = null;
  /** What the map frames: kept, so the box can be framed again once it has its real size. */
  let frame: Bounds | null = null;
  let isDark = false;

  /** The Leaflet map, for a page that wants to add its own to it after `ready`. */
  export function getMapInstance() { return map; }

  // ── What is asked ─────────────────────────────────────────────────────────

  /** The columns as the data writes them: a database can answer in capitals. */
  function columnsOf(rows: Row[]) {
    const names = Object.keys(rows[0] ?? {});
    const said = (name: string | undefined) => name && (names.find((c) => c.toLowerCase() === name.toLowerCase()) ?? name);
    const isNumber = (name: string) => rows.slice(0, 20).some((row) => numberIn(row[name]) !== null);
    // A map that was told what it is and names no number counts its rows.
    const isTold = !!options.mapType && options.mapType !== "auto";
    const latitude = said(options.latitudeField) || findLatitudeColumn(names) || "";
    const longitude = said(options.longitudeField) || findLongitudeColumn(names) || "";
    const others = names.filter((c) => c !== latitude && c !== longitude);
    const texts = others.filter((c) => !isNumber(c));
    const place = said(options.regionField) || texts.find((c) => regionsOf(rows.slice(0, 200).map((row) => row[c])).length > 0) || texts[0] || "";
    return { latitude, longitude, place, field: said(options.field) || (isTold ? "" : others.find(isNumber)) || "" };
  }

  /** Which map: the author's, else the one that knows the places. CA, DE and IN are on both, and then the name of the column says it. */
  function regionOf(rows: Row[], place: string): MapRegion {
    if (options.region && options.region !== "auto") return options.region;
    const known = regionsOf(rows.map((row) => row[place]));
    return known.length > 1 && isStateColumnName(place) ? "us_states" : known[0] ?? "world_countries";
  }

  // ── The map ───────────────────────────────────────────────────────────────

  // Drawings overlap (the first one on mount, the next when the data lands) and a map of countries waits for its outlines:
  // only the newest may draw, or both add their shapes.
  let drawing = 0;

  async function draw() {
    if (!container) return;
    const mine = ++drawing;
    try {
      addLeafletCss();
      L = L ?? (await import("leaflet")).default;
      if (mine !== drawing || !container) return;
      const isNew = !map;
      if (isNew) open();

      const rows = data ?? [];
      const columns = columnsOf(rows);
      how = inDashboard(options, columns.field, rows.map((row) => row[columns.field]), dashboard);
      const type = options.mapType && options.mapType !== "auto" ? options.mapType : columns.latitude && columns.longitude ? "pin" : "region";
      const isRegion = type === "region";
      const region = isRegion ? regionOf(rows, columns.place) : null;
      const outlines = region ? await outlinesFrom(options.geoJsonUrl || OUTLINES[region]) : [];
      if (mine !== drawing || !map) return;

      shapes.clearLayers();
      frame = null;
      [problem, note, legend] = ["", "", null];
      streets(!isRegion || !!options.tileUrl);
      isUsMap = region === "us_states" && !options.geoJsonUrl && !options.tileUrl;
      if (region) drawRegions(rows, columns, region, isUsMap ? withInsets(outlines) : outlines);
      else if (rows.length > 0) drawPoints(rows, columns, type === "grid");
      if (!isRegion && !tiles) void withoutStreets();
      container.setAttribute("data-shape-count", String(shapes.getLayers().reduce((n: number, layer: any) => n + (layer.getLayers?.().length ?? 1), 0)));
      look();
      if (isNew) dispatch("ready", { map });
    } catch (err: any) {
      problem = err?.message ?? "The map could not be drawn.";
      dispatch("renderError", { message: problem });
    }
  }

  function open() {
    map = L.map(container, { zoomSnap: 0.25, maxBoundsViscosity: 1, scrollWheelZoom: false, dragging: !L.Browser.mobile });
    map.attributionControl.setPrefix(false);
    // The two buttons are Leaflet's: they get the id of this map as soon as they are there.
    if (componentId) for (const [way, id] of [["in", "btnMapZoomIn"], ["out", "btnMapZoomOut"]]) container.querySelector(`.leaflet-control-zoom-${way}`)?.setAttribute("id", `${id}-${componentId}`);
    map.setView([20, 0], 2);
    shapes = L.layerGroup().addTo(map);
    pointsRenderer = L.canvas({ padding: 0.3 });
    // Over the street map, under the points.
    map.createPane("outlines").style.zIndex = "250";
    // The wheel scrolls the page until the reader clicks the map, and again when the pointer leaves it.
    map.on("click", () => map.scrollWheelZoom.enable());
    container.addEventListener("mouseleave", () => map?.scrollWheelZoom.disable());
    resizes = new ResizeObserver(() => { setTimeout(() => { if (map) { map.invalidateSize({ animate: false }); look(); } }, 0); });
    resizes.observe(container);
    stopWatchingTheme = onThemeChange(readTheme);
    readTheme();
  }
  let resizes: ResizeObserver | null = null;
  let stopWatchingTheme: (() => void) | null = null;
  const readTheme = () => { isDark = isLightColor(getComputedStyle(container).color); };

  /**
   * The part of the map to show: what the data is on, or what the author says. Asked again whenever the box changes its size, for on
   * a dashboard that is still laid out it is not the final one.
   *
   * Without an animation. One that still runs swallows the next change of the zoom, and the map stayed where it opened, West Africa;
   * and one that ends after its box left the page throws inside Leaflet.
   */
  function look() {
    // A box higher than any screen is one still being laid out: thousands of tiles would be asked for it.
    if (!map || !container?.isConnected || container.clientWidth === 0 || container.clientHeight === 0 || container.clientHeight > 5000) return;
    const onStreets = !!tiles;
    const world = onStreets ? L.latLngBounds(TILES_AROUND) : L.latLngBounds(everything ?? TILES_WORLD).pad(0.1);
    // Streets fill the box to its edges, never with gray beyond the world: as high as the box, and over again at its sides, so that all the
    // points have room in a wide and flat box too. Outlines stand in it as a drawing does, all of them at once.
    map.options.minZoom = 0;
    map.options.minZoom = onStreets ? Math.max(0, Math.ceil(4 * Math.log2(container.clientHeight / 256)) / 4) : map.getBoundsZoom(world);
    map.setMaxBounds(null);
    if (options.center && options.zoom != null) map.setView(options.center, options.zoom, { animate: false });
    else if (options.fitBounds === false) map.setView([20, 0], Math.max(2, map.options.minZoom), { animate: false });
    else map.fitBounds(L.latLngBounds(frame ?? everything ?? TILES_WORLD).pad(0.04), {
      animate: false, maxZoom: onStreets ? CLOSEST.tiles : CLOSEST.outlines, padding: onStreets ? [16, 16] : [0, 0], // a point is drawn whole
    });
    if (onStreets) map.panInsideBounds(world, { animate: false });
    map.options.maxBounds = world;
    map.fire("zoomlevelschange");
    void tick().then(placeLegend);
  }
  /** A legend hides no point where another corner is free. */
  function placeLegend() {
    if (!map || !legendBox || !container) return;
    const { offsetWidth: width, offsetHeight: height } = legendBox, margin = 8;
    const points = shapes.getLayers().filter((shape: any) => shape.getRadius).map((shape: any) => ({ ...map.latLngToContainerPoint(shape.getLatLng()), r: shape.getRadius() }));
    const below = points.filter(({ x, y, r }: any) => x - r < margin + width && y + r > container.clientHeight - margin - height).length;
    const above = points.filter(({ x, y, r }: any) => x + r > container.clientWidth - margin - width && y - r < margin + height).length;
    isLegendAbove = above < below;
  }
  /** All that a map of countries or states can show. */
  let everything: Bounds | null = null;

  // ── The street map ────────────────────────────────────────────────────────

  /** The street map that did not answer: it is not asked again for every new drawing. */
  let missing = "";

  function streets(wantsThem: boolean) {
    const url = options.tileUrl || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    if (tiles && (!wantsThem || tiles._url !== url)) { tiles.remove(); tiles = null; }
    if (!wantsThem || tiles || missing === url) return;
    // Each tile names the site it is drawn on (its origin, nothing more): OpenStreetMap answers a tile asked with no Referer with a
    // picture that says "Access blocked", with status 200. A published dashboard sends no referrer at all, to keep a share token in its
    // address from leaving the page; an origin carries no path and no query, so the token stays where it is.
    tiles = L.tileLayer(url, {
      maxZoom: 18, referrerPolicy: "strict-origin",
      attribution: options.attribution ?? '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    });
    tiles.on("tileloadstart", ({ tile }: any) => { tile.style.width = tile.style.height = TILE; });
    let hasOne = false;
    tiles.once("tileload", () => { hasOne = true; });
    tiles.once("tileerror", () => setTimeout(() => {
      if (hasOne || tiles?._url !== url) return;
      missing = url;
      tiles.remove();
      tiles = null;
      void withoutStreets();
      look();
    }, 1500));
    tiles.addTo(map);
  }

  async function withoutStreets() {
    note = [note, "The street map could not be loaded."].filter(Boolean).join(". ");
    const mine = drawing;
    const outlines = await outlinesFrom(OUTLINES.world_countries).catch(() => []);
    if (mine !== drawing || !map) return;
    L.geoJSON({ type: "FeatureCollection", features: outlines }, { interactive: false, renderer: L.svg({ pane: "outlines" }), pane: "outlines", style: () => EMPTY })
      .addTo(shapes);
  }

  // ── What is drawn ─────────────────────────────────────────────────────────

  const LINE = "color-mix(in oklab, currentColor 35%, transparent)";
  const EMPTY = { fillColor: "color-mix(in oklab, currentColor 9%, transparent)", fillOpacity: 1, color: LINE, weight: 0.5, opacity: 1 };

  /** The one color of the map: the author's pick, the dashboard's, or the first of the charts'. */
  function color(): string {
    return (paletteOf(options.palette) ?? paletteOf(dashboard.palette) ?? PALETTES[0].colors)[0];
  }

  type Columns = ReturnType<typeof columnsOf>;
  const labelOf = ({ field }: Columns) => options.label || (field ? nameForReader(field) : "Rows");
  const written = (value: number | null) => (value === null ? "No data" : writeNumber(value, how));

  const noteOf = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(". ");
  const cutNote = (rows: Row[]) => (isCut(rows.length, rowLimit) ? firstRows(rows.length) : undefined);

  function drawRegions(rows: Row[], columns: Columns, region: MapRegion, outlines: Outline[]) {
    everything = frameOf(outlines);
    const { places, unknown } = placesOf(rows, region, columns.place, columns.field);
    problem = onlySome(rows.length, rowLimit, places.size + unknown.size) ?? "";
    if (problem) return;
    note = noteOf(cutNote(rows), noteOfUnknown(places, unknown, columns.field, how), noteOfAverages(places.values(), columns.field));
    if (rows.length > 0 && places.size === 0) problem = `None of these is ${region === "us_states" ? "a US state" : "a country"} the map knows.`;
    const shades = shadesFor([...places.values()].map((p) => p.value), color(), options.colorScale);
    legendOf(columns, shades);

    const answered: Outline[] = [];
    const layer = L.geoJSON({ type: "FeatureCollection", features: outlines }, {
      style: (outline: Outline) => {
        const value = places.get(placeOfOutline(outline, region, options.geoJsonKey ?? ""))?.value ?? null;
        return value === null || !shades ? EMPTY : { ...EMPTY, fillColor: shades.of(value) };
      },
      onEachFeature: (outline: Outline, shape: any) => {
        const code = placeOfOutline(outline, region, options.geoJsonKey ?? "");
        const place = places.get(code);
        if (place) answered.push(outline);
        const name = place && place.name.length > 3 ? place.name : code.length === 2 ? placeName(region, code) : String(outline.properties?.name ?? code);
        shape.bindTooltip(tooltip(name, [[labelOf(columns), written(place?.value ?? null)]]), { sticky: true });
        shape.on({
          mouseover: () => shape.setStyle({ weight: 1.5, color: "currentColor" }).bringToFront(),
          mouseout: () => layer.resetStyle(shape),
          click: () => {
            dispatch("regionClick", { row: place?.rows[0], key: code, feature: outline });
            select(place?.rows[0], columns.place);
          },
        });
      },
    });
    shapes.addLayer(layer);
    // People know the US by its whole shape; of the world they want the part with the data.
    frame = isUsMap ? everything : frameOf(answered);
  }

  function drawPoints(rows: Row[], columns: Columns, asCells: boolean) {
    everything = null;
    if (!columns.latitude || !columns.longitude) { problem = "A map of points needs a latitude and a longitude."; return; }
    const { points, without } = pointsOf(rows, columns.latitude, columns.longitude, columns.field);
    problem = (asCells && onlySome(rows.length, rowLimit, 0)) || "";
    if (problem) return;
    note = noteOf(cutNote(rows), noteOfPoints(without, rows.length));
    if (points.length === 0) return;
    const numbers = points.map((p) => p.value).filter((v): v is number => v !== null);
    const drawn = color();
    if (asCells) {
      const cells = cellsOf(points, columns.field);
      const shades = shadesFor(cells.map((c) => c.value), drawn, options.colorScale);
      legendOf(columns, shades);
      for (const cell of cells) {
        const corners = [[cell.south, cell.west], [cell.north, cell.east]];
        const count = `${writeNumber(cell.rows.length)} ${cell.rows.length === 1 ? "row" : "rows"}`;
        shapes.addLayer(L.rectangle(corners, {
          renderer: pointsRenderer, stroke: false, fillOpacity: 0.85,
          fillColor: cell.value === null || !shades ? "rgba(128, 128, 128, 0.3)" : shades.of(cell.value),
        }).bindTooltip(tooltip("", [[labelOf(columns), written(cell.value)], ...(cell.rows.length > 1 && columns.field ? [["", count]] : [])] as [string, string][]), { sticky: true })
          .on("click", () => dispatch("pointClick", { row: cell.rows[0], lat: cell.south, lon: cell.west })));
      }
      frame = cells.reduce<Bounds>(([[s, w], [n, e]], c) => [[Math.min(s, c.south), Math.min(w, c.west)], [Math.max(n, c.north), Math.max(e, c.east)]], [[90, 180], [-90, -180]]);
      return;
    }
    const largest = numbers.reduce((a, b) => Math.max(a, b), 0);
    const hasSizes = !!columns.field && numbers.some((n) => n !== numbers[0]);
    if (hasSizes) legendOf(columns, null, [numbers.reduce((a, b) => Math.min(a, b), Infinity), largest].map((n) => [n, radiusOf(n, largest, points.length)]) as [number, number][]);
    const others = Object.keys(rows[0]).filter((c) => ![columns.latitude, columns.longitude, columns.place, columns.field].includes(c)).slice(0, MOST_LINES);
    const formats = others.map((c) => inDashboard(cellFormatOf(c, rows.map((r) => r[c])), c, rows.map((r) => r[c]), dashboard));
    for (const { lat, lon, value, row } of points) {
      const lines = others.map((c, i): [string, string] => [nameForReader(c), writeCellText(row[c], formats[i], c)]).filter(([, text]) => text !== "");
      if (columns.field) lines.unshift([labelOf(columns), written(value)]);
      shapes.addLayer(L.circleMarker([lat, lon], {
        renderer: pointsRenderer, radius: hasSizes ? radiusOf(value, largest, points.length) : points.length > 60 ? 5 : 8,
        color: "#fff", weight: 1, opacity: 0.9, fillColor: drawn, fillOpacity: hasSizes ? 0.65 : 0.85,
      }).bindTooltip(() => tooltip(columns.place ? String(row[columns.place] ?? "") : "", lines))
        .on("click", () => {
          dispatch("pointClick", { row, lat, lon });
          select(row, columns.place);
        }));
    }
    frame = points.reduce<Bounds>(([[s, w], [n, e]], p) => [[Math.min(s, p.lat), Math.min(w, p.lon)], [Math.max(n, p.lat), Math.max(e, p.lon)]], [[90, 180], [-90, -180]]);
  }

  /** What the colors and the sizes mean. Values that are all the same need no scale. */
  function legendOf(columns: Columns, shades: Shades | null, sizes?: [number, number][]) {
    const isScale = shades !== null && shades.min !== shades.max;
    if (options.legend === false || (!isScale && !sizes)) return;
    const ends = sizes ? sizes.map(([n]) => n) : [shades!.min, shades!.max];
    legend = { title: labelOf(columns), shades: isScale ? shades! : undefined, sizes: sizes?.map(([, radius]) => radius), ends: ends.map(written) };
  }

  /** The value of what was clicked, for the other widgets of the dashboard. A country without data has none. */
  function select(row: Row | undefined, field: string) {
    const value = row && field ? String(row[field] ?? "") : "";
    if (clicks && value) dispatch(CROSS_FILTER_EVENT, { field, value });
  }

  function tooltip(name: string, lines: [string, string][]): HTMLElement {
    const all = document.createElement("div");
    const add = (text: string, isTitle: boolean) => {
      const line = document.createElement("div");
      line.textContent = text;
      if (isTitle) line.style.fontWeight = "600";
      all.appendChild(line);
    };
    if (name) add(name, true);
    for (const [label, value] of lines) add(label ? `${label}: ${value}` : value, false);
    return all;
  }

  // ── Its life ──────────────────────────────────────────────────────────────

  let isReady = false;
  let drawn: unknown;
  /** Only when something of the drawing changed: what `draw` writes itself (`note`, `legend`) comes through here too. */
  function drawWhatChanged() {
    if (!isReady || selfFetchLoading || error || wanted === drawn) return;
    drawn = wanted;
    void draw();
  }
  afterUpdate(drawWhatChanged);

  onMount(async () => {
    stopFollowing = followDashboard(container, (values) => { dashboard = values; });
    await tick();
    const hostEl = container?.closest("rb-map");
    if (hostEl) {
      if (!reportId) reportId = hostEl.getAttribute("report-id") || "";
      if (!apiBaseUrl) apiBaseUrl = hostEl.getAttribute("api-base-url") || "";
      if (!embedToken) embedToken = hostEl.getAttribute('embed-token') || '';
      if (!rowLimit) rowLimit = Number(hostEl.getAttribute('row-limit')) || 0;
      if (!componentId) componentId = hostEl.getAttribute("component-id") || "";
      if (!Object.keys(reportParams).length) {
        const rp = hostEl.getAttribute('report-params');
        if (rp) try { reportParams = JSON.parse(rp); } catch(e) {}
      }
      if (!testMode) {
        if (hostEl.getAttribute("clicks-filter") === "true") clicksFilter = true;
        const tm = hostEl.getAttribute("test-mode");
        if (tm === "true" || tm === "") testMode = true;
      }
    }
    if (reportId && apiBaseUrl) {
      selfFetchLoading = true;
      try {
        const config = await client().config(reportId);
        if (componentId && config.namedMapOptions?.[componentId]) options = { ...config.namedMapOptions[componentId], ...options };
        else if (config.mapOptions) options = { ...config.mapOptions, ...options };
        await fetchRows(reportParams);
      } catch (err: any) {
        error = err?.message ?? "Self-fetch failed";
        dispatch("fetchError", { message: error });
      }
      selfFetchLoading = false;
    }
    isReady = true;
    await tick();
    drawWhatChanged();
  });

  async function fetchRows(params: Record<string, string>) {
    const qs = reportQuery(params);
    if (testMode) qs.set("testMode", "true");
    if (componentId) qs.set("componentId", componentId);
    const result: any = await client().data(reportId, qs);
    data = Array.isArray(result) ? result : (result?.data ?? []);
    dispatch("dataFetched", { data, totalRows: result?.totalRows ?? data.length });
  }

  /** Asks for its rows again, with these parameters over its own. */
  export async function reload(params: Record<string, string> = {}) {
    if (reportId && apiBaseUrl) await fetchRows({ ...reportParams, ...params });
  }

  onDestroy(() => {
    stopFollowing?.();
    drawing++;
    resizes?.disconnect();
    stopWatchingTheme?.();
    // A zoom still animating ends on a 250 ms timer that remove() does not cancel, and on the removed map that end throws from inside
    // Leaflet. Its end of a zoom does nothing when the map is not zooming, so the map is told it is not before it goes.
    if (map) map._animatingZoom = false;
    try { map?.remove(); } catch {}
    map = null;
  });
</script>

<style>
  .rb-map-box { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 240px; }
  .rb-map-frame { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
  /* A stacking context of its own: the panes of the map stand under the menus of the page. */
  .rb-map-root { position: absolute; inset: 0; z-index: 0; }
  .rb-map-loading, .rb-map-error { padding: 1rem; text-align: center; font-size: 12px; }
  .rb-map-loading { color: var(--color-base-content, #666); }
  .rb-map-error { color: var(--color-error, #dc3545); background: var(--color-base-100, #fff5f5); border: 1px solid var(--color-error, #dc3545); border-radius: 4px; }
  /* What a reader has to know of what is not drawn. */
  .rb-map-note { flex: none; font-size: 11px; line-height: 16px; padding: 2px 4px 0; opacity: 0.7; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rb-map-problem {
    position: absolute; inset: 0; z-index: 1; display: flex; align-items: center; justify-content: center; padding: 1rem; text-align: center;
    font-size: 13px; line-height: 1.45; pointer-events: none;
  }
  .rb-map-legend {
    position: absolute; left: 8px; bottom: 8px; z-index: 1; pointer-events: none; padding: 4px 8px 5px; border-radius: 4px; font-size: 11px; line-height: 15px;
    background: color-mix(in oklab, var(--rb-surface, var(--color-base-100, #fff)) 82%, transparent);
  }
  .rb-map-legend-right { left: auto; right: 8px; }
  .rb-map-legend-above { bottom: auto; top: 8px; }
  .rb-map-shades { height: 8px; min-width: 120px; margin: 3px 0 2px; border-radius: 2px; }
  .rb-map-ends { display: flex; justify-content: space-between; gap: 16px; opacity: 0.8; }
  .rb-map-size { display: inline-flex; align-items: center; gap: 6px; }
  .rb-map-size i { display: block; border-radius: 50%; border: 1px solid currentColor; opacity: 0.8; }

  :global(rb-map .leaflet-container) { background: transparent; font: inherit; }
  /* The map is moved with the pointer; a hand says something happens on a click. */
  :global(rb-map .rb-map-root:not(.rb-map-clicks) .leaflet-interactive) { cursor: inherit; }
  :global(rb-map .leaflet-interactive:focus) { outline: none; }
  /* The streets are drawn for a light page. */
  :global(rb-map .rb-map-dark .leaflet-tile-pane) { filter: invert(1) hue-rotate(180deg) brightness(0.9) contrast(0.85); }
  :global(rb-map .leaflet-container img.leaflet-tile) { mix-blend-mode: normal; }
  :global(rb-map .leaflet-tooltip), :global(rb-map .leaflet-bar), :global(rb-map .leaflet-bar a), :global(rb-map .leaflet-bar a:hover) {
    background: var(--rb-surface, var(--color-base-100, #fff)); color: var(--color-base-content, #222);
    border-color: var(--rb-border, color-mix(in oklab, currentColor 18%, transparent));
  }
  :global(rb-map .leaflet-tooltip) { font-size: 12px; line-height: 1.4; }
  :global(rb-map .leaflet-tooltip::before) { display: none; }
  :global(rb-map .leaflet-bar a.leaflet-disabled) { background: var(--rb-surface, var(--color-base-100, #fff)); color: color-mix(in oklab, currentColor 40%, transparent); }
  :global(rb-map .leaflet-container .leaflet-control-attribution) { font-size: 10px; background: color-mix(in oklab, var(--rb-surface, var(--color-base-100, #fff)) 70%, transparent); color: inherit; }
  :global(rb-map .leaflet-control-attribution:empty) { display: none; }
  :global(rb-map .leaflet-control-attribution a) { color: inherit; }
</style>

{#if selfFetchLoading}
  <div class="rb-map-loading" id={componentId ? `widgetLoading-${componentId}` : undefined}>Loading map…</div>
{/if}
{#if error}
  <div class="rb-map-error" id={componentId ? `widgetError-${componentId}` : undefined}>{error}</div>
{/if}
<div class="rb-map-box" style:display={selfFetchLoading || error ? "none" : "flex"} style:width={width ? String(width) : undefined} style:height={height ? String(height) : undefined}>
  <div class="rb-map-frame">
    <div class="rb-map-root" class:rb-map-dark={isDark} class:rb-map-clicks={clicks} bind:this={container} id={componentId ? `widgetMap-${componentId}` : undefined}></div>
    {#if problem}
      <div class="rb-map-problem" id={componentId ? `widgetMapProblem-${componentId}` : undefined}>{problem}</div>
    {/if}
    {#if legend}
      <div class="rb-map-legend" class:rb-map-legend-right={isUsMap || isLegendAbove} class:rb-map-legend-above={isLegendAbove} bind:this={legendBox} id={componentId ? `widgetMapLegend-${componentId}` : undefined}>
        <div>{legend.title}</div>
        {#if legend.shades}
          <div class="rb-map-shades" style:background={`linear-gradient(to right, ${legend.shades.stops.join(", ")})`}></div>
          <div class="rb-map-ends">{#each legend.ends as end}<span>{end}</span>{/each}</div>
        {:else if legend.sizes}
          <div class="rb-map-ends">
            {#each legend.sizes as radius, i}<span class="rb-map-size"><i style:width={`${2 * radius}px`} style:height={`${2 * radius}px`}></i>{legend.ends[i]}</span>{/each}
          </div>
        {/if}
      </div>
    {/if}
  </div>
  {#if note}
    <div class="rb-map-note" id={componentId ? `widgetMapNote-${componentId}` : undefined} title={note}>{note}</div>
  {/if}
</div>
