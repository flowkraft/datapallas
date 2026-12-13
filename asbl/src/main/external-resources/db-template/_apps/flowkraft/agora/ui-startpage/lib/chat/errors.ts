/** What every door of the agents answers when no AI account is set up (AI Providers): runTurn (openaiHandler.ts) fails the turn with it
 *  before asking the agent, so the chat windows, /chat2db, /chat2mnemo, Kilo Code, calls and meetings all say the same. The Agents
 *  page shows it as its banner. friendlyError shows it as it is. */
export const AI_ACCOUNT_NEEDED =
  "The agents need an AI account to answer: in AI Providers (the settings gear \u2192 Team & AI Settings), save the API key of an AI account, then choose the agents' model.";

/** What every door of the agents answers while they are still being prepared, at once: after the Agora's start its agents' services are
 *  set up in the background (DataPallas's AgoraBackgroundSetup), then the hub's sync creates the agents (startupSync.ts). A normal
 *  moment, not a failure: agentForTurn (openaiHandler.ts) decides it for every door, and the chat pages show it as it is, calmly. */
export const AGENTS_BEING_PREPARED = "We are still preparing the agents: ask again in a moment.";

/** True when the answer is AGENTS_BEING_PREPARED, as it is or passed on by a client with its own words in front (Chat2DB's code). */
export function isAgentsBeingPrepared(raw?: string): boolean {
  return (raw || "").includes(AGENTS_BEING_PREPARED.slice(0, AGENTS_BEING_PREPARED.indexOf(":")));
}

/** Turn a raw error into a friendly headline by grepping the status / keywords.
 *  Errors come from two very different places: the AI provider (rate limits, auth,
 *  outages) OR the chat2db engine / database (a failed query, a serialization issue).
 *  We classify accordingly and only blame the AI provider when it's actually an AI
 *  provider error. The raw text is still shown under "technical details". */
export function friendlyError(raw: string): string {
  // no AI account: the sentence says where to set one up. Found by its plain first words: Chat2DB passes it on with its own prefix
  if ((raw || "").includes(AI_ACCOUNT_NEEDED.slice(0, AI_ACCOUNT_NEEDED.indexOf(":")))) return AI_ACCOUNT_NEEDED;
  if (isAgentsBeingPrepared(raw)) return AGENTS_BEING_PREPARED;
  const s = (raw || "").toLowerCase();
  // ── Data / query / serialization — the chat2db engine or the database, NOT the AI ──
  if (s.includes("serializable"))
    return "The query ran, but its result couldn't be formatted for display (an unsupported data type). This looks like a DataPallas bug — please report it.";
  if (s.includes("not connected to a database") || s.includes("no database is connected"))
    return "No database is connected. Click Connect at the top, then try again.";
  if (s.includes("syntax error") || s.includes("no such table") || s.includes("no such column") ||
      s.includes("does not exist") || s.includes("sqlexception") || s.includes("jdbc") ||
      s.includes("binder error") || s.includes("catalog error") || s.includes("parser error"))
    return "The query failed against the database — a table/column name or the SQL may be off. Try rephrasing your question.";
  // ── AI-provider transport errors (genuine provider issues) ──
  if (/\b429\b/.test(s) || s.includes("rate limit") || s.includes("rate_limit") || s.includes("too many requests"))
    return "The AI provider is rate-limited (HTTP 429). Please wait a few seconds and try again.";
  if (/\b401\b/.test(s) || s.includes("unauthorized") || s.includes("invalid api key") || s.includes("api key"))
    return "The AI provider rejected the request — check the API key / provider settings.";
  if (/\b402\b/.test(s) || s.includes("insufficient") || s.includes("quota") || s.includes("balance") || s.includes("billing"))
    return "The AI provider reports a quota or billing limit. Check your plan / balance.";
  if (/\b5\d\d\b/.test(s) || s.includes("overloaded") || s.includes("unavailable") || s.includes("connection error") || s.includes("timeout") || s.includes("timed out"))
    return "The AI provider is temporarily unavailable. Please try again in a moment.";
  // ── Neutral fallback — don't blame the AI provider for an unknown error ──
  return "Something went wrong processing your request. Please try again.";
}
