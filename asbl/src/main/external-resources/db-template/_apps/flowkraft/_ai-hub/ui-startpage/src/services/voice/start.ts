import { VoiceCall, type CallDeps, type Mode } from "./call";
import { REAL_ROOM, rowsOf } from "./history";
import { checkInvitation } from "./meeting/meeting";
import type { AgentInfo } from "./meeting/types";
import { MeetingRoom, restoredFrom } from "./meetingRoom";
import { WRAPPING, addRoom, isClosing, liveRooms, meetingWith, roomOf, type LiveRoom } from "./rooms";
import { restoreCallChoice } from "./roomActions";

/*
 * Starting a call, a meeting, or the Continue of either (the token route): who may be in it, and the room's brain registered. An agent is in
 * one call or meeting at most: a meeting refuses an agent already in another meeting, and ends the members' calls.
 */
export type Started = { ok: true; live: LiveRoom } | { ok: false; status: number; error: string };
/** Where the user starts it from: their device, what they look at, the time zone of their page (minutes.ts zoneOf: the minutes' times). */
type Where = { device: "phone" | "laptop"; block: string; tz?: string };

export function startCall(room: string, agent: AgentInfo, mode: Mode, where: Where, deps: CallDeps, topic?: string): Started {
  if (meetingWith(agent.key)) return { ok: false, status: 409, error: `${agent.displayName} is in a meeting now.` };
  const live = new VoiceCall({ room, agent: agent.key, voiceId: agent.voiceId, mode, ...where, topic }, deps); // where: device, block, tz
  addRoom(live);
  return { ok: true, live };
}

export function startMeeting(room: string, o: { agents: string[]; observers?: string[]; topic?: string; facilitator?: string; mode: Mode }, where: Where, all: AgentInfo[], deps: CallDeps): Started {
  const inv = checkInvitation(o.agents, all, { observers: o.observers, facilitator: o.facilitator });
  if (!inv.ok) return { ok: false, status: 400, error: inv.reason };
  const busy = [...inv.participants, ...inv.observers].filter((a) => meetingWith(a.key));
  if (busy.length) return { ok: false, status: 409, error: `${busy.map((a) => a.displayName).join(" and ")} ${busy.length === 1 ? "is" : "are"} in another meeting now.` };
  const live = new MeetingRoom({ room, participants: inv.participants, observers: inv.observers, facilitator: inv.facilitator, topic: o.topic?.slice(0, 200), mode: o.mode, all, ...where }, deps); // where: device, block, tz
  addRoom(live);
  return { ok: true, live };
}

/** Continue (the History): the same room again. A meeting is rebuilt from its log with the members that are free; a call starts again with its agent. */
export function continueRoom(room: string, where: Where & { mode?: Mode }, all: AgentInfo[], deps: CallDeps): Started {
  if (!REAL_ROOM.test(room)) return { ok: false, status: 400, error: "invalid room" };
  if (roomOf(room) && !roomOf(room)!.ended) return { ok: false, status: 409, error: "This call or meeting is still on." };
  if (isClosing(room)) return { ok: false, status: 409, error: WRAPPING }; // its minutes first: the recap is made from them, and its members are sent them
  const rows = rowsOf(room);
  if (!rows.length) return { ok: false, status: 404, error: "There is no such call or meeting." };
  const known = (k: string) => all.find((a) => a.key === k);
  const r = restoredFrom(room, rows);
  if (r) {
    const busy = (k: string) => !!meetingWith(k);
    const keep = (keys: string[]) => keys.map(known).filter((a): a is AgentInfo => !!a && !busy(a.key));
    const participants = keep(r.participants), observers = keep(r.observers);
    const left = [...r.participants, ...r.observers].filter((k) => known(k) && busy(k));
    if (!participants.length || participants.length + observers.length < 2) return { ok: false, status: 409, error: "Too few of its agents are free now (the others are in another meeting) to continue it." };
    const facilitator = r.facilitator ? participants.find((p) => p.key === r.facilitator) : undefined;
    const live = new MeetingRoom({ room, participants, observers, facilitator, topic: r.topic, mode: where.mode ?? r.mode, all, device: where.device, block: where.block, tz: where.tz ?? r.tz, restore: { ...r, left } }, deps);
    addRoom(live);
    live.todo.load(); // its todo list goes on, if it had one
    if (live.todo.list) live.todo.resume("the meeting ended");
    return { ok: true, live };
  }
  const start = rows.find((e) => e.type === "call.start");
  const agent = start ? known(start.agent) : undefined;
  if (!agent) return { ok: false, status: 409, error: "The agent of this call is not here any more." };
  if (meetingWith(agent.key)) return { ok: false, status: 409, error: `${agent.displayName} is in a meeting now.` };
  const mode: Mode = where.mode ?? (start?.data?.mode === "text" ? "text" : "voice");
  const topic = typeof start?.data?.topic === "string" ? start.data.topic : undefined; // the agent is told it again
  const live = new VoiceCall({ room, agent: agent.key, voiceId: agent.voiceId, mode, device: where.device, block: where.block, tz: where.tz, continued: true, topic }, deps);
  addRoom(live);
  void restoreCallChoice(live).catch(() => {}); // the model and level it had (roomActions.ts)
  live.todo.load(); // its todo list goes on, if it had one
  if (live.todo.list) live.todo.resume();
  return { ok: true, live };
}

/** The live calls and meetings, for Agents Events & Debug and "Delete All Meetings and Calls". */
export const liveSummary = () => liveRooms().map((r) => ({ room: r.room, kind: r.kind, agents: r.agents, mode: r.mode }));
