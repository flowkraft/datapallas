import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { AccessToken, RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk";

/*
 * LiveKit for the Agora's calls (helpers/livekit). Its key pair is made per install at LiveKit's first start into the datapallas-agora-lk-keys volume
 * (livekit.env, read-only here): the hub signs the call tokens with it and the voice worker's key to the hub is made from the secret, so
 * nothing is configured by hand and the secret never travels. LIVEKIT_PUBLIC_URL is where the browsers reach LiveKit; not set, the address
 * the Agora was opened at, on 7880 (ws, or wss behind https).
 */
export type LiveKitKeys = { key: string; secret: string };

export const keysFile = () => process.env.LIVEKIT_KEYS_FILE || "/livekit-keys/livekit.env";
export const internalUrl = () => (process.env.LIVEKIT_INTERNAL_URL || "http://datapallas-agora-lk:7880").replace(/\/+$/, "");
/** Where the voice worker reads a text aloud (POST); the worker answers any other request too (404), which says it is up. */
export const sayUrl = () => process.env.VOICE_SAY_URL || "http://datapallas-agora-vw:8082/say";

/**
 * Voice is up: LiveKit has made its keys, and LiveKit and the voice worker both answer (any HTTP answer, within `timeoutMs`). Voice is set up
 * last, after the Agora, the agents and Code Server (DataPallas's AgoraBackgroundSetup), so on a first start it can take minutes; until then
 * a call or a meeting does not start, and the user is told voice is still being prepared. The keys alone say nothing: they outlive a stop.
 */
export async function voiceIsUp(keys: LiveKitKeys | null = liveKitKeys(), timeoutMs = 2000): Promise<boolean> {
  if (!keys) return false;
  const answers = (url: string) => fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) }).then(() => true, () => false);
  const [liveKit, worker] = await Promise.all([answers(internalUrl()), answers(new URL(sayUrl()).origin)]);
  return liveKit && worker;
}

/** The worker's name in LiveKit: a room token dispatches it by this name. */
export const voiceAgentName = () => process.env.VOICE_AGENT_NAME || "agora-voice";

/** The key pair from its file (KEY=VALUE lines), or null while LiveKit has not made it (or the voice is not installed). */
export function liveKitKeys(file = keysFile()): LiveKitKeys | null {
  let text: string;
  try { text = readFileSync(file, "utf8"); } catch { return null; }
  const v: Record<string, string> = {};
  for (const line of text.split("\n")) { const m = /^\s*([A-Z_]+)=(\S+)\s*$/.exec(line); if (m) v[m[1]] = m[2]; }
  return v.LIVEKIT_API_KEY && v.LIVEKIT_API_SECRET ? { key: v.LIVEKIT_API_KEY, secret: v.LIVEKIT_API_SECRET } : null;
}

/** The key the voice worker shows the hub: a hash of the secret both have (helpers/voice-worker/src/config.ts makes the same). */
export const workerKey = (secret: string) => createHash("sha256").update(`voice-worker:${secret}`).digest("hex");

/** A request from the voice worker (its key in x-api-key); false while there are no keys. */
export function workerAuthorized(req: Request, keys = liveKitKeys()): boolean {
  if (!keys) return false;
  const given = Buffer.from(req.headers.get("x-api-key") || ""), want = Buffer.from(workerKey(keys.secret));
  return given.length === want.length && timingSafeEqual(Uint8Array.from(given), Uint8Array.from(want));
}

/** Where the browser reaches LiveKit. */
export function publicUrl(req: Request): string {
  const set = (process.env.LIVEKIT_PUBLIC_URL || "").trim();
  if (set) return set.replace(/\/+$/, "");
  const h = req.headers;
  const proto = (h.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "")).split(",")[0].trim();
  const host = (h.get("x-forwarded-host") || h.get("host") || new URL(req.url).host).split(",")[0].trim();
  const name = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.replace(/:\d+$/, "");
  return `${proto === "https" ? "wss" : "ws"}://${name}:7880`;
}

/** A call's room name: voice-<ms>-<8 hex>. */
export const ROOM_NAME = /^voice-\d{10,}-[0-9a-f]{8}$/;

/**
 * The token of the user's page for a NEW call's room: join, publish (the microphone), subscribe (the agent's voice) and data (typed lines go
 * through the hub, not the room, but the page reads the call's messages); the room, when LiveKit opens it, sends the voice worker to it with
 * the call's agent. Valid two hours.
 */
export async function callToken(keys: LiveKitKeys, o: { room: string; identity: string; agent: string; device: "phone" | "laptop" }): Promise<string> {
  const t = new AccessToken(keys.key, keys.secret, { identity: o.identity, ttl: "2h" });
  t.addGrant({ roomJoin: true, room: o.room, canPublish: true, canSubscribe: true, canPublishData: true });
  t.roomConfig = new RoomConfiguration({
    departureTimeout: 60,
    agents: [new RoomAgentDispatch({ agentName: voiceAgentName(), metadata: JSON.stringify({ agent: o.agent, device: o.device }) })],
  });
  return t.toJwt();
}

export const deviceOf = (req: Request): "phone" | "laptop" => (/Mobi|Android|iPhone|iPad|iPod/i.test(req.headers.get("user-agent") || "") ? "phone" : "laptop");
