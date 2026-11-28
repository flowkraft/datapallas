import { listAgentDefs } from "../../agents-lc/registry";
import { getConfig, setConfig } from "../../../lib/db";

/*
 * What the speech to text model is told before it listens, on every utterance of a call: the agents' names (and aliases), their vocabulary,
 * the product's words and the greetings. The voice worker takes `prompt` and `model` from /api/voice/worker/hints. The model is the
 * key-proxy's `stt` service's (OpenRouter by default). Keep the prompt short: models keep only the first few hundred tokens of it.
 * The greetings are ONE comma-separated sentence on purpose: the worker drops a transcript made only of whole hint sentences (the decoder
 * echoing its hint on silence), and a lone "Hello." must never count as an echo.
 */
export type Lang = "en" | "ro" | "fr";
export const DEFAULT_STT_MODEL = "deepgram/nova-3";
const WORDS = ["DataPallas"];
const MODEL_KEY = "voice.sttModel", HINTS_KEY = "voice.sttHints";
const MODEL_NAME = /^[\w.:/-]{1,120}$/;

const GREETINGS: Record<Lang, string[]> = {
  en: ["Hello", "Hey", "Hi", "Good morning", "Good afternoon", "Good evening", "How are you", "Thank you", "Bye", "Bye bye"],
  ro: ["Bună", "Salut", "Hei", "Bună dimineața", "Bună ziua", "Bună seara", "Ce mai faci"], // no thanks and goodbyes: what models make up on silence
  fr: ["Bonjour", "Salut", "Bonsoir", "Comment ça va"],
};

export function sttModel(): string { const v = getConfig(MODEL_KEY); return v && MODEL_NAME.test(v) ? v : DEFAULT_STT_MODEL; }
export function setSttModel(model: string): boolean { if (!MODEL_NAME.test(model)) return false; setConfig(MODEL_KEY, model, "The speech to text model of the calls"); return true; }
export function hintsEnabled(): boolean { return getConfig(HINTS_KEY) !== "0"; }
export function setHintsEnabled(on: boolean): void { setConfig(HINTS_KEY, on ? "1" : "0", "Send the names and words to the speech to text model"); }

/** The fixed names and words: the agents' names and aliases, their vocabulary, the product's words. */
export function knownWords(): string[] {
  const defs = listAgentDefs();
  const all = [...defs.flatMap((d) => [d.displayName, ...(d.aliases ?? [])]), ...defs.flatMap((d) => d.voice?.vocabulary ?? []), ...WORDS];
  return Array.from(new Set(all.map((w) => w.trim()).filter(Boolean)));
}

export function sttHints(lang: Lang) {
  const names = listAgentDefs().flatMap((d) => [d.displayName, ...(d.aliases ?? [])]);
  const words = knownWords().filter((w) => !names.includes(w));
  const greetings = GREETINGS[lang] ?? GREETINGS.en;
  const prompt = `${[...names, ...words].join(", ")}. ${greetings.join(", ")}.`;
  return { lang, names, words, greetings, enabled: hintsEnabled(), prompt, model: sttModel() };
}
