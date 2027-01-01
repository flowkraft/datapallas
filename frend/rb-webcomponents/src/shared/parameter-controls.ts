// Which control a declared parameter is filled in with, and what it starts empty as.
//
// The parameter comes from the dashboard's Report-Parameters DSL (`parameter('id') { type 'date';
// control 'select' }`) and travels, unchanged, to the backend, which binds the value as its type
// (ParameterTypes, in bkend/common). Both know the same words: the types `string`, `integer`,
// `decimal`, `boolean`, `date`, `datetime` and the controls `text`, `date`, `datetime`, `select`,
// `multiselect`, `radio`, `checkbox`, `dateRange`.
//
// Plain functions in a module of their own, so `npm test` can ask them directly — a .svelte file's
// internals are reachable only through a browser.
//
//   npm test        (inside frend/rb-webcomponents)

/** A parameter as the DSL declares it, as far as the control is concerned. */
export interface ParameterControlMeta {
  /** The parameter's own id — used only to name it in the warning below. */
  id?: string;
  type?: string;
  control?: string;
}

/** The controls a parameter may name. Anything else is a text box. */
export const KNOWN_CONTROLS: readonly string[] = [
  'text', 'date', 'datetime', 'select', 'multiselect', 'radio', 'checkbox',
  // Two date parameters, `<id>From` and `<id>To`, drawn as one range (`date-range.ts`).
  'dateRange',
];

/** The control a parameter naming none is drawn with, by its type: a number box for the two numbers. */
const CONTROL_OF_TYPE: Readonly<Record<string, string>> = {
  string: 'text',
  integer: 'integer',
  decimal: 'decimal',
  boolean: 'checkbox',
  date: 'date',
  datetime: 'datetime',
};

/** One warning per parameter per unknown control — the template asks on every render. */
const warned = new Set<string>();

/**
 * The control this parameter is filled in with: its `control`, then the one its type gets, then a
 * text box. The answer is a control word, or `integer`/`decimal` for a number box.
 *
 * A control the filter bar cannot draw still falls back to a text box — the reader can always type
 * the value — but it says so once in the console, naming the parameter and the control.
 */
export function controlTypeOf(p: ParameterControlMeta): string {
  const named = p.control || '';
  if (named && !KNOWN_CONTROLS.includes(named)) {
    const key = `${p.id ?? ''}\u0000${named}`;
    if (!warned.has(key)) {
      warned.add(key);
      console.warn(
        `rb-parameters: parameter "${p.id ?? '(unnamed)'}" asks for the control "${named}", `
        + `which is not one of ${KNOWN_CONTROLS.join(', ')} — showing a text box instead.`,
      );
    }
    return 'text';
  }
  return named || CONTROL_OF_TYPE[p.type ?? ''] || 'text';
}

/** Forgets which unknown controls were warned about. For the tests. */
export function resetControlWarnings(): void {
  warned.clear();
}

/**
 * Whether a boolean parameter's tick box is ticked. A published dashboard's defaults reach the page as text
 * (the server keeps every default as a string), and so does a value read from a link: the text "false" is a
 * value, so testing the value itself ticked every boolean whose default was false. Only true, or the word
 * true in any case, ticks the box.
 */
export function isTicked(value: unknown): boolean {
  return value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true');
}

/** What a parameter holds before anyone fills it in: false for a tick box, nothing for a number and for a yes/no in a list ("All"). */
export function emptyValueOf(p: ParameterControlMeta): boolean | null | '' {
  const { type } = p;
  if (type === 'boolean') return controlTypeOf(p) === 'checkbox' ? false : null;
  if (type === 'integer' || type === 'decimal') return null;
  return '';
}

/**
 * The value a drop-down is set to, and the value each of its options carries: always text.
 *
 * A browser picks the option whose value equals the select's own value, and equal there means the
 * same type. An integer parameter holds a number (DD05's Top N opens on 10) or nothing (DD13's and
 * DD14's "-- All --"), while options come from SQL or from the declaration as text - so the drop-down
 * matched none of them and opened blank. Both sides as text, with nothing as the empty option.
 */
export function selectValueOf(value: unknown): string {
  return value == null ? '' : String(value);
}

const MEANS_ALL = /^(-+\s*[Aa]ll\b.*|[Aa]ll)$/;

/** One's own choice for "every value": the empty one, "All", or a menu entry such as "-- All regions --" (not "ALL", a currency). */
export function meansAll(choice: { label?: unknown; value?: unknown }): boolean {
  return selectValueOf(choice.value) === '' || MEANS_ALL.test(String(choice.label ?? '').trim());
}
