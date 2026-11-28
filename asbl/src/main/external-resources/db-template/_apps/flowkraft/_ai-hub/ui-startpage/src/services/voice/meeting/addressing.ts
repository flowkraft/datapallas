import type { AgentInfo } from "./types";

export type Addressing =
  | { kind: "named"; targets: AgentInfo[] }
  | { kind: "everyone" }
  | { kind: "respond"; target: AgentInfo; to: AgentInfo }
  | { kind: "router" };

// not a bare "all" or "team": "All right, ..." and "All the files ..." are ordinary sentences for one agent
const EVERYONE = "(?:everyone|everybody|all of you|the team)";
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Everything the user says is sent to an agent: this only picks WHICH agent; it never refuses and never drops a line ("DataPallas, Athena,
 * Grails" is a sentence for the current agent, not an unknown person). Names and "everyone" are matched by code: a name at the start
 * ("Hermes, ..."), after a comma at the end ("..., Hermes?"), after "ask", or closing a sentence that speaks to someone ("what do you think
 * Apollo"); several names address each of them in invitation order; "everyone" / "all of you" / "the team" addresses all; "Hermes, respond to
 * Apollo" is one hop. An observer is addressed by its name anywhere. Otherwise the caller falls back to the agent the user is speaking with.
 */
export function address(raw: string, participants: AgentInfo[], observers: AgentInfo[] = []): Addressing {
  const text = raw.trim();
  const low = fold(text);
  const names = (a: AgentInfo) => [fold(a.displayName), fold(a.key), ...(a.aliases ?? []).map(fold)];
  const find = (word: string) => participants.find((a) => names(a).includes(fold(word)));
  const nameRe = participants.flatMap(names).filter((v, i, a) => a.indexOf(v) === i).map(esc).join("|");

  if (nameRe) {
    // "Hermes, respond to Apollo"
    let m = new RegExp(`^(?:hey |ok |okay )?(${nameRe})\\b[,:]?\\s+(?:please )?(?:respond|reply|answer)(?: back)? to (${nameRe})\\b`).exec(low);
    if (m) { const target = find(m[1]), to = find(m[2]); if (target && to && target.key !== to.key) return { kind: "respond", target, to }; }
    if (isEveryone(low)) return { kind: "everyone" };
    // one or more names at the start: "Athena, ...", "Athena and Hermes, ...", "Athena what do you think"
    const list = `(?:${nameRe})(?:\\s*,\\s*(?:${nameRe})|\\s+and\\s+(?:${nameRe}))*`;
    m = new RegExp(`^(?:(?:hey|ok|okay)\\s+)?(${list})\\s*(?:[,:]|\\s+(?:what|how|can|could|would|do|does|did|will|is|are|why|when|where|which|who|tell|give|explain|please|i)\\b)`).exec(low);
    if (m) {
      const got = (m[1].match(new RegExp(`(?:${nameRe})`, "g")) ?? []).map(find).filter((a): a is AgentInfo => !!a);
      const ordered = participants.filter((p) => got.includes(p));
      if (ordered.length) return { kind: "named", targets: ordered };
    }
    // only a name ("Hermes?", "hey Hermes")
    m = new RegExp(`^(?:(?:hey|hi|hello|ok|okay)\\s+)?(${nameRe})\\s*[?.!]*$`).exec(low);
    if (m) { const a = find(m[1]); if (a) return { kind: "named", targets: [a] }; }
    // "how are you Hermes?": a name that closes the sentence after a word that speaks to someone
    m = new RegExp(`\\b(?:you|think|say|doing|feel|going|hey|hi|hello)\\s+(${nameRe})[?.! ]*$`).exec(low);
    if (m) { const a = find(m[1]); if (a) return { kind: "named", targets: [a] }; }
    // "..., Hermes?" at the end, or "ask Hermes"
    m = new RegExp(`[,]\\s*(${nameRe})[?.! ]*$`).exec(low) ?? new RegExp(`\\bask (${nameRe})\\b`).exec(low);
    if (m) { const a = find(m[1]); if (a) return { kind: "named", targets: [a] }; }
  } else if (isEveryone(low)) return { kind: "everyone" };

  // an observer speaks only when someone names them: a name anywhere in the sentence is that
  const named = observers.filter((o) => new RegExp(`\\b(?:${names(o).map(esc).join("|")})\\b`).test(low));
  if (named.length) return { kind: "named", targets: named };
  return { kind: "router" };
}

/** "everyone" at the start, at the end after a comma, or after "ask". */
function isEveryone(low: string): boolean {
  return new RegExp(`^(?:hey |ok |okay )?${EVERYONE}\\b[,:]?(?:\\s|$)`).test(low) || new RegExp(`[,]\\s*${EVERYONE}[?.! ]*$`).test(low) || new RegExp(`\\bask ${EVERYONE}\\b`).test(low);
}

/** The colleagues named anywhere in the user's line who are not in the call (`outside`): the ones the user may be asking to bring in (InviteToMeeting). */
export function namedOutside(raw: string, outside: AgentInfo[]): AgentInfo[] {
  const low = fold(raw);
  return outside.filter((a) => new RegExp(`\\b(?:${[a.displayName, a.key, ...(a.aliases ?? [])].map(fold).map(esc).join("|")})\\b`).test(low));
}

/** The agent among `among` that a name written by an agent (HandOffTo, InviteToMeeting) means: its name, key or an alias, any case and accents. */
export const byName = (among: AgentInfo[], w: string) => among.find((x) => [x.displayName, x.key, ...(x.aliases ?? [])].some((n) => fold(n) === fold(w)));
