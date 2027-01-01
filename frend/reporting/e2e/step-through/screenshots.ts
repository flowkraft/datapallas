// The screenshots a person takes while they go through a test. An execution has a folder of its own, made with its first
// screenshot: the pictures as they were taken, and shots.json, which says what each one is; screenshots.html shows it at
// /shots/<execution>/. It is output of that execution like any other: gone when the next one starts.
//
// With "Take Screenshots" on, the recorder of the website's tours (../helpers/dashboard-demos/tour-shots.ts) leaves its own in tours/ of the
// same folder. They are for this page alone: the website takes its tours from the e2e run of a release, and from nowhere else.
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { PNG } = require('playwright-core/lib/utilsBundle');

/**
 * `number`: its place among all that were taken; a removed one leaves a gap, its number is not used again. `what`: the whole
 * screen, or the id of the element. `step`: where the test was. `at`: when, as an ISO time.
 */
export interface Shot { number: number; file: string; what: string; step: string; at: string; width: number; height: number }

const OUTPUT = path.join(os.tmpdir(), 'step-through-output');
let taken = 0;

const slug = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48).replace(/^-+|-+$/g, '');

/** An execution starts: what the last one left goes, and it gets a folder: "2026-12-24-17-40-35-d1-sales-executive-overview". */
export function newExecution(title: string): string {
  fs.rmSync(OUTPUT, { recursive: true, force: true });
  taken = 0;
  return `${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}-${slug(title)}`;
}

/** What the recorder takes for the results of an e2e run: it puts its tours beside them. Nothing else is written there. */
export const filmOf = (execution: string): string => path.join(OUTPUT, execution, 'playwright.json');

/** One element is cut out of the picture of the whole screen, so it is exactly what is seen. */
function cutOut(whole: Buffer, { x, y, w, h }: { x: number; y: number; w: number; h: number }): Buffer {
  const from = PNG.sync.read(whole);
  const to = new PNG({ width: Math.min(w, from.width - x), height: Math.min(h, from.height - y) });
  PNG.bitblt(from, to, x, y, to.width, to.height, 0, 0);
  return PNG.sync.write(to);
}

/** Writes a screenshot down, after the ones that are there. `name`: what its file is called. */
export function keepShot(
  execution: string, title: string, before: Shot[], { name, what, step, rect, data }: { name: string; what: string; step: string; rect?: any; data: string },
): Shot {
  const folder = path.join(OUTPUT, execution);
  const whole = Buffer.from(data, 'base64');
  const png = rect ? cutOut(whole, rect) : whole;
  const number = ++taken;
  const shot: Shot = {
    number, file: `${String(number).padStart(3, '0')}-${slug(name)}.png`, what, step, at: new Date().toISOString(),
    width: png.readUInt32BE(16), height: png.readUInt32BE(20), // where a PNG says its size
  };
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, shot.file), png);
  noteDown(execution, title, [...before, shot]);
  return shot;
}

const noteDown = (execution: string, title: string, shots: Shot[]): void =>
  fs.writeFileSync(path.join(OUTPUT, execution, 'shots.json'), JSON.stringify({ title, shots }));

/** Deletes a screenshot the person does not want, and returns the ones that are left. */
export function dropShot(execution: string, title: string, shots: Shot[], file: string): Shot[] {
  const left = shots.filter((s) => s.file !== file);
  if (left.length === shots.length) return shots;
  fs.rmSync(path.join(OUTPUT, execution, file), { force: true });
  noteDown(execution, title, left);
  return left;
}

/** Answers /shots/<execution>/ and what that page loads from there. */
export function serveShots(address: string, res: http.ServerResponse): void {
  const [, execution, file] = /^\/shots\/([\w-]+)\/((?:tours\/[\w-]+\/)?\w[\w.-]*)?$/.exec(address) ?? [];
  const at = file ? path.join(OUTPUT, execution, file) : path.join(__dirname, 'screenshots.html');
  if (!execution || !fs.existsSync(at)) return void res.writeHead(404).end('There is no such screenshot.');
  const type = { '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.html': 'text/html; charset=utf-8' }[path.extname(at)] ?? 'text/plain';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': type.startsWith('image/') ? 'private, max-age=86400' : 'no-store' });
  fs.createReadStream(at).pipe(res);
}
