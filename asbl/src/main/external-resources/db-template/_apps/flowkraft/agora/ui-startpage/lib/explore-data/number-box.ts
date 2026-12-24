// What a person typed into a number box of the panel: a number, nothing, not finished yet, or not allowed and why.
// The box (`NumberSetting`) keeps the text as typed and hands on only what is allowed, so no widget ever sees half a number.

/** A limit, and the setting it is, if it is one: `{ value: 100, name: "the maximum" }`. No value: no limit yet. */
export interface Limit { value: number | undefined; name?: string }

export interface NumberRules {
  whole?: boolean;
  atLeast?: number;
  atMost?: number;
  /** More than this, not equal. */
  above?: Limit;
  /** Less than this, not equal. */
  below?: Limit;
}

export type Typed =
  | { is: "empty" }
  | { is: "number"; value: number }
  /** On its way to a number: "-", ".". Nothing to say yet. */
  | { is: "unfinished" }
  | { is: "wrong"; why: string };

const said = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 10 });
const GROUPED = /^-?\d{1,3}(,\d{3})+(\.\d*)?$/; // 1,234,567.8, as pasted from a sheet
const PLAIN = /^-?(\d+\.?\d*|\.\d+)$/;

const limit = ({ name, value }: Limit) => (name ? `${name}, ${said(value!)}` : said(value!));

export function readNumber(text: string, rules: NumberRules = {}): Typed {
  const t = text.trim();
  if (t === "") return { is: "empty" };
  if (/^-?\.?$/.test(t)) return { is: "unfinished" };
  if (/^-?\d+,\d*$/.test(t) && !GROUPED.test(t)) return { is: "wrong", why: "Write decimals with a point, as in 1.5." };
  if (!GROUPED.test(t) && !PLAIN.test(t)) return { is: "wrong", why: "This is not a number." };
  const value = Number(t.replace(/,/g, ""));
  const { whole, atLeast, atMost, above, below } = rules;
  const wrong = (why: string): Typed => ({ is: "wrong", why });
  if (whole && !Number.isInteger(value)) return wrong("A whole number, please.");
  if (atLeast !== undefined && value < atLeast) return wrong(`${said(atLeast)} is the least.`);
  if (atMost !== undefined && value > atMost) return wrong(`${said(atMost)} is the most.`);
  if (above?.value !== undefined && value <= above.value) return wrong(`Must be more than ${limit(above)}.`);
  if (below?.value !== undefined && value >= below.value) return wrong(`Must be less than ${limit(below)}.`);
  return { is: "number", value };
}
