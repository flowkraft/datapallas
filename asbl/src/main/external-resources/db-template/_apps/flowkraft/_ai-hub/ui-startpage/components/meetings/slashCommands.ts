/**
 * The short commands of a call or meeting's box (a line that starts with "/"), for the menu above it. `call`: the room acts on it, no agent
 * gets it. `meeting`: only in a meeting (a call has one agent). `arg`: what it takes, "agent" when it is an agent's name.
 */
export type SlashCommand = { name: string; args?: string; help: string; meeting?: boolean; arg?: "agent" };

export const SLASH_COMMANDS: SlashCommand[] = [
  { name: "/invite", args: "<agent>", arg: "agent", help: "That agent joins now: a call with one agent becomes a meeting (at most four agents)" },
  { name: "/leave", args: "<agent>", arg: "agent", meeting: true, help: "That agent leaves the meeting now and the others go on (not the first agent, nor the facilitator); an agent also leaves when you tell it so" },
  { name: "/skip", args: "<agent>", arg: "agent", meeting: true, help: "That agent is out of the current round (its answer on its way stops)" },
  { name: "/todolist", args: "[--wait-for-go | --auto-work] [request]", help: "The todo list of this call or meeting, kept by one agent: made, or shown; with words, the keeper does what they ask (\"make todos for everything we discussed\")" },
  { name: "/autocompact", args: "[150k | off | reset] [--agent]", help: "Where the agents compact their conversation: all of them, or one (--athena); answered by the AI Hub, no agent gets it (/autocompact help)" },
  { name: "/plan-write", meeting: true, help: "The first agent writes the minutes of the meeting so far, then a plan from them (the Plans tab); the meeting goes on. Only when the first agent writes plans" },
  { name: "/stop", help: "Nobody talks any more: the answers on their way stop, the lines no agent has read yet are gone" },
  { name: "/end", help: "Ends it; a meeting gets its Minutes of Meeting (the History)" },
];

/** A line that is the /autocompact command: the AI Hub answers it (Auto Compact), in a chat, a call or a meeting. */
export const isAutocompact = (text: string) => /^\/autocompact(?:\s|$)/i.test(text.trim());
/** A line that is the /todolist command (a call or meeting's own). */
export const isTodolist = (text: string) => /^\/todolist(?:\s|$)/i.test(text.trim());
/** What a plain chat box answers to /todolist: the list belongs to a call or meeting. */
export const NO_TODOLIST_HERE = "todolist is not available in simple chat sessions - start a call or meeting if you need a todolist";

/** The commands of a call or of a meeting; /plan-write only when the meeting's first agent writes plans (`firstWritesPlans`). */
export const commandsOf = (meeting: boolean, firstWritesPlans = false) => SLASH_COMMANDS.filter((c) => (meeting || !c.meeting) && (c.name !== "/plan-write" || firstWritesPlans));

/** The commands for what is typed so far: only while the whole text is one word that starts with "/". Best matches first. */
export function suggestions(text: string, all: SlashCommand[] = SLASH_COMMANDS): SlashCommand[] {
  if (!text.startsWith("/") || /\s/.test(text)) return [];
  const q = text.slice(1).toLowerCase();
  const rank = (c: SlashCommand) => {
    const n = c.name.slice(1).toLowerCase();
    return n.startsWith(q) ? 0 : n.split("-").some((p) => p.startsWith(q)) ? 1 : n.includes(q) ? 2 : 3;
  };
  return all.map((c, i) => ({ c, r: rank(c), i })).filter((x) => x.r < 3).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.c);
}

/** What the box shows in grey after the caret: the rest of the first suggestion, or, right after a full command and a space, what it takes. */
export function ghostOf(text: string, all: SlashCommand[] = SLASH_COMMANDS): string {
  if (!text.startsWith("/") || text.includes("\n")) return "";
  const done = all.find((c) => text.toLowerCase() === c.name.toLowerCase() + " ");
  if (done) return done.args ?? "";
  const first = suggestions(text, all)[0];
  return first && first.name.toLowerCase().startsWith(text.toLowerCase()) ? first.name.slice(text.length) : "";
}

/** The text after choosing a command: the command and a space, ready for its words (none for a command that takes nothing). */
export const accepted = (c: SlashCommand) => (c.args ? `${c.name} ` : c.name);

/** A typed line read as a command of the room: its name and its words; null when it is not one (it goes to the agents as it is). */
export function parseCommand(text: string, all: SlashCommand[] = SLASH_COMMANDS): { command: SlashCommand; rest: string } | null {
  const m = /^(\/[a-z-]+)(?:\s+([\s\S]*))?$/i.exec(text.trim());
  const command = m ? all.find((c) => c.name === m[1].toLowerCase()) : undefined;
  return command ? { command, rest: (m![2] ?? "").trim() } : null;
}
