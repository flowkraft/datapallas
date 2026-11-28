/** An agent as a call or meeting knows it: its key, name and aliases (addressing), its role (the opening), its voice. */
export type AgentInfo = { key: string; displayName: string; aliases?: string[]; description: string; voiceId: string };
/** One agent turn in a meeting: its reply without the protocol lines ("" = NoReply), what those lines asked, and when its spoken sentences have all played. */
export type TurnResult = { reply: string; failed?: string; handoff?: string; invite?: string[]; leave?: true; speech: Promise<void> };
/** The longest line the user can type in a call or meeting (characters): about 8,000 tokens, most of an agent's context room left. */
export const MAX_TYPED = 32000;
/** What an agent reads of a colleague's long reply (the rest is in that colleague's chat), and of what it missed, at most. */
export const LIMITS = { lineMaxChars: 4000, catchUpMaxChars: 24000 };
