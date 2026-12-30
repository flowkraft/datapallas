// The notes of the tours (`tour-shots.ts`), in yellow on the pictures: what is done now and why, in as few words as that takes. Read one after the
// other they are one story, told to somebody who builds the dashboard along. Which clicks it takes is never written here: that is told by the run
// itself. A note names the click it is about and stands beside that one; one of a dashboard's own that finds no such click ends the run.

export interface Note {
  /** The chapter; without it, the first stop of the tour where it fits. */
  in?: string;
  does: string;
  /** It is about what comes of the click, and is said there. */
  came?: true;
  say: string;
}

/** The widget on which the panel on the right is explained, once it is made, and a type that does not fit it. */
export interface Panels { lookAt: string; tooMuchFor: string }

export interface TourNotes {
  /** Not there: the tour takes the panels of the Canvas for known. */
  panels?: Panels;
  says: Note[];
  /** What a reader picks on the published dashboard, and the widget to look at then: said when it is picked, and when the answer is there. */
  reader: {
    picks: Record<string, unknown>; at?: string; says: [string, string];
    /** What is worth a closer look there, part by part; a part is a selector within its widget. After them the page is seen from its top again. */
    near?: { looks: Array<{ at: string; part?: string; say: string }>; then: string };
  };
}

/** Said on every dashboard that has such a stop, unless its own notes say something there. */
export const ALWAYS: Note[] = [
  { does: '**New Canvas**', say: 'Start with a new canvas' },
  { does: 'pick the connection', say: 'First, pick your database' },
  { does: '**Untitled Canvas**', say: 'Give your dashboard a name' },
  { in: 'Settings of the dashboard', does: 'EUR Euro', say: 'All amounts are in euros: say it once' },
  { does: '**Configure dashboard filters**', say: 'Let your readers choose what they see' },
  { in: 'Filters for the readers', does: '**Done**', came: true, say: 'There they are, above your dashboard' },
  { does: '**Text Block**', say: 'Start with a heading, so everyone knows what this is' },
  { does: 'lower right corner', say: 'Give it the room it needs' },
  { does: 'Tables: ', say: 'Click a table, and it becomes a widget' },
  { does: 'Cubes: ', say: 'Click a cube: it knows what each number means' },
  { does: 'Language: **SQL**', say: 'Need more than clicks? Write your own SQL' },
  { does: 'Language: **Script**', say: 'Need more than SQL? Write a script' },
  { does: '**Filter +**', say: 'Keep only the rows that count' },
  { does: '**Summarize +**', say: 'Say what to add up or count' },
  { does: 'Group by: ', say: 'Split it: one row for each' },
  { does: '**Sort +**', say: 'Say what comes first' },
  { does: '**Limit +**', say: 'Keep only the first rows' },
  { does: 'Title: ', say: 'Give it a name people know' },
  { does: '**Duplicate**', say: 'The next one is almost the same: copy it' },
  { does: 'Visualize as: ', say: 'Want another look? One click' },
  { does: '**Heat map**', say: 'The stronger the color, the higher the number' },
  { in: 'Publish', does: '**Publish Dashboard**', say: 'Happy with it? Publish it' },
  { in: 'Publish', does: '**Publish**', came: true, say: 'It has its own page now. Share its address' },
];

/** A dashboard without notes of its own has a tour too, with the ones above. */
export const TOURS: Record<string, TourNotes | undefined> = {
  'cube-country-sales': {
    panels: { lookAt: 'Net Sales', tooMuchFor: 'chart' },
    says: [
      { in: 'Filters for the readers', does: '**country**', say: 'Let your readers choose the country' },
      { in: 'Filters for the readers', does: '**Done**', came: true, say: 'There it is, above your dashboard' },
      { in: 'Net Sales', does: 'Cubes:', say: 'Now the numbers. We have a good cube, built exactly for sales' },
      { in: 'Net Sales', does: 'tick **Net Sales**', say: 'Tick one, and it is there' },
      { in: 'Units', does: 'Cubes:', say: 'Units sold? Again our sales cube. It has them too' },
      { in: 'Units', does: 'tick **Cancelled**', say: 'Leave out what was cancelled or returned' },
      { in: 'Orders by Channel', does: '**Channel**', say: 'Add something to compare, and it becomes a chart' },
      { in: 'Net Sales by Category', does: 'beside **Net Sales**', say: 'The largest first' },
      { in: 'Net Sales by Category', does: '**Table**', say: 'Prefer a table? One click' },
      { in: 'Ask your own questions', does: 'Cubes:', say: 'One more thing: let your readers ask their own questions' },
      { in: 'Ask your own questions', does: '**Viewers pick the fields**', say: 'Now they pick what they want to see' },
    ],
    reader: {
      picks: { country: 'Germany' }, at: 'Orders by Channel', says: ['They pick Germany…', '…and everything follows'],
      near: {
        looks: [
          { at: 'Ask your own questions', say: 'Here they ask their own: tick, and the cube answers' },
          { at: 'Ask your own questions', part: '#cubeStoriesHalf', say: 'No idea what to ask? Data Stories, one click on Show Me' },
        ],
        then: 'And that is all of it',
      },
    },
  },
  '02-dd-sales-overview': {
    panels: { lookAt: 'Revenue', tooMuchFor: 'chart' },
    says: [
      { in: 'Filters for the readers', does: '`From`', say: 'Let your readers choose the first day…' },
      { in: 'Filters for the readers', does: '`To`', say: '…the last day…' },
      { in: 'Filters for the readers', does: '**country_code**', say: '…the country…' },
      { in: 'Filters for the readers', does: '**Several**', say: '…and the channels, more than one if they like' },
      { in: 'Revenue', does: '**orders**', say: 'Now your first number. Click a table' },
      { in: 'Revenue', does: '**cancelled**', say: 'Cancelled orders do not count' },
      { in: 'Revenue', does: 'the link icon', say: 'Follow the days your readers choose' },
      { in: 'Revenue', does: '**Sum**', say: 'Add up the amounts' },
      { in: 'Revenue', does: 'Title: `Revenue`', say: 'There it is. Give it a name' },
      { in: 'Orders', does: '**Count**', say: 'This time, count the orders' },
      { in: 'Average order value', does: '**Average**', say: 'Now the average' },
      { in: 'Customers who ordered', does: '**Count distinct**', say: 'And count each customer once' },
      { in: 'Revenue per month', does: '**by month**', say: 'Split it by month, and it becomes a line' },
      { in: 'Revenue by category', does: '**order_lines**', say: 'What was sold is in another table' },
      { in: 'Revenue by category', does: '**status**', say: 'The status is in a linked table. Just pick it' },
      { in: 'Revenue by category', does: '**Row**', say: 'Lay the bars down: room for long names' },
      { in: 'Revenue by country', does: '**country_code**', say: 'Split it by country, and it becomes a map' },
      { in: 'Top products', does: '`20`', say: 'Keep the best 20' },
      { in: 'Top products', does: '**Table**', say: 'Much to read? Make it a table' },
      { in: 'Top products', does: '`Product`', say: 'Give the columns names people know' },
    ],
    reader: { picks: { country: 'DE' }, at: 'Revenue per month', says: ['They pick Germany…', '…and everything follows'] },
  },
  '12-dd-web-funnel': {
    panels: { lookAt: 'Conversion rate', tooMuchFor: 'chart' },
    says: [
      { in: 'Filters for the readers', does: '`Period`', say: 'Let your readers choose the period…' },
      { in: 'Filters for the readers', does: 'Readers pick: **Several**', say: '…and the devices, more than one if they like' },
      { in: 'Estimated sessions (sampled 1 in 8)', does: 'paste the SQL', say: '${dateFrom}, ${dateTo} and ${device} are the filters you just made' },
      { in: 'Conversion rate', does: '**Percentage of rows**', say: 'How many visits ended in a purchase?' },
      { in: 'Conversion rate', does: '**Gauge**', say: 'A rate with a target: show it on a gauge' },
      { in: 'Conversion rate', does: 'Colored ranges', say: 'Change its color at 3 and at 5' },
      { in: 'Sessions per week (sampled 1 in 8)', does: '**by week**', say: 'Now the visits, week by week' },
      { in: 'Sessions per week (sampled 1 in 8)', does: '**Trend**', say: 'Was the last week better? A trend says it' },
      { in: 'Session to product to cart to checkout to purchase', does: 'paste the SQL', say: 'Count the five steps of a visit' },
      { in: 'Session to product to cart to checkout to purchase', does: '**Funnel**', say: 'Where do visitors leave? A funnel shows it' },
      { in: 'Sessions per week by device (sampled 1 in 8)', does: '**device**', say: 'Split it by device' },
      { in: 'Sessions per week by device (sampled 1 in 8)', does: '**Chart**', say: 'And draw a line for each' },
      { in: 'Checkout to purchase % per month - filter to mobile for the June story', does: '**reached_checkout**', say: 'Only visits that reached the checkout' },
      { in: 'Checkout to purchase % per month - filter to mobile for the June story', does: '**Percentage of rows**', say: 'How many of them bought?' },
      { in: 'Sessions by weekday and hour', does: '**by day of the week**', say: 'When do they come? Split it by weekday' },
      { in: 'Sessions by weekday and hour', does: '**Pivot**', say: 'Days and hours together: a pivot table' },
      { in: 'Sessions by weekday and hour', does: '**Heat map**', say: 'The stronger the color, the more visits' },
      { in: 'Conversion rate by traffic source', does: '**Duplicate**', say: 'Now copy the gauge' },
      { in: 'Conversion rate by traffic source', does: '**traffic_source**', say: 'Which source brings buyers?' },
    ],
    reader: {
      picks: { device: ['mobile'] },
      at: 'Checkout to purchase % per month - filter to mobile for the June story',
      says: ['They pick mobile…', '…and see where the drop comes from'],
    },
  },
};
