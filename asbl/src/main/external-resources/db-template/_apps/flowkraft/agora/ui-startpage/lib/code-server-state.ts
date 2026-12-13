/*
 * Is the Code Server ready? The Agora opens without waiting for it: right after the Agora is up, DataPallas sets its other
 * services up in the background, one group after the other (the agents first, then the Code Server, then voice;
 * AgoraBackgroundSetup.java says why), downloading or building their images first when they are missing, which takes minutes.
 * How each group goes is in the Agora's folder, .agora-background-setup.json: {"groups": {"code-server": {"state":
 * "waiting" | "setting-up" | "started" | "failed", "downloadsOrBuildsImages": bool, "reason": "..."}, ...}}. Every link and
 * frame of the Agora that opens the Code Server goes through /code-server (app/code-server/route.ts), which says why it
 * waits and opens it by itself once this says ready.
 */
import { readFile } from "node:fs/promises";

/**
 * ready: it answers. Else downloadsOrBuildsImage (its image comes first: minutes), waitsForTheAgents (its turn comes after
 * the agents') and failed (why the setup failed, it never comes).
 */
export type CodeServerState = { ready: boolean; downloadsOrBuildsImage: boolean; waitsForTheAgents?: true; failed?: string };

/** Where the Code Server answers inside the Agora's network, and DataPallas's file about its setup (the Agora's folder is /agora). */
const HEALTH_URL = () => process.env.CODE_SERVER_HEALTH_URL || "http://datapallas-agora-cs:8443/healthz";
const SETUP_FILE = () => process.env.AGORA_BACKGROUND_SETUP_FILE || "/agora/.agora-background-setup.json";

/** The Code Server's address as the Agora writes its links (lib/hub-window/tabs.ts); /code-server opens only these. */
export const CODE_SERVER_BASE = "http://localhost:8442/";

export async function codeServerState(
  probe: () => Promise<boolean> = answers,
  setup: () => Promise<string | null> = () => readFile(SETUP_FILE(), "utf8").catch(() => null),
): Promise<CodeServerState> {
  if (await probe().catch(() => false)) return { ready: true, downloadsOrBuildsImage: false };
  let written: { state?: unknown; downloadsOrBuildsImages?: unknown; reason?: unknown } = {};
  try {
    written = JSON.parse((await setup()) ?? "{}")?.groups?.["code-server"] ?? {};
  } catch {
    written = {};
  }
  const downloadsOrBuildsImage = written.downloadsOrBuildsImages === true;
  if (written.state === "failed") {
    return { ready: false, downloadsOrBuildsImage, failed: typeof written.reason === "string" && written.reason ? written.reason : "unknown error" };
  }
  if (written.state === "waiting" && !downloadsOrBuildsImage) return { ready: false, downloadsOrBuildsImage, waitsForTheAgents: true };
  return { ready: false, downloadsOrBuildsImage };
}

async function answers(): Promise<boolean> {
  const r = await fetch(HEALTH_URL(), { cache: "no-store", signal: AbortSignal.timeout(3000) });
  return r.ok;
}

/** Only the Code Server's own addresses are opened from /code-server (never any other site). */
export const isCodeServerUrl = (to: string | null): to is string => !!to && to.startsWith(CODE_SERVER_BASE) && !/[\s<>"'\\]/.test(to);

/** What the wait page says, by state; the ⏳ before it is the page's. */
export const NOT_READY_FIRST_TIME =
  "Code Server is not ready yet. It is being set up for the first time, which takes a few minutes. This page opens it by itself as soon as it's ready.";
export const NOT_READY_STARTING =
  "Code Server is not ready yet. It is starting, which takes a few seconds. This page opens it by itself as soon as it's ready.";
export const NOT_READY_AFTER_THE_AGENTS =
  "Code Server is not ready yet. It starts once the agents are ready, which takes a moment. This page opens it by itself as soon as it's ready.";
export const failedText = (reason: string) => `Code Server could not be set up: ${reason}`;

/**
 * The page that waits for the Code Server, in a tab or in a frame: a page of its own (not the Agora's layout, which a
 * frame would show twice), with the state as the server found it (#code-server-state). Ready: it goes to `to`, written
 * for the viewer as lib/app-url.ts appUrl does (the Agora's port swapped for the Code Server's when it is not opened on
 * localhost). Not ready: it says why and asks again 2 s later (it loads itself again). Failed: it says why and stops.
 */
export function waitPage(to: string, state: CodeServerState): string {
  const texts = { firstTime: NOT_READY_FIRST_TIME, starting: NOT_READY_STARTING, afterTheAgents: NOT_READY_AFTER_THE_AGENTS, failed: failedText("") };
  // JSON inside <script>: "<" written as \u003c, so no text in it can end the element
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Code Server</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; padding: 2rem; background: #1d232a; color: #a6adbb; }
  .box { display: flex; align-items: center; gap: .75rem; padding: .75rem 1rem; border-radius: .5rem; max-width: 46rem; }
  .waiting { background: #fbbd23; color: #382800; }
  .failed { background: #f87272; color: #470000; }
  .hourglass { display: inline-block; animation: turn 3s linear infinite; }
  @keyframes turn { to { transform: rotate(360deg); } }
</style></head>
<body>
<div id="code-server-wait" class="box waiting" role="status"><span class="hourglass" aria-hidden="true">⏳</span><span id="code-server-wait-text"></span></div>
<script id="code-server-state" type="application/json">${json(state)}</script>
<script>
(function () {
  var to = ${json(to)};
  var texts = ${json(texts)};
  var state = JSON.parse(document.getElementById("code-server-state").textContent);
  var origin = window.location.origin;
  var target = origin.indexOf("8440") < 0 ? to : to.replace(/^http:\\/\\/localhost:(\\d+)/, function (_m, port) { return origin.replace("8440", port); });
  var box = document.getElementById("code-server-wait");
  var text = document.getElementById("code-server-wait-text");
  if (state.ready) { text.textContent = texts.starting; window.location.replace(target); return; }
  if (state.failed) {
    box.className = "box failed"; box.setAttribute("role", "alert");
    box.firstChild.remove();
    text.textContent = texts.failed + state.failed;
    return;
  }
  text.textContent = state.downloadsOrBuildsImage ? texts.firstTime : state.waitsForTheAgents ? texts.afterTheAgents : texts.starting;
  setTimeout(function () { window.location.reload(); }, 2000);
})();
</script>
</body></html>`;
}
