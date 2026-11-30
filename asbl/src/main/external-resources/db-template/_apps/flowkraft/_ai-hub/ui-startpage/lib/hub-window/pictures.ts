/*
 * Pictures for the Agora window's chat box and the chat pages (/chat2db, /chat2mnemo) (paste, drop, the gallery button): shrunk to 1600 px
 * at most as JPEG (a phone photo is several MB), at most 4 with a message. The hub sends them with the message; the window's are also saved
 * in the agent's office (from-user/, src/services/letta-code/pictures.ts).
 */
export const MAX_PICTURES = 4;
export const MAX_SIDE = 1600;
export const JPEG_QUALITY = 0.82;

/** The size a picture is drawn at: its longer side at most `max`, never bigger than it is. */
export function fitWithin(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** The pictures waiting plus the new ones, at most MAX_PICTURES: `dropped` says how many did not fit. */
export function addPictures(waiting: string[], added: string[]): { pictures: string[]; dropped: number } {
  const room = Math.max(0, MAX_PICTURES - waiting.length);
  return { pictures: [...waiting, ...added.slice(0, room)], dropped: Math.max(0, added.length - room) };
}

/** A user message's content: the text alone, or with pictures the text first and then one image_url part each (the OpenAI shape the hub
 *  reads: openaiHandler.ts newestUserMessage). */
export function userContent(text: string, pictures: string[]): string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[] {
  return pictures.length ? [{ type: "text", text }, ...pictures.map((url) => ({ type: "image_url" as const, image_url: { url } }))] : text;
}

/** A picture as a JPEG data: URL, shrunk (in the browser: createImageBitmap and a canvas; on white, as a JPEG has no transparency). */
export async function shrinkPicture(file: Blob): Promise<string> {
  return shrinkImage(await createImageBitmap(file));
}

/** A picture already read (a file's, a screenshot's: tabShot.ts) as a JPEG data: URL, shrunk; the bitmap is closed. */
export function shrinkImage(bmp: ImageBitmap): string {
  const { width, height } = fitWithin(bmp.width, bmp.height);
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  const g = c.getContext("2d");
  if (!g) throw new Error("no canvas");
  g.fillStyle = "#fff"; g.fillRect(0, 0, width, height);
  g.drawImage(bmp, 0, 0, width, height);
  bmp.close?.();
  return c.toDataURL("image/jpeg", JPEG_QUALITY);
}

/** The image files among `files`, shrunk, at most `max` (a picture that cannot be read is skipped). */
export async function picturesFrom(files: Iterable<File>, max = MAX_PICTURES): Promise<string[]> {
  const out: string[] = [];
  for (const f of Array.from(files).filter((x) => x.type.startsWith("image/")).slice(0, max)) {
    try { out.push(await shrinkPicture(f)); } catch { /* not a readable picture */ }
  }
  return out;
}
