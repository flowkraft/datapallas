import { DataPacket_Kind, RoomServiceClient } from "livekit-server-sdk";
import { findKnownAgentByKey } from "../letta-code/conversations";
import { runTurn } from "../letta-code/openaiHandler";
import { internalUrl, liveKitKeys } from "./livekit";
import type { CallDeps } from "./call";

/** The real call's ways out: LiveKit's server API for the room's messages and its end, the agent's queue for its turns (door "voice"). */
let client: { key: string; c: RoomServiceClient } | null = null;
function rooms(): RoomServiceClient {
  const keys = liveKitKeys();
  if (!keys) throw new Error("LiveKit has not made its keys yet");
  if (client?.key !== keys.key) client = { key: keys.key, c: new RoomServiceClient(internalUrl(), keys.key, keys.secret) };
  return client.c;
}

export const liveDeps: CallDeps = {
  send: async (room, topic, m) => { await rooms().sendData(room, new TextEncoder().encode(JSON.stringify(m)), DataPacket_Kind.RELIABLE, { topic }); },
  turn: async (agent, message, signal, onText) => {
    const known = await findKnownAgentByKey(agent);
    if (!known) return { text: "", failed: `The agent "${agent}" is not ready yet.` };
    const r = await runTurn(known, message, signal, "voice", onText);
    return { text: r.text, failed: r.failed };
  },
  close: async (room) => { await rooms().deleteRoom(room).catch(() => {}); },
};
