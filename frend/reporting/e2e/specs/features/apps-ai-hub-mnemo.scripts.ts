import { ScriptBook } from '../../helpers/scripted-ai-provider';

/**
 * Mnemosyne's scripted answers for apps-ai-hub-mnemo.spec.ts: the lesson of the Mnemosyne GIF. Leo's query runs for real
 * in the SQL panel on the DataZeus learning database (Northwind Co, Small, DuckDB): the rows and the error the spec checks
 * are the database's.
 */

export const LEARNING_DB = 'rbt-datazeus-northwind-co-small-duckdb';
export const LEARNING_DB_TINY = 'rbt-datazeus-northwind-tiny-duckdb';

const WEEKLY_LINES = [
  `SELECT date_trunc('week', "OrderDate") AS "Week",`,
  `       count(*) AS "Orders",`,
  `       SUM(CASE WHEN "Status" = 'Shipped'`,
  `                 AND "ShippedDate" IS NULL`,
  `            THEN 1 ELSE 0 END) AS "No ship date"`,
  `FROM northwind_co_s."Orders"`,
  `WHERE "OrderDate" >= DATE '2024-01-01'`,
  `  AND "OrderDate" <  DATE '2025-01-01'`,
  `GROUP BY date_trunc('week', "OrderDate")`,
  `ORDER BY "Week"`,
];
const monthly = (lines: string[], groupToo: boolean) =>
  lines.map((l, i) => (i === 0 ? l.replace('week', 'month').replace('Week', 'Month') : i === 9 ? l.replace('Week', 'Month') : i === 8 && groupToo ? l.replace('week', 'month') : l));

/** The lesson's query (Learn SQL, Series 2), Leo's first try per month (line 9 still groups by week), and his fix. */
export const LESSON = {
  weekly: WEEKLY_LINES.join('\n'),
  monthlyForgot: monthly(WEEKLY_LINES, false).join('\n'),
  monthly: monthly(WEEKLY_LINES, true).join('\n'),
  weeks: 53,
  months: 12,
  groupByError: 'must appear in the GROUP BY clause',
};

export const LEO = {
  whichLesson: 'Mnemosyne, I need your help to understand this query. Do you know which lesson it is from?',
  weeklyWorks: 'It works: 53 rows, one per week!',
  whatDidIMiss: 'I changed it to months, but it fails. What did I miss?',
  monthlyWorks: 'It works now: 12 rows, one per month!',
};

export const MNEMO_SCRIPTS: ScriptBook = {
  scripts: [
    {
      name: 'which-lesson',
      when: 'which lesson it is from',
      turns: [{
        text: [
          "Yes! It's the query from **Learn SQL · Series 2, \"Dates & Times — Getting Ranges and Boundaries Right\"**. Here's what each part does:",
          "- **One row per week:** `date_trunc('week', …)` turns each date into the Monday of its week.",
          "- **All of 2024:** from `'2024-01-01'` up to, but not including, `'2025-01-01'`.",
          '- **Missing ship dates:** `SUM(CASE …)` counts the shipped orders that have no ship date.',
          "Run it: you'll get **53 rows**, one per week.",
        ].join('\n'),
      }],
    },
    {
      name: 'weekly-works',
      when: '53 rows, one per week',
      turns: [{ text: 'Great! Now let\'s see if you really understood it.\n\nChange the query to show the same numbers **per month**, with the column named `"Month"`.' }],
    },
    {
      name: 'what-did-i-miss',
      when: 'What did I miss',
      turns: [{
        text: 'Close! Your SELECT now shows **months**, but line 9 still groups by **weeks**.\n\n' +
          "That's what the error is about: what you SELECT and what you GROUP BY must match. One row per month needs one group per month.\n\n" +
          "Change `'week'` to `'month'` on line 9 and run it again.",
      }],
    },
    {
      name: 'monthly-works',
      when: '12 rows, one per month',
      turns: [{ text: "Well done, Leo! 🎉 You found the mistake and fixed it yourself.\n\nGrouping dates by week or by month is now one more SQL skill you've **mastered**." }],
    },
  ],
};
