import { listAgentDefs } from "../../agents-lc/registry";
import { getConfig, setConfig } from "../../../lib/db";

/*
 * The voice settings document: ONE JSON document, kept in the hub's config (voice.settings), read by the voice worker at the start of every
 * call and by "Read it aloud". It is meant to grow: unknown keys are kept as they are. Until the Voices tab edits it, a fresh install gets
 * the defaults below (espeak, each agent its own variant of its gender).
 *
 * {
 *   "version": 1,
 *   "tts": {
 *     "engine": "espeak",                        // "espeak" | "piper" | "cloud"
 *     "espeak": { "speed": 150 },                // words per minute, 80 to 300
 *     "piper": { "excludes": [".md"] },          // Piper and cloud: taken out of what is said (".md"), or said another way ("CI/CD => C I C D")
 *     "cloud": { "model": "openai/gpt-4o-mini-tts-2025-12-15" }   // the key-proxy's `tts` service (OpenRouter by default)
 *   },
 *   "voices": {                                  // one entry per agent key
 *     "athena": { "gender": "f", "espeak": "f3", "piper": { "en": "en_US-amy-medium", "ro": "ro_RO-mihai-medium" }, "cloud": "alloy" }
 *   }
 * }
 */
export type Gender = "f" | "m";
export type Engine = "espeak" | "piper" | "cloud";
export type VoiceDoc = {
  version: 1;
  tts: { engine: Engine; espeak?: { speed?: number }; piper?: { excludes?: string[] }; cloud?: { model?: string }; [k: string]: unknown };
  voices: Record<string, { gender: Gender; espeak?: string; piper?: { en?: string; ro?: string }; cloud?: string }>;
  [k: string]: unknown;
};

export const ENGINES = ["espeak", "piper", "cloud"] as const;
export const CLOUD_MODEL = "openai/gpt-4o-mini-tts-2025-12-15";
/** What there is to choose from: espeak-ng variants, Piper voices (rhasspy/piper-voices), the cloud model's voices. */
export const CATALOGUE = {
  espeak: { f: ["f1", "f2", "f3", "f4", "f5", "anika", "belinda", "linda", "steph"], m: ["m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "adam", "david", "john", "paul"] },
  piper: {
    en: {
      f: ["en_US-amy-medium", "en_US-kristin-medium", "en_US-hfc_female-medium", "en_US-lessac-medium", "en_GB-alba-medium", "en_GB-jenny_dioco-medium", "en_GB-cori-medium"],
      m: ["en_US-ryan-medium", "en_US-joe-medium", "en_US-john-medium", "en_US-bryce-medium", "en_US-norman-medium", "en_US-hfc_male-medium", "en_US-kusal-medium", "en_GB-alan-medium", "en_GB-northern_english_male-medium"],
    },
    // Romanian has one Piper voice (a man's): every agent uses it in Romanian
    ro: { f: ["ro_RO-mihai-medium"], m: ["ro_RO-mihai-medium"] },
  },
  cloud: { f: ["alloy", "coral", "nova", "sage", "shimmer"], m: ["ash", "echo", "fable", "onyx", "verse"] },
};
const GENDER: Record<string, Gender> = { athena: "f", hephaestus: "m", hermes: "m", apollo: "m", mnemosyne: "f", pythia: "f" };
const MAX_EXCLUDES = 200;
const PIPER_NAME = /^[a-z]{2}_[A-Z]{2}-[a-z0-9_]+-(medium|high)$/;
const ESPEAK_VARIANT = /^[A-Za-z0-9]{1,16}$/;
const CLOUD_VOICE = /^[\w.-]{1,60}$/;
const CLOUD_MODEL_NAME = /^[\w.:/-]{1,120}$/;

const pick = <T,>(xs: T[], used: Set<T>, rnd: () => number): T => {
  const free = xs.filter((x) => !used.has(x));
  const from = free.length ? free : xs;
  return from[Math.floor(rnd() * from.length)];
};

/** The document a fresh install starts with: espeak, each agent its own voice of its gender (no repeats while there are enough). */
export function defaultDoc(rnd: () => number = Math.random): VoiceDoc {
  return randomVoices({ version: 1, tts: { engine: "espeak", espeak: { speed: 150 }, cloud: { model: CLOUD_MODEL } }, voices: {} }, undefined, rnd);
}

/** Other random voices, men's for the men and women's for the women. With `only`, just that engine's voices change. */
export function randomVoices(doc: VoiceDoc, only?: Engine, rnd: () => number = Math.random): VoiceDoc {
  const used = { e: { f: new Set<string>(), m: new Set<string>() }, p: { f: new Set<string>(), m: new Set<string>() }, c: { f: new Set<string>(), m: new Set<string>() } };
  const voices: VoiceDoc["voices"] = {};
  for (const k of listAgentDefs().map((d) => d.key)) {
    const old = doc.voices?.[k];
    const g: Gender = old?.gender ?? GENDER[k] ?? "f";
    const e = pick(CATALOGUE.espeak[g], used.e[g], rnd); used.e[g].add(e);
    const p = pick(CATALOGUE.piper.en[g], used.p[g], rnd); used.p[g].add(p);
    const c = pick(CATALOGUE.cloud[g], used.c[g], rnd); used.c[g].add(c);
    const keep = (eng: Engine) => only !== undefined && only !== eng;
    voices[k] = {
      gender: g,
      espeak: keep("espeak") && old?.espeak ? old.espeak : e,
      piper: keep("piper") && old?.piper ? old.piper : { en: p, ro: CATALOGUE.piper.ro[g][0] },
      cloud: keep("cloud") && old?.cloud ? old.cloud : c,
    };
  }
  return { ...doc, voices: { ...doc.voices, ...voices } };
}

/** The checked document, or the list of what is wrong (with the path). Unknown keys pass: the document is extendable. */
export function validate(input: unknown): { ok: true; doc: VoiceDoc } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const d = input as Partial<VoiceDoc> | null;
  if (!d || typeof d !== "object" || Array.isArray(d)) return { ok: false, errors: ["The document must be a JSON object."] };
  if (d.version !== 1) errors.push('"version" must be 1.');
  if (!d.tts || typeof d.tts !== "object") errors.push('"tts" is missing.');
  else {
    if (!(ENGINES as readonly string[]).includes(String(d.tts.engine))) errors.push(`"tts.engine" must be one of: ${ENGINES.join(", ")}.`);
    const sp = d.tts.espeak?.speed;
    if (sp !== undefined && !(typeof sp === "number" && sp >= 80 && sp <= 300)) errors.push('"tts.espeak.speed" must be a number from 80 to 300.');
    const ex = d.tts.piper?.excludes;
    if (ex !== undefined && !(Array.isArray(ex) && ex.length <= MAX_EXCLUDES && ex.every((x) => typeof x === "string" && x.length <= 200 && x.split("=>")[0].trim())))
      errors.push(`"tts.piper.excludes" must be a list of at most ${MAX_EXCLUDES} texts of up to 200 characters, each with something before any "=>".`);
    const cm = d.tts.cloud?.model;
    if (cm !== undefined && !(typeof cm === "string" && CLOUD_MODEL_NAME.test(cm))) errors.push('"tts.cloud.model" must be a model name such as openai/gpt-4o-mini-tts-2025-12-15.');
  }
  const known = new Set(listAgentDefs().map((a) => a.key));
  if (!d.voices || typeof d.voices !== "object") errors.push('"voices" is missing.');
  else for (const [k, v] of Object.entries(d.voices)) {
    if (!known.has(k)) { errors.push(`"voices.${k}": no agent with this key (${Array.from(known).join(", ")}).`); continue; }
    if (v?.gender !== "f" && v?.gender !== "m") errors.push(`"voices.${k}.gender" must be "f" or "m".`);
    if (v?.espeak !== undefined && !(typeof v.espeak === "string" && ESPEAK_VARIANT.test(v.espeak))) errors.push(`"voices.${k}.espeak" must be an espeak variant such as f3 or m1.`);
    for (const l of ["en", "ro"] as const) {
      const n = v?.piper?.[l];
      if (n !== undefined && !(typeof n === "string" && PIPER_NAME.test(n))) errors.push(`"voices.${k}.piper.${l}" must be a Piper voice name of medium or high quality, such as en_US-amy-medium.`);
    }
    if (v?.cloud !== undefined && !(typeof v.cloud === "string" && CLOUD_VOICE.test(v.cloud))) errors.push(`"voices.${k}.cloud" must be a voice name such as alloy.`);
  }
  return errors.length ? { ok: false, errors } : { ok: true, doc: d as VoiceDoc };
}

const KEY = "voice.settings";

/** The saved document, or (none yet, or a damaged one) the defaults, saved so the voices stay the same from one call to the next. */
export function loadDoc(): VoiceDoc {
  const raw = getConfig(KEY);
  if (raw) { try { const v = validate(JSON.parse(raw)); if (v.ok) return v.doc; } catch { /* a damaged value: the defaults */ } }
  const doc = defaultDoc();
  saveDoc(doc);
  return doc;
}
/** An agent's voice as the settings say it now ("piper · en_US-amy-medium"), for the team's cards; "" when it has none. */
export function voiceLabel(doc: VoiceDoc, key: string): string {
  const v = doc.voices[key], e = doc.tts.engine;
  if (!v) return "";
  const name = e === "piper" ? v.piper?.en : e === "cloud" ? v.cloud : v.espeak;
  return name ? `${e} · ${name}` : e;
}
export function saveDoc(doc: VoiceDoc): void { setConfig(KEY, JSON.stringify(doc), "The voice settings: the engine and each agent's voice (calls, Read it aloud)"); }
