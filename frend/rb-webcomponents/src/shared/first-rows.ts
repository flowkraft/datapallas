/**
 * What is said of an answer that stops after its first rows, and of rows that nothing can make one number of. A sum of some of the rows
 * looks like the sum of all: it is never drawn. The Canvas says the same before (`what-fits.ts`); this is for the page, where the rows are
 * others tomorrow.
 *
 * Pure, so `npm test` asks it directly - see chart-rows.test.ts, map-data.test.ts and flows.test.ts.
 */
import { nameForReader } from './column-titles.ts';
import { writeNumber } from './number-format.ts';

/** Did the question read as many rows as it may? Then nobody knows how many more there are. `limit`: 0 for all of them. */
export const isCut = (rows: number, limit: number): boolean => limit > 0 && rows >= limit;

export const firstRows = (rows: number): string => `The first ${writeNumber(rows)} rows`;

/** Why nothing is drawn: rows that belong together would be added up, and some of them are not here. */
export const onlyAPart = (rows: number, what: string): string => `Only the first ${writeNumber(rows)} rows are read, so each ${what} would show only a part.`;

/** Rows that stand for the same thing: "Several rows have the same Region and Month". */
export const severalRows = (columns: string[]): string => `Several rows have the same ${columns.map((column) => nameForReader(column)).join(' and ')}`;
