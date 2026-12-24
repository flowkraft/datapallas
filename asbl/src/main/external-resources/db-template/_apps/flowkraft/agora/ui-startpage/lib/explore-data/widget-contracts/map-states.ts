// The states of a map: places in the shade of their number, points, or a heat map.
import type { ContractControl, LeftOut, WidgetState } from "./form";

const KIND: ContractControl = { id: "btnMapType-*", label: "Show", why: "The data has countries or positions, or both, and each is another map: whole countries, single points, or where most of them are." };
const VALUE: ContractControl = { id: "selectMapMetric", label: "Value", why: "What makes a point large or a cell dark. Without one all points are the same, and a heat map counts them." };
const TITLE: ContractControl = { id: "inputWidgetTitle", label: "Title", why: "It says what the map shows by itself, and an owner has better words for it." };
const FORMAT: ContractControl = { id: "selectMapFormat", label: "Number format", why: "The legend and the tooltips are written in it." };
const CURRENCY: ContractControl = { id: "selectMapCurrency", label: "Currency", why: "The amounts are money, and nothing in the data says whose." };
const DECIMALS: ContractControl = { id: "inputMapDecimals", label: "Decimals", why: "Nobody needs the cents of a country's revenue." };
const SHORT: ContractControl = { id: "chkMapCompact", label: "Short numbers (1.2K)", why: "A legend is small." };
const COLORS: ContractControl = { id: "btnMapPalette-*", label: "Colors", why: "To match the company's colors or the other widgets. A map takes one color, from pale to full." };
const MAP_OF: ContractControl = { id: "selectMapRegion", label: "Map of", why: "CA is Canada and California: the name of the column decides, and it can be wrong." };
const LEGEND: ContractControl = { id: "chkMapLegend", label: "Legend", why: "On a very small map it covers a country." };
const CLICKS: ContractControl = { id: "chkMapClicksFilter", label: "Clicks filter the dashboard", why: "Lets a reader pick a country and see the other widgets for it alone." };
const END: ContractControl[] = [
  { id: "chkWidgetTitle", label: "Show the title", why: "A heading over the widget may say it already." },
  { id: "inputWidgetSubtitle", label: "Subtitle", why: "Room for the period or the source, under the title." },
  { id: "inputNoDataMessage", label: "When there is no data, say", why: "An empty map can say why it is empty in the owner's own words." },
];
const MORE = [LEGEND, CLICKS, ...END];

const ONE_OF_EACH: LeftOut = { what: "Place, Value", why: "There is one column with places and one number, and nothing to choose. They come with the second.", code: "regionField, field" };
const LEFT_OUT: LeftOut[] = [
  { what: "The part of the world to show", why: "It is the part the data is on, and a reader can come closer.", code: "center, zoom" },
  { what: "Colors of one's own", why: "One color from pale to full reads right by itself. Several are for a map with a meaning of its own.", code: "colorScale" },
  { what: "Another street map, other outlines", why: "Sales areas and districts are not in the product, and few have a file with them.", code: "tileUrl, geoJsonUrl" },
  { what: "Names written on the map", why: "Small countries have no room for them. The name and the number come with the pointer." },
];
const NO_POINTS = { what: "Show", why: "Points and a heat map need a latitude and a longitude, and there is none.", control: "btnMapType-*" };
const NO_STREETS = { what: "Latitude, Longitude", why: "A country is found by its name.", control: "selectMapLatField" };

export const MAP_STATES: WidgetState[] = [
  {
    id: "map-countries",
    name: "Map: a country and a number",
    widget: "map",
    question: { table: "dash_demo.orders", summarize: [{ aggregation: "sum", field: "total_amount" }], groupBy: ["country_code"] },
    settings: { mapType: "region", regionField: "country_code", region: "world_countries", field: "total_amount_sum", format: "currency", currency: "USD", decimals: 0 },
    shows: "Each country in a shade of one color, darker with more money, and what the palest and the fullest shade stand for. It needs no internet.",
    widgetSays: ["Total amount by country", "$"],
    visible: [TITLE, FORMAT, CURRENCY, DECIMALS, SHORT, COLORS],
    moreOptions: MORE,
    leftOut: [ONE_OF_EACH, ...LEFT_OUT],
    traps: [NO_POINTS, NO_STREETS],
  },
  {
    id: "map-places-nobody-knows",
    name: "Map: places it does not know",
    widget: "map",
    question: { sql: "SELECT * FROM (VALUES ('Germany', 120), ('France', 80), ('Atlantis', 600), ('Narnia', 300), ('EMEA', 40)) AS t(country, orders)" },
    settings: { mapType: "region", regionField: "country", region: "world_countries", field: "orders", format: "number" },
    shows: "Germany and France, close up. Under the map a line says what is not on it, and how much of the whole that is.",
    widgetSays: ["Orders by country", "Not on the map: Atlantis, Narnia and EMEA (940 of 1,140)"],
    visible: [TITLE, FORMAT, DECIMALS, COLORS],
    moreOptions: MORE,
    leftOut: [ONE_OF_EACH, ...LEFT_OUT],
    traps: [NO_POINTS],
  },
  {
    id: "map-us-states",
    name: "Map: codes of states that are countries too",
    widget: "map",
    question: { sql: "SELECT * FROM (VALUES ('CA', 940), ('GA', 320), ('IN', 210), ('DE', 90), ('CO', 280)) AS t(state, orders)" },
    settings: { mapType: "region", regionField: "state", region: "us_states", field: "orders", format: "number" },
    shows: "The whole US with Alaska and Hawaii below it: the column is called \"state\", so CA is California.",
    widgetSays: ["Orders by state"],
    visible: [TITLE, FORMAT, DECIMALS, COLORS],
    moreOptions: [MAP_OF, ...MORE],
    leftOut: [ONE_OF_EACH, ...LEFT_OUT],
    traps: [NO_POINTS],
  },
  {
    id: "map-below-zero",
    name: "Map: numbers below zero",
    widget: "map",
    question: { sql: "SELECT * FROM (VALUES ('Germany', -120000.5), ('United Kingdom', 88000), ('France', -4000), ('Spain', 52000), ('Italy', 0)) AS t(country, profit)" },
    settings: { mapType: "region", regionField: "country", region: "world_countries", field: "profit", format: "currency", currency: "USD", decimals: 0 },
    shows: "Losses in red and gains in blue. A small loss is pale red, so it is still seen to be one.",
    widgetSays: ["Profit by country", "-$120,001"],
    visible: [TITLE, FORMAT, CURRENCY, DECIMALS, SHORT, COLORS],
    moreOptions: MORE,
    leftOut: [ONE_OF_EACH, ...LEFT_OUT, { what: "The color of a loss", why: "It is red, or blue where the map is red itself.", code: "colorScale" }],
    traps: [NO_POINTS],
  },
  {
    id: "map-points",
    name: "Map: a latitude, a longitude and a number",
    widget: "map",
    question: { table: "dash_demo.warehouses" },
    settings: { mapType: "pin", regionField: "name", latitudeField: "latitude", longitudeField: "longitude", field: "capacity_units", format: "number" },
    shows: "A point where each warehouse is, larger with more capacity, on a street map.",
    widgetSays: ["Capacity units by name", "120,000", "OpenStreetMap"],
    visible: [KIND, VALUE, TITLE, FORMAT, DECIMALS, SHORT, COLORS],
    moreOptions: MORE,
    leftOut: [{ what: "Place, Latitude, Longitude", why: "There is one of each.", code: "regionField, latitudeField, longitudeField" }, ...LEFT_OUT],
    traps: [{ what: "Map of", why: "There is no country or state to color.", control: "selectMapRegion" }],
  },
  {
    id: "map-points-and-countries",
    name: "Map: positions and countries, no number",
    widget: "map",
    question: { table: "dash_demo.geo_cities" },
    settings: { mapType: "pin", regionField: "city", latitudeField: "latitude", longitudeField: "longitude" },
    shows: "A point for each city, all the same size, for there is nothing to measure them by.",
    widgetSays: ["OpenStreetMap"],
    visible: [KIND, { id: "selectMapDimension", label: "Place", why: "What the pointer calls a point, and what a click filters by: the city, or its country." }, TITLE, COLORS],
    moreOptions: [CLICKS, ...END],
    leftOut: [{ what: "Value, Number format, Legend", why: "There is no number to choose, to write or to explain." }, ...LEFT_OUT],
    traps: [{ what: "Value", why: "Its only answer would be \"none\".", control: "selectMapMetric" }, { what: "Number format", why: "No number is written.", control: "selectMapFormat" }],
  },
  {
    id: "map-heat",
    name: "Map: a heat map of many positions",
    widget: "map",
    question: { sql: "SELECT 41 + ((i * 37) % 130) / 10.0 AS latitude, -4 + ((i * 53) % 220) / 10.0 AS longitude, (i * i) % 9000 + 100 AS revenue FROM range(1, 1401) t(i)" },
    settings: { mapType: "grid", latitudeField: "latitude", longitudeField: "longitude", field: "revenue", format: "currency", currency: "USD", decimals: 0 },
    shows: "The map in squares, each in a shade by the revenue in it. The map cuts the squares itself; nobody has to group anything.",
    widgetSays: ["Revenue", "$"],
    visible: [KIND, { ...VALUE, why: "What is added up in a square: the revenue, or how many points there are." }, TITLE, FORMAT, CURRENCY, DECIMALS, SHORT, COLORS],
    moreOptions: [LEGEND, ...END],
    leftOut: [{ what: "The size of a square", why: "It fits the part of the world the points are on. A query with its own groups is drawn in those." }, ...LEFT_OUT],
    traps: [{ what: "Clicks filter the dashboard", why: "A square has no name to filter by.", control: "chkMapClicksFilter" }],
  },
  {
    id: "map-no-internet",
    name: "Map: no internet",
    widget: "map",
    question: { table: "dash_demo.warehouses" },
    settings: { mapType: "pin", regionField: "name", latitudeField: "latitude", longitudeField: "longitude", field: "capacity_units", format: "number", tileUrl: "data:," },
    shows: "The points on the outlines of the countries, which the product has itself, and a line that says what is missing. (Made up here with an address that has no street map.)",
    widgetSays: ["Capacity units by name", "The street map could not be loaded."],
    visible: [KIND, VALUE, TITLE, FORMAT, DECIMALS, SHORT, COLORS],
    moreOptions: MORE,
    leftOut: [{ what: "A warning in the panel", why: "The line under the map says it, to its readers too." }],
    traps: [{ what: "Map of", why: "There is no country or state to color.", control: "selectMapRegion" }],
  },
  {
    id: "map-rows-not-summarized",
    name: "Map: rows that are not summarized yet",
    widget: "map",
    question: { table: "dash_demo.orders" },
    settings: { mapType: "region", regionField: "country_code", region: "world_countries" },
    shows: "What the map would show of these rows, and one click that asks for it.",
    widgetSays: ["orders is not summarized yet", "Summarize it for me"],
    visible: [TITLE],
    moreOptions: [],
    leftOut: [{ what: "Everything but the title", why: "Nothing is drawn yet that it would change." }],
    traps: [{ what: "Colors", why: "There is no color to see yet.", control: "btnMapPalette-*" }],
  },
];
