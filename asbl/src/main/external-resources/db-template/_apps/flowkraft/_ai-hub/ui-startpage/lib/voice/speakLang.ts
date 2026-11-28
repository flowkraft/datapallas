/** "I speak": the languages the speech to text can be told (the voice worker's), with their names. English until the user picks another. */
export const SPEAK_LANGS = { en: "English", fr: "French", ro: "Romanian" } as const;
export type SpeakLang = keyof typeof SPEAK_LANGS;
export const isSpeakLang = (x: unknown): x is SpeakLang => typeof x === "string" && Object.hasOwn(SPEAK_LANGS, x);
