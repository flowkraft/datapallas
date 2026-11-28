/*
 * Word timing for the karaoke of a sentence being read aloud: the audio's real length is known (the WAV), the words share it by weight:
 * syllables (the vowel groups of a word; a digit counts as about one), a little for the letters, and a pause after a comma, a colon or the
 * end of the sentence.
 */
export type TimedWord = { text: string; from: number; to: number };

const SYL = /[aeiouyăâîéèáíóúü]+/g;
const syllables = (w: string): number => {
  const digits = w.replace(/\D/g, "").length;
  if (digits) return Math.ceil(digits * 1.2);
  const letters = w.toLowerCase().replace(/[^a-zăâîșşțţéèáíóúü]/g, "");
  let n = (letters.match(SYL) ?? []).length;
  if (n > 1 && /[^aeiouy]e$/.test(letters)) n--; // a silent final e: "make", "voice"
  return Math.max(1, n);
};
const pauseAfter = (w: string, last: boolean): number => {
  if (/[.!?…]["')\]]*$/.test(w)) return last ? 1.1 : 2;
  if (/[;:—–]$/.test(w)) return 1.4;
  if (/,["')\]]*$/.test(w)) return 1.1;
  return 0;
};

function weigh(sentence: string) {
  const words = sentence.split(/\s+/).filter(Boolean);
  const items = words.map((w, i) => ({ w, weight: syllables(w) + w.replace(/[^\p{L}\d]/gu, "").length * 0.08 + pauseAfter(w, i === words.length - 1) }));
  return { items, total: items.reduce((a, b) => a + b.weight, 0) || 1 };
}

/** How long a sentence takes to say when nothing better is known: about 190 ms per syllable. */
export const guessMs = (sentence: string): number => weigh(sentence).total * 190;

/** Every word with the moment (ms from the start of the sentence) it begins and the moment the next one does. */
export function planWords(sentence: string, totalMs: number): TimedWord[] {
  const { items, total } = weigh(sentence);
  let t = 0;
  return items.map(({ w, weight }) => { const from = t; t += (weight / total) * totalMs; return { text: w, from, to: t }; });
}
