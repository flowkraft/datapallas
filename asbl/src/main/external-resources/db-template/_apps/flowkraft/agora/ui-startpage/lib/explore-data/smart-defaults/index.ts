// What the Canvas can tell from the data alone, gathered in one place to import from. "Is this column a country?" and the
// like have one answer, in `./classification`; what a widget can be shown as, in `./what-fits`.

export {
  // Kinds + constants
  type ColumnKind,
  type CardinalityMap,
  CATEGORY_LOW_MAX,
  NUMERIC_TYPES,
  TEMPORAL_TYPES,
  BOOLEAN_TYPES,
  TEXT_FREE_TYPES,
  normalizeType,
  // ID / PK / FK
  isIdColumn,
  isPK,
  isFK,
  // Semantic-type predicates (Phase A — expanded set)
  isState,
  isCountry,
  isLatitude,
  isLongitude,
  isCoordinate,
  hasLatLonColumns,
  isAddress,
  isLocation,
  isTemporalByName,
  isTemporalLike,
  isDatePart,
  flowEnds,
  isEmail,
  isURL,
  isImageURL,
  isAvatarURL,
  isName,
  nameOfRow,
  isTitle,
  isDescription,
  isComment,
  isCurrency,
  isPercentage,
  isQuantity,
  isScore,
  isDuration,
  isNumeric,
  isTemporal,
  isBooleanCol,
  isText,
  // Classification
  classifyColumn,
  classifyTable,
  splitDimsAndMeasures,
} from "./classification";

export {
  guessTimeBucket,
  nicerBinWidth,
  isTemporalExtraction,
} from "./buckets";

export {
  probeCardinality,
  probeDateRange,
  probeNumericRange,
  hintOf,
} from "./probes";

export {
  firstQuestion,
  autoSlicerField,
} from "./auto-pick";

export {
  addsUpIn,
  bestChart,
  bestType,
  CHART_KINDS,
  chartTypeOf,
  colorColumns,
  type ChartKind,
  DATA_TYPES,
  datesOf,
  drawsRows,
  endsOf,
  flowNumbers,
  groupable,
  groupsDrawn,
  isPinned,
  isPlace,
  MAX_COLORS,
  type Misfit,
  misfitOf,
  namesOfBoxes,
  needsQuestion,
  numbersFor,
  placeNumbers,
  whatChartLacks,
  whatNumberLacks,
  whatItLacks,
} from "./what-fits";
