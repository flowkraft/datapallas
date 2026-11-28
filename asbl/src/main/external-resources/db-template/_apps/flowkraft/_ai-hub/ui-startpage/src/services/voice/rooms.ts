import type { VoiceCall } from "./call";
import type { MeetingRoom } from "./meetingRoom";

/*
 * The live calls and meetings of this hub, by room. An agent is in one of them at most: a new call with an agent ends its earlier call, a
 * meeting ends the calls of its members, and an agent in a live meeting is not called or invited elsewhere until it ends.
 */
export type LiveRoom = VoiceCall | MeetingRoom;

const G = globalThis as unknown as { __aiHubVoiceRooms?: Map<string, LiveRoom> };
const rooms = () => (G.__aiHubVoiceRooms ??= new Map());

export const roomOf = (room: string): LiveRoom | undefined => rooms().get(room);
export const liveRooms = (): LiveRoom[] => Array.from(rooms().values()).filter((r) => !r.ended);
export const callWith = (agent: string) => liveRooms().find((r): r is VoiceCall => r.kind === "call" && r.agent === agent);
export const meetingWith = (agent: string) => liveRooms().find((r): r is MeetingRoom => r.kind === "meeting" && r.agents.includes(agent));
/** The call or meeting `agent` is in now. */
export const roomWith = (agent: string) => liveRooms().find((r) => r.agents.includes(agent));

/** A new call or meeting (or a call that became a meeting, in the same room): the calls of its agents in other rooms end. */
export function addRoom(r: LiveRoom) {
  for (const old of liveRooms()) {
    if (old.room === r.room || old.kind !== "call" || !r.agents.includes(old.agent)) continue;
    void old.end(r.kind === "call" ? "another call with this agent started" : "the agent went into a meeting");
    rooms().delete(old.room);
  }
  for (const [room, old] of Array.from(rooms())) if (old.ended && room !== r.room) rooms().delete(room);
  rooms().set(r.room, r);
}
export function dropRoom(room: string) { rooms().delete(room); }
