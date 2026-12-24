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
  looksLikeBoolean,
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
  TOP_N_DEFAULT,
  CHART_PALETTE,
  colorForDataset,
  clipTopN,
  sortBarsDesc,
} from "./rendering";

export {
  firstQuestion,
  autoSlicerField,
  autoPivotLayout,
  MAX_PIVOT_CELLS,
  type PivotLayout,
} from "./auto-pick";

export {
  type AxisAssignment,
  type AxisAssignmentHints,
  MAX_SERIES,
  pickDefaultAxes,
  splitDimsAndMeasures,
} from "./axis-assignment";

export {
  bestChart,
  bestType,
  CHART_KINDS,
  chartTypeOf,
  type ChartKind,
  DATA_TYPES,
  datesOf,
  endsOf,
  type Misfit,
  misfitOf,
  needsQuestion,
  SANKEY_MAX_TARGET_CARDINALITY,
  whatChartLacks,
  whatItLacks,
} from "./what-fits";
