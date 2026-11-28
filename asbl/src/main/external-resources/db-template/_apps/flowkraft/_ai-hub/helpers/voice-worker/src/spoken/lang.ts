export type Lang = 'en' | 'ro';

const RO_WORDS = new Set(['și', 'si', 'este', 'sunt', 'pentru', 'care', 'nu', 'da', 'cu', 'din', 'pe', 'la', 'ce', 'mai', 'foarte', 'bine', 'bună', 'buna', 'ziua', 'mulțumesc', 'multumesc', 'vreau', 'avem', 'trebuie', 'acum', 'despre', 'sau', 'dar', 'într', 'am', 'ai', 'are', 'fost', 'poate', 'unde', 'cum', 'când', 'cand', 'asta', 'aceasta']);
const EN_WORDS = new Set(['the', 'and', 'is', 'are', 'was', 'you', 'that', 'for', 'with', 'this', 'have', 'not', 'what', 'will', 'can', 'your', 'from', 'it', 'to', 'of', 'in', 'on', 'my', 'we', 'i']);

/** English or Romanian, by letters and common words (no model). Returns undefined when there is no clear signal. */
export function detectLang(text: string): Lang | undefined {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  let ro = 0, en = 0;
  for (const w of words) { if (RO_WORDS.has(w)) ro++; if (EN_WORDS.has(w)) en++; }
  // Romanian letters: two such words are Romanian. ONE alone is often a name inside an English sentence: it counts only with a common Romanian word beside it.
  const accented = words.filter((w) => /[ăâîșțşţ]/.test(w)).length;
  if (accented >= 2 || (accented === 1 && ro >= 1 && ro >= en)) return 'ro';
  if (ro >= 2 && ro > en) return 'ro';
  if (en >= 2 && en > ro) return 'en';
  return undefined;
}

/** The language of the call's speech: the latest clear signal from the agent's reply, English at the start (decision 7). */
export class LangState {
  current: Lang;
  constructor(start: Lang = 'en') { this.current = start; }
  observe(text: string): Lang { const d = detectLang(text); if (d) this.current = d; return d ?? this.current; }
  /** The language of a sentence to speak: the one the user chose (the app sends it with every line). Never guessed from the words: a Romanian name in an English sentence must not switch the voice. */
  resolve(_text: string): Lang { return this.current; }
}
