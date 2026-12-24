/**
 * The columns of a table, each one's cells written as its settings say (`format`, `currency`, `decimals`, `compact`,
 * `prefix`, `suffix`, `dateUnit`) and, for all they leave out, as what the column holds (cell-format.ts). The Canvas hands
 * its tables the same settings a published table has in its file, so both are written here and read the same.
 *
 * Tabulator never sees these settings: it is handed a formatter. A column whose definition names a formatter of its own
 * keeps it.
 */
import { addsUp, cellFormatOf, inCurrency, isWrittenAsNumber, writeCell, type CellFormat } from './cell-format.ts';

type Row = Record<string, unknown>;
type Column = Record<string, any>;

const SETTINGS = ['format', 'currency', 'decimals', 'compact', 'prefix', 'suffix', 'dateUnit'] as const;

/**
 * One column, its cells written. The rows are asked for when a cell is drawn, as a table outlives the rows it was made with.
 * `currency`: the table's, for its money that names none.
 */
function writtenColumn(column: Column, rows: () => Row[], currency?: string): Column {
  const out: Column = { ...column };
  if (Array.isArray(out.columns)) return { ...out, columns: writtenColumns(out.columns, rows, currency) };
  const said: CellFormat = {};
  for (const key of SETTINGS) {
    if (out[key] !== undefined) (said as Column)[key] = out[key];
    delete out[key];
  }
  const { field, title } = out;
  if (typeof field !== 'string' || !field || out.formatter !== undefined) return out;

  const formatOf = (values: unknown[]) => inCurrency(cellFormatOf(field, values, said, title), currency);
  let read: Row[] | undefined;
  let how: CellFormat = {};
  const formatIn = (all: Row[]): CellFormat => {
    if (all !== read) { how = formatOf(all.map((row) => row?.[field])); read = all; }
    return how;
  };
  out.formatter = (cell: { getValue: () => unknown }) => {
    const value = cell.getValue();
    const all = rows();
    return writeCell(value, all.length ? formatIn(all) : formatOf([value]), field);
  };

  const all = rows();
  const first = all.find((row) => row?.[field] !== null && row?.[field] !== undefined)?.[field];
  if (all.length ? isWrittenAsNumber(formatIn(all), first) : isWrittenAsNumber(said)) {
    out.hozAlign ??= 'right';
    out.headerHozAlign ??= 'right';
  }
  // No total under shares, years and order numbers.
  if (all.length && !addsUp(formatIn(all))) out.bottomCalc ??= false;
  return out;
}

export function writtenColumns(columns: Column[], rows: () => Row[], currency?: string): Column[] {
  return columns.map((column) => writtenColumn(column, rows, currency));
}

/**
 * The definitions of a table whose columns are made from its data, one for each of them. They come listed or keyed by
 * field, as Tabulator takes them, and go back the same way; a function makes its own columns and is left alone.
 */
export function writtenDefinitions(definitions: unknown, rows: () => Row[], currency?: string): unknown {
  const first = rows()[0];
  if (typeof definitions === 'function' || (!first && !definitions)) return definitions;
  const isKeyed = definitions !== null && typeof definitions === 'object' && !Array.isArray(definitions);
  const said: Column[] = Array.isArray(definitions) ? definitions
    : isKeyed ? Object.entries(definitions as Record<string, Column>).map(([field, d]) => ({ field, ...d })) : [];
  const unsaid = Object.keys(first ?? {}).filter((field) => !said.some((d) => d?.field === field)).map((field) => ({ field }));
  const written = writtenColumns([...said, ...unsaid], rows, currency);
  return isKeyed ? Object.fromEntries(written.map(({ field, ...d }) => [field, d])) : written;
}
