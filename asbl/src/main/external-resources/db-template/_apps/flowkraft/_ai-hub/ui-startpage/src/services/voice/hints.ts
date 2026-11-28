import { listAgentDefs } from "../../agents-lc/registry";
import { getConfig, setConfig } from "../../../lib/db";
import { DEFAULT_STT_MODEL, modelTraits } from "./sttModels";

/*
 * What the speech to text model is told before it listens, on every utterance of a call: the agents' names (and aliases), their vocabulary,
 * the product's words, the words added in the Speech to Text tab (learned) and the greetings. The voice worker takes `prompt`, `model` and what
 * the model takes from /api/voice/worker/hints. The model is the key-proxy's `stt` service's (OpenRouter by default); the prompt goes only to
 * models that take one (sttModels.ts modelTraits), and always to the own GPU Whisper. Keep the prompt short: models keep only the first few
 * hundred tokens of it (Whisper about 224), so only the newest learned words ride along.
 * The greetings are ONE comma-separated sentence on purpose: the worker drops a transcript made only of whole hint sentences (the decoder
 * echoing its hint on silence), and a lone "Hello." must never count as an echo.
 */
export type Lang = "en" | "ro" | "fr";
export { DEFAULT_STT_MODEL };
const WORDS = ["DataPallas"];
const MODEL_KEY = "voice.sttModel", HINTS_KEY = "voice.sttHints", LEARNED_KEY = "voice.sttLearned";
const MODEL_NAME = /^[\w.:/-]{1,120}$/;
/** A word or a short name: letters and digits, with a space, an apostrophe or a hyphen inside. */
export const LEARNED_WORD = /^[\p{L}\p{N}][\p{L}\p{N}'’ -]{0,39}$/u;
const LEARNED_IN_PROMPT = 25, LEARNED_MAX = 300;

const GREETINGS: Record<Lang, string[]> = {
  en: ["Hello", "Hey", "Hi", "Good morning", "Good afternoon", "Good evening", "How are you", "Thank you", "Bye", "Bye bye"],
  ro: ["Bună", "Salut", "Hei", "Bună dimineața", "Bună ziua", "Bună seara", "Ce mai faci"], // no thanks and goodbyes: what models make up on silence
  fr: ["Bonjour", "Salut", "Bonsoir", "Comment ça va"],
};

export function sttModel(): string { const v = getConfig(MODEL_KEY); return v && MODEL_NAME.test(v) ? v : DEFAULT_STT_MODEL; }
export function setSttModel(model: string): boolean { if (!MODEL_NAME.test(model)) return false; setConfig(MODEL_KEY, model, "The speech to text model of the calls"); return true; }
export function hintsEnabled(): boolean { return getConfig(HINTS_KEY) !== "0"; }
export function setHintsEnabled(on: boolean): void { setConfig(HINTS_KEY, on ? "1" : "0", "Send the names and words to the speech to text model"); }

/** The words added in the Speech to Text tab, oldest first (the newest go into the prompt). */
export type Learned = { word: string; at: number };
export function learnedWords(): Learned[] {
  try {
    const j = JSON.parse(getConfig(LEARNED_KEY) || "[]");
    return Array.isArray(j) ? j.filter((x) => x && typeof x.word === "string" && LEARNED_WORD.test(x.word)).map((x) => ({ word: x.word, at: Number(x.at) || 0 })) : [];
  } catch { return []; }
}
const saveLearned = (l: Learned[]) => setConfig(LEARNED_KEY, JSON.stringify(l.slice(-LEARNED_MAX)), "Words added for the speech to text model (Speech to Text tab)");
/** Adds a word (again: it becomes the newest); false when it is not a word or short name. A word already known (an agent's name) is not added. */
export function addLearned(word: string, now = Date.now()): boolean {
  const w = word.trim().replace(/\s+/g, " ");
  if (!LEARNED_WORD.test(w)) return false;
  if (knownWords().some((k) => k.toLowerCase() === w.toLowerCase())) return true;
  saveLearned([...learnedWords().filter((l) => l.word.toLowerCase() !== w.toLowerCase()), { word: w, at: now }]);
  return true;
}
export function removeLearned(word: string): void { saveLearned(learnedWords().filter((l) => l.word.toLowerCase() !== word.trim().toLowerCase())); }

/** The fixed names and words: the agents' names and aliases, their vocabulary, the product's words. */
export function knownWords(): string[] {
  const defs = listAgentDefs();
  const all = [...defs.flatMap((d) => [d.displayName, ...(d.aliases ?? [])]), ...defs.flatMap((d) => d.voice?.vocabulary ?? []), ...WORDS];
  return Array.from(new Set(all.map((w) => w.trim()).filter(Boolean)));
}

/**
 * Everything the tab shows and the worker reads: the parts of the prompt, the prompt exactly as sent, whether the hints are on, the model, and
 * what the model takes (`takesPrompt`: the prompt goes to it; `verbose`: it gives segments and word times).
 */
export function sttHints(lang: Lang) {
  const names = listAgentDefs().flatMap((d) => [d.displayName, ...(d.aliases ?? [])]);
  const words = knownWords().filter((w) => !names.includes(w));
  const learned = learnedWords();
  const inPrompt = learned.slice(-LEARNED_IN_PROMPT).map((l) => l.word);
  const greetings = GREETINGS[lang] ?? GREETINGS.en;
  const prompt = `${[...names, ...words, ...inPrompt].join(", ")}. ${greetings.join(", ")}.`;
  const model = sttModel();
  return { lang, names, words, learned, learnedInPrompt: inPrompt.length, greetings, enabled: hintsEnabled(), prompt, model, ...modelTraits(model) };
}
