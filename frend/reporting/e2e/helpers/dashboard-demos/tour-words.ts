// ═══════════════════════════════════════════════════════════════════════════════
// tour-words.ts
// What a person does in the Canvas, in the words that stand on the screen: the button's text, the setting's label, the option that is chosen.
// Whoever follows them has to find every one of them. An action that has none stops the run (`wordsOf`): the control needs a name, or it is one
// a person would not notice, and then it is told here why.
// ═══════════════════════════════════════════════════════════════════════════════

/** One action, with what the screen says of the control it is done on. */
export interface Action {
  /** Playwright's name of it: click, fill, selectOption, keyboardType… */
  do: string;
  id: string;
  /** The first text on it. */
  words: string;
  /** The label beside it. */
  label: string;
  /** Its name where no text says it: an icon's. */
  name: string;
  /** The part of the panel it is in: Filter, Summarize, Sort… */
  group: string;
  /** The heading it stands under in a list: the table of a column. Of a table: its schema, when another one has a table of this name. */
  heading?: string;
  /** In the tree of a cube: the field it stands beside, or the folder it is. */
  field?: string;
  /** It is in the list of columns: the box to search them, or one of them. */
  isInColumns?: boolean;
  /** Which one it is of the controls of its panel or window that are called the same: 2 for the second. Without others, 0. Of a choice in a part of the panel: which one that part is. */
  nth?: number;
  /** There is no room for all of its text. */
  isCut?: boolean;
  /** "Which one?" is asked until it is answered, and then the control is not there any more. */
  isGoneOnceDone?: boolean;
  /** What is typed, the key that is pressed, or the option that is chosen, as it is shown. */
  value?: string;
  /** Set by `wordsOf`: what is pasted. */
  pasted?: string;
}

/** Runs in the page: whether a list has all these options, each given by its value or its label. */
export const isOnOffer = (el: Element, chosen: string[]) =>
  chosen.every((value) => Array.from((el as HTMLSelectElement).options).some((o) => o.value === value || o.label === value));

/** Runs in the page. */
export const factsInPage = (el: Element, chosen: string[]) => {
  const clean = (text: string | null | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim();
  const isField = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || (el as HTMLElement).isContentEditable;
  const options = Array.from((el as HTMLSelectElement).options ?? []);
  // A button that also explains itself ("Text Block", and below it "Notes, headings, captions") is told by its first words.
  const row = el.closest('.rb-tree-row');
  const firstText = (of: Element): string => {
    const texts = document.createTreeWalker(of, NodeFilter.SHOW_TEXT);
    let first = '';
    while (!first && texts.nextNode()) first = clean(texts.currentNode.nodeValue);
    return first;
  };
  const nameOf = (of: Element): string => clean(of.getAttribute('aria-label')) || clean(of.getAttribute('title'));
  // Around a list, a label has the text of all its options too.
  const labelOf = (of: Element): string => {
    const label = (of as HTMLInputElement).labels?.[0];
    return of.tagName === 'SELECT' && label?.contains(of) ? firstText(label) : clean(label?.innerText);
  };
  const group = el.closest('[role="group"][aria-label]');
  // In a panel or a window: a part of it, a field by its label, a button by its text.
  const nthOf = (one: Element, like: string, called: (of: Element) => string): number => {
    if (!called(one) || el.closest('[cmdk-list]')) return 0;
    const same = Array.from(el.closest('#configPanel, [role="dialog"]')?.querySelectorAll(like) ?? []).filter((of) => of.getClientRects().length > 0 && called(of) === called(one));
    return same.length > 1 ? same.indexOf(one) + 1 : 0;
  };
  const isOneOfMany = /^btnTable-/.test(el.id) && Array.from(document.querySelectorAll('[id^="btnTable-"]')).filter((one) => firstText(one) === firstText(el)).length > 1;
  return {
    id: el.id,
    words: isField ? '' : firstText(el),
    label: labelOf(el),
    name: nameOf(el),
    nth: isField ? nthOf(el, 'input, select, textarea', (of) => labelOf(of) || nameOf(of)) : group && firstText(el) ? nthOf(group, '[role="group"][aria-label]', nameOf) : nthOf(el, 'button', (of) => firstText(of) || nameOf(of)),
    isInColumns: el.closest('#pickColumn') !== null,
    group: group ? nameOf(group) : '',
    heading: clean(isOneOfMany ? el.querySelector('span + span')?.textContent : el.closest('[cmdk-group]')?.querySelector('[cmdk-group-heading]')?.textContent),
    field: clean((row?.querySelector('label') ?? (row?.lastElementChild as HTMLElement | null))?.innerText),
    isCut: [el, ...Array.from(el.querySelectorAll('*'))].some((one) => one.children.length === 0 && clean(one.textContent) === firstText(el) && one.scrollWidth > one.clientWidth && one.clientWidth > 0),
    isGoneOnceDone: options.some((o) => o.selected && o.label === 'Which one?'),
    chosen: chosen.map((value) => options.find((o) => o.value === value || o.label === value)?.label ?? '').join(', '),
  };
};

/** Done, and nothing a person needs to be told: it only opens the list in which the next thing is picked, or says "that is all". */
const UNSAID: Array<(a: Action) => boolean> = [
  ({ do: does, id }) => does === 'click' && /^select(FilterCol|AggField|AggWhereCol|SortCol)-/.test(id),
  // Into the editor, everything there marked, and what is pasted takes its place.
  ({ do: does, id }) => does === 'click' && /EditorInput$/.test(id),
  ({ do: does, value }) => /press$/i.test(does) && /^(Enter|Tab|Escape|End|Control\+a)$/.test(value ?? ''),
  // Nothing comes after the column that was picked into a formula.
  ({ do: does, value }) => does === 'type' && value === '',
];
export const saysNothing = (action: Action): boolean => UNSAID.some((is) => is(action));
/** Of these a tour shows where they are, with the words of what is picked in the list. */
export const opensAList = (action: Action): boolean => UNSAID[0](action);

/** Who sees where to click needs no words: all of them stand on it, and nothing else there is called so. An icon does not say it, but for the
 *  plus of a part of the panel and the three dots of a widget. A box that opens a list has nothing to say yet: the list has. */
export const saysItself = (action: Action, said: string): boolean =>
  opensAList(action) || (said !== '' && !action.isCut && !/ \((under|in|the) | beside /.test(said) &&
    (/^btn(Add(Filter|Aggregation|Sort|Limit)$|WidgetActions-)/.test(action.id) || (action.words !== '' && !action.id.startsWith('widgetHeader-'))));

/** These say it in fewer words than their names. */
const BY_ID: Array<[RegExp, (a: Action) => string]> = [
  [/^btnAdd(Filter|Aggregation|Sort|Limit)$/, ({ group }) => `**${group} +**`],
  [/^btnGroupBy-/, ({ words }) => `Group by: **${words}**`],
  // `order.status`, `dash_demo.orders.channel`: more than one table can have a column of this name, so its table is told, as the list has it.
  [/^itemColumn-.+\./, ({ id, words, heading }) => `**${words}** (under *${heading || titled(id.slice('itemColumn-'.length).split('.')[0])}*)`],
  [/^selectHavingOp-/, ({ value }) => `Keep only: **${value}**`],
  [/^btnWidgetActions-/, () => '**⋯** in its title bar'],
  [/^btnTable-/, ({ words, heading }) => `Tables: **${words}**${heading ? ` (in *${heading}*)` : ''}`],
  [/^btnCube-/, ({ words }) => `Cubes: **${words}**`],
  [/^chk-(dim|meas|seg)-|_cb_|^chkFilterLeavesOut$/, ({ do: does, label }) => `${does === 'uncheck' ? 'untick' : 'tick'} **${label}**`],
  [/^grp-join-/, ({ field }) => `open **${field}**`],
  [/^btn(Filter|Order)-/, ({ words, field }) => `**${words}** beside **${field}**`],
  [/^btnLeftTabData$/, ({ words }) => `back to **${words}**`],
  [/^btnCanvasName$/, ({ words }) => `**${words}** (top left)`],
  [/^selectConnection$/, ({ value }) => `pick the connection **${value}**`],
  [/-with$/, () => 'the link icon'],
  [/^btnDashboardSettings$/, ({ name }) => `**${name}** (the gear)`],
  [/^txtDashboardName$/, ({ value }) => `name it \`${value}\``],
  [/^btnConfigureFilters$/, ({ name }) => `**${name}** (top right)`],
];

/** `web_session` as the Canvas writes the name of a linked table: Web session. */
const titled = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1).replace(/_/g, ' ');

/** Longer than this is pasted, not typed. */
const TYPED_AT_MOST = 80;

export function wordsOf(action: Action): string {
  if (saysNothing(action)) return '';
  const { do: does, id, words, label, name, group, value, nth } = action;
  const which = nth ? ` (the ${nth}${['st', 'nd', 'rd'][nth - 1] ?? 'th'})` : '';
  const need = (text: string): string => {
    if (!text) throw new Error(`no words for '${does}' on '${id || value}': ${JSON.stringify(action)}`);
    return text;
  };
  const own = BY_ID.find(([is]) => is.test(id))?.[1];
  // With an empty name in it, it is not told.
  if (own) return need(own(action).includes('****') ? '' : own(action));
  switch (does) {
    case 'click':
      // One of a few choices side by side, or of a grid, is told with what is chosen.
      return group && words ? `${group}${which}: **${words}**` : `**${need(words || name)}**${which}`;
    case 'check': return `**${need(label || name)}**${which} on`;
    case 'uncheck': return `**${need(label || name)}**${which} off`;
    case 'selectOption': return `${label ? `${label}${which}: ` : ''}**${need(value ?? '')}**`;
    case 'fill':
      if (/\n/.test(value ?? '') || (value ?? '').length > TYPED_AT_MOST) return paste(action, `${need(label || name)}${which}: paste this`);
      if (action.isInColumns) return `search \`${value}\``;
      return `${need(label || name)}${which}: \`${need(value ?? '')}\``;
    case 'keyboardType': return `search \`${need(value ?? '')}\``;
    case 'keyboardInsertText': return paste(action, /^\s*(SELECT|WITH)\b/i.test(action.value ?? '') ? 'paste the SQL' : 'paste the script');
    default: return need('');
  }
}

function paste(action: Action, said: string): string {
  action.pasted = action.value;
  return said;
}

// ── What belongs together ─────────────────────────────────────────────────────

/** They only lead to where something is done: the stop is what is done there. */
const OPENS = /^(btnDataTab|btnDisplayTab|btnMoreOptions|btnConfigureFilters|btnMoreFilterOptions)$/;
export const opensOnly = (actions: Action[]): boolean => actions.every((action) => OPENS.test(action.id) || saysNothing(action));

/** Each of these is one thing to do, with what comes after it. */
const BEGINS = /^(btnCanvasName|btnAdd(Filter|Aggregation|Sort|Limit|Parameter|FromQuery)|btnGroupBy-.*|btnMoreGroupBy|btnFilter-.*|btnOrder-.*|btnDataTab|btnDisplayTab|btnVisualizeAs-.*|btnOneColumn|btnAggMore-.*|btnDoneFilters|btnPublishDashboard|btnPublishClose|btnEditColumn-.*|txtWidgetTextContent)$/;
/** Done one after the other, all in one stop: the columns of a table that are renamed, the fields of a cube that are ticked. */
const TOGETHER = [/^(btnEditColumn-.*|inputColumn.*|btnCloseColumnSettings)$/, /^(chk-(dim|meas|seg)|gran|grp-join)-/];

export function begins(action: Action, before: Action[]): boolean {
  if (before.length === 0 || opensOnly(before)) return false;
  if (action.id !== '' && TOGETHER.some((one) => one.test(action.id) !== one.test(before[before.length - 1].id))) return true;
  return BEGINS.test(action.id);
}

// ── Its place ─────────────────────────────────────────────────────────────────

/** Where a widget goes, as the grid counts: twelve columns, rows from the top. */
export function placeInWords({ x, y, w, h }: { x: number; y: number; w: number; h: number }, dragged: Set<string>): string[] {
  const many = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`;
  const size = `**${w === 12 ? 'the whole width' : `${w} of the 12 columns`}, ${many(h, 'row')} high**`;
  const place = `**${x === 0 ? 'the left edge' : `column ${x + 1}`}, row ${y + 1}**`;
  // In the order it was done: a widget that grows has to be moved first when there is no room to its right.
  return [...dragged].map((by) => (by === 'corner' ? `Pull its lower right corner: ${size}` : `Drag its title bar to ${place}`));
}
