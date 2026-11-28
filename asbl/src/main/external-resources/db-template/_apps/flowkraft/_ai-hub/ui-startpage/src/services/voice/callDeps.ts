import { DataPacket_Kind, RoomServiceClient } from "livekit-server-sdk";
import { listShownAgentDefs } from "../../agents-lc/registry";
import { findKnownAgentByKey } from "../letta-code/conversations";
import { runTurn } from "../letta-code/openaiHandler";
import { padNote } from "../sensitive/pad";
import { writeEvent } from "./history";
import { internalUrl, liveKitKeys } from "./livekit";
import { meetingFromCall } from "./meetingRoom";
import { addRoom, meetingWith } from "./rooms";
import type { CallDeps } from "./call";
import type { AgentInfo } from "./meeting/types";

/** The real call's ways out: LiveKit's server API for the room's messages and its end, the agent's queue for its turns (door "voice" or "meeting"). */
let client: { key: string; c: RoomServiceClient } | null = null;
function rooms(): RoomServiceClient {
  const keys = liveKitKeys();
  if (!keys) throw new Error("LiveKit has not made its keys yet");
  if (client?.key !== keys.key) client = { key: keys.key, c: new RoomServiceClient(internalUrl(), keys.key, keys.secret) };
  return client.c;
}

/** The agents a call or meeting can have: the shown ones (not dormant Pythia), each with its voice. */
export const hubAgents = (): AgentInfo[] =>
  listShownAgentDefs().map((d) => ({ key: d.key, displayName: d.displayName, aliases: d.aliases ?? [], description: d.description, voiceId: d.voice?.voiceId || d.key }));

export const liveDeps: CallDeps = {
  send: async (room, topic, m) => { await rooms().sendData(room, new TextEncoder().encode(JSON.stringify(m)), DataPacket_Kind.RELIABLE, { topic }); },
  turn: async (agent, message, signal, onText, door = "voice", effort = null) => {
    const known = await findKnownAgentByKey(agent);
    if (!known) return { text: "", failed: `The agent "${agent}" is not ready yet.` };
    const r = await runTurn(known, message, signal, door, onText, effort);
    return { text: r.text, failed: r.failed };
  },
  close: async (room) => { await rooms().deleteRoom(room).catch(() => {}); },
  log: (room, e) => writeEvent(room, e),
  agents: hubAgents,
  padNote,
  // a call becomes a meeting in its own room; the colleague leaves its own call, and is refused while it is in another meeting
  invite: (call, who, by) => {
    const all = hubAgents(), a = all.find((x) => x.key === who);
    if (!a) return `There is no agent called ${who.slice(0, 40)}.`;
    if (meetingWith(a.key)) return `${a.displayName} is in another meeting now.`;
    const m = meetingFromCall(call, a, by, all, liveDeps);
    if (typeof m === "string") return m;
    addRoom(m);
    return null;
  },
};
