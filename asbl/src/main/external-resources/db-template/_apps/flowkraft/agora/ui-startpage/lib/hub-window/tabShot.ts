import { shrinkImage } from "./pictures";

/*
 * A screenshot of the page, as the user sees it, for the chat box ("Attach a screenshot"): a page offers what it shows (offerPageShot: the
 * canvas of /explore-data), and the picture is cut from the browser's capture of this tab (getDisplayMedia with this tab offered). Drawing
 * the page again from its HTML would miss what the DataPallas web components draw in their own trees and canvases; the capture is the
 * pixels on the screen. The browser asks once ("share this tab?") and shows that it shares the tab; the capture stays in the page and is kept
 * until the page offers nothing more (another page), so the next screenshots ask nothing. The picture is shrunk as a pasted one
 * (pictures.ts: JPEG, 1600 px at most). The browser offers the capture on https and on localhost only.
 */

type Size = { w: number; h: number };
type Box = { left: number; top: number; width: number; height: number };

/** The capture shows this tab as it is now: the same proportion across and down as the page (the "sharing this tab" bar makes the page
 * shorter at first; another tab, a window or the screen has another size). */
export function showsThisTab(video: Size, page: Size): boolean {
  const kx = video.w / page.w, ky = video.h / page.h;
  return kx > 0 && Math.abs(kx - ky) <= kx * 0.02;
}

/** The part of the capture that shows `box` (page pixels, as getBoundingClientRect gives them), cut to the screen's edges; null when too
 * little of it is on the screen. */
export function cropOf(box: Box, video: Size, page: Size): { x: number; y: number; w: number; h: number } | null {
  const k = video.w / page.w;
  const x = Math.max(0, Math.round(box.left * k)), y = Math.max(0, Math.round(box.top * k));
  const right = Math.min(video.w, Math.round((box.left + box.width) * k)), bottom = Math.min(video.h, Math.round((box.top + box.height) * k));
  return right - x < 8 || bottom - y < 8 ? null : { x, y, w: right - x, h: bottom - y };
}

// What the page offers to screenshot: `what` names it ("the canvas"), `el` finds it.
export type PageShot = { what: string; el: () => Element | null };
let offered: PageShot | null = null;
const subs = new Set<() => void>();
/** A page offers what it shows to the chat box's screenshot (null when it leaves: the tab's capture ends with it). */
export function offerPageShot(s: PageShot | null) {
  if (s === offered) return;
  offered = s;
  if (!s) stopShots();
  subs.forEach((f) => f());
}
export const pageShot = () => offered;
export const subscribePageShot = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** The browser can capture this tab here (https or localhost). */
export const canShootTab = () => typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function";

let cap: { stream: MediaStream; video: HTMLVideoElement } | null = null;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sizes = (v: HTMLVideoElement) => ({ video: { w: v.videoWidth, h: v.videoHeight }, page: { w: window.innerWidth, h: window.innerHeight } });
const fits = (v: HTMLVideoElement) => { const s = sizes(v); return showsThisTab(s.video, s.page); };
/** The capture's next picture (the screen changed: an element hidden), or after half a second when nothing changed on the screen. */
const nextFrame = (v: HTMLVideoElement) => Promise.race([new Promise<void>((r) => { v.requestVideoFrameCallback?.(() => r()); }), sleep(500)]);

async function capture(): Promise<{ video: HTMLVideoElement; fresh: boolean }> {
  if (cap?.stream.active) return { video: cap.video, fresh: false };
  const ask = { video: { frameRate: { ideal: 5, max: 15 }, width: { ideal: 4096 }, height: { ideal: 4096 } }, audio: false, preferCurrentTab: true, selfBrowserSurface: "include", surfaceSwitching: "exclude", monitorTypeSurfaces: "exclude" };
  const stream = await navigator.mediaDevices.getDisplayMedia(ask as DisplayMediaStreamOptions);
  const track = stream.getVideoTracks()[0];
  const surface = (track?.getSettings() as { displaySurface?: string } | undefined)?.displaySurface;
  if (surface && surface !== "browser") { stream.getTracks().forEach((t) => t.stop()); throw new Error("share this tab, not a window or the screen"); }
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true; video.srcObject = stream;
  await video.play();
  track.addEventListener("ended", () => { if (cap?.stream === stream) cap = null; }); // "Stop sharing" in the browser: the next screenshot asks again
  cap = { stream, video };
  return { video, fresh: true };
}

/** What `el` shows now, as a JPEG data: URL; `hide` (the chat box over the page) is hidden for the picture. Throws with the reason (the user
 * said no, another tab was shared …). */
export async function tabShot(el: Element, hide: HTMLElement[] = []): Promise<string> {
  const { video: v, fresh } = await capture();
  for (const until = Date.now() + 4000; !fits(v); await sleep(100)) {
    if (Date.now() > until) { stopShots(); throw new Error("the picture shared is not this tab: share this tab"); }
  }
  const was = hide.map((h) => h.style.visibility);
  hide.forEach((h) => { h.style.visibility = "hidden"; });
  try {
    await sleep(fresh ? 600 : 150); // the page at its new size, then a picture of it after the click
    if (!fits(v)) await sleep(400);
    await nextFrame(v); await nextFrame(v); // a picture taken after the chat box went
    const s = sizes(v), c = cropOf(el.getBoundingClientRect(), s.video, s.page);
    if (!c) throw new Error("the page is not on the screen");
    return shrinkImage(await createImageBitmap(v, c.x, c.y, c.w, c.h));
  } finally {
    hide.forEach((h, i) => { h.style.visibility = was[i]; });
  }
}

/** The capture ends (the browser stops showing that the tab is shared). */
export function stopShots() {
  cap?.stream.getTracks().forEach((t) => t.stop());
  cap = null;
}
