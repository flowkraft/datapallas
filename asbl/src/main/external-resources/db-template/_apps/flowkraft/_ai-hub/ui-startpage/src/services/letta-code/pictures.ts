import { chownSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { AGENTS_HQ, agentsHqDir } from "../agent-board/boardReader";

/*
 * The pictures the user sends an agent from the AI Hub window: in its message the agent only SEES a picture and gets no file of it, so the hub
 * also saves each one in the agent's office, `from-user/<date>_<time>_<hash>.<ext>`, and tells the agent where (a line after the text).
 * Owned like the office (the hub runs as root), so the agent can move, rename and delete them. The same picture again is the file it already
 * has. A failure only means no paths: the message still goes.
 */
export const PICTURES_DIR = "from-user";
export const MAX_PICTURES = 4;
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

const two = (n: number) => String(n).padStart(2, "0");
/** The file name's time, UTC: 2026-11-28_09-30-05. */
export const pictureStamp = (t: number) => { const d = new Date(t); return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}_${two(d.getUTCHours())}-${two(d.getUTCMinutes())}-${two(d.getUTCSeconds())}`; };

/** Saves the pictures ([media type, base64]) in the agent's office and gives their paths as the agent sees them (/agents-hq/office-<agent>/from-user/...). */
export function savePictures(agent: string, pictures: [string, string][], at = Date.now(), hq = agentsHqDir()): string[] {
  if (!pictures.length || !hq || !/^[a-z0-9-]+$/.test(agent)) return [];
  try {
    const office = join(hq, `office-${agent}`), own = statSync(office), dir = join(office, PICTURES_DIR);
    if (!existsSync(dir)) { mkdirSync(dir, { mode: 0o770 }); try { chownSync(dir, own.uid, own.gid); } catch { /* not root: the folder stays the hub's */ } }
    const have = readdirSync(dir);
    return pictures.slice(0, MAX_PICTURES).map(([type, data]) => {
      const hash = createHash("sha1").update(data).digest("hex").slice(0, 8);
      let name = have.find((f) => f.includes(`_${hash}.`));
      if (!name) {
        name = `${pictureStamp(at)}_${hash}.${EXT[type] ?? "img"}`;
        const file = join(dir, name);
        writeFileSync(file, Buffer.from(data, "base64") as unknown as Uint8Array, { mode: 0o660 });
        try { chownSync(file, own.uid, own.gid); } catch { /* not root */ }
        have.push(name);
      }
      return `${AGENTS_HQ}/office-${agent}/${PICTURES_DIR}/${name}`;
    });
  } catch (e) { console.log(`[pictures] ${agent}: the pictures were not saved in the office (${(e as Error).message})`); return []; }
}

/** The line after the text that tells the agent where the pictures of its message are. */
export const picturesNote = (paths: string[]) => (paths.length ? `\n\n[${paths.length > 1 ? `The ${paths.length} images of this message are` : "The image of this message is"} saved in your office: ${paths.join(", ")}]` : "");

type Part = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: string; data: string } };
/** A message's parts with its pictures saved and the note added to its text (a message without pictures comes back as it was). */
export function withSavedPictures<T extends string | Part[]>(agent: string, send: T, at = Date.now(), hq = agentsHqDir()): T {
  if (typeof send === "string") return send;
  const pics = send.flatMap((p) => (p.type === "image" ? [[p.source.media_type, p.source.data] as [string, string]] : []));
  const paths = savePictures(agent, pics, at, hq);
  if (!paths.length) return send;
  const note = picturesNote(paths), i = send.findIndex((p) => p.type === "text");
  const parts = [...send];
  if (i >= 0) parts[i] = { type: "text", text: (parts[i] as { text: string }).text + note };
  else parts.unshift({ type: "text", text: note.trim() });
  return parts as T;
}
