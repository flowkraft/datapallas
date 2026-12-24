/**
 * The number settings of an element: what its attributes and properties say, over what its own configuration says.
 * An attribute is text, whatever it means: `decimals="0"` is a number and `compact` without a value is a yes.
 */
import type { NumberFormat } from './number-format.ts';

export interface SaidNumbers {
  format?: string;
  currency?: string;
  decimals?: number | string;
  compact?: boolean | string;
  prefix?: string;
  suffix?: string;
}

export function numberSettings(said: SaidNumbers, own: NumberFormat = {}): NumberFormat {
  const { decimals, compact } = said;
  return {
    format: said.format || own.format,
    currency: said.currency || own.currency,
    decimals: decimals === undefined || decimals === null || decimals === '' ? own.decimals : Number(decimals),
    compact: compact === undefined || compact === null ? own.compact : compact !== false && compact !== 'false',
    prefix: said.prefix || own.prefix,
    suffix: said.suffix || own.suffix,
  };
}

/** Only what is said of them. */
export const numbersSaid = (asked: NumberFormat): NumberFormat =>
  Object.fromEntries(Object.entries(asked).filter(([, value]) => value !== undefined && value !== ''));

/** What each series of a chart is written in, by its dataset: its tooltips and its labels ask for it when they write. */
const SERIES = new WeakMap<object, NumberFormat>();

export function setNumberFormat(dataset: unknown, how: NumberFormat): void {
  if (dataset && typeof dataset === 'object') SERIES.set(dataset, how);
}

export const numberFormatOf = (dataset: unknown): NumberFormat | undefined =>
  (dataset && typeof dataset === 'object' ? SERIES.get(dataset) : undefined);
