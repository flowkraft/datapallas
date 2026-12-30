#!/usr/bin/env node
/**
 * Turns a dashboard's HTML into a tour-enabled one: puts the "Take the Tour" button (<rb-dashboard-tour>)
 * on top of the page. The dashboard is left exactly as it was otherwise - nothing in the product's
 * own files changes, so a dashboard published from its canvas keeps its tests, and any copy of it
 * (a demo, a website) can be given a tour.
 *
 *   node scripts/tour-patch.mjs <dashboard.html> [more.html ...] [options]
 *   npm run custom:tour-patch -- <dashboard.html> --out <patched.html>        (inside frend/reporting)
 *
 *   --out <file>      write the patched page here (one input only)
 *   --out-dir <dir>   write each patched page here under its own name
 *   --in-place        overwrite the input
 *   (none of these)   print the patched page on stdout
 *   --label <text>    the button's words (default "Take the Tour")
 *   --into <id>       the element to put the button in (default pageBar, the page's top bar)
 *   --build-tour <url>  a second button beside it, "Show Me How To Build It": a website that frames the page is
 *                     told (dp-demo-build-tour) and shows that tour; on the page alone the button opens <url>
 *   --check           change nothing; exit 1 if a page could not be patched
 *
 * Where the button goes, in this order:
 *   1. first inside the element with the id `--into` (the page bar a dashboard with a cube tile has);
 *   2. else in a bar of its own, just above the parameter bar, or above the grid if there is none;
 *   3. else in a bar of its own, first thing inside the page's root (`rb-dashboard-root`), for a page laid
 *      out by hand.
 * A page that already has a button is not given it twice, and a page with no place for it is an error
 * (exit 1) - never a page that silently lacks the button.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const TAG = 'rb-dashboard-tour';
const BUILD_TOUR = 'btnShowBuildTour';

/** The attribute text for a label: only the button's words, so quotes and markup are made harmless. */
function attr(text) {
  return String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Puts "Show Me How To Build It" beside the tour button. */
function withBuildTour(html, url) {
  const side = ' style="margin-right:auto"';
  return html.replace(new RegExp(`<${TAG}\\b([^>]*)></${TAG}>`), (_, attributes) => `<div class="tour-buttons"${attributes.includes(side) ? side : ''}>
        <style>
          .tour-buttons { display: flex; flex-wrap: wrap; gap: 14px; margin-bottom: 8px; }
          #${BUILD_TOUR} {
            display: inline-flex; align-items: center; gap: 12px; padding: 14px 24px 14px 26px; border-radius: 999px;
            color: #ecd9a6; font: 18px/1.1 Georgia, 'Times New Roman', serif; letter-spacing: 0.02em; text-decoration: none; white-space: nowrap;
            background: linear-gradient(105deg, transparent 46%, rgba(236, 217, 166, 0.4) 50%, transparent 54%) 100% 0 / 300% 100% no-repeat, linear-gradient(#1c3039, #101c22);
            box-shadow: inset 0 0 0 1px #d4b56f, inset 0 0 0 4px #14242b, inset 0 0 0 5px rgba(212, 181, 111, 0.45), 0 6px 22px rgba(0, 0, 0, 0.22), 0 0 26px rgba(212, 181, 111, 0.22);
            animation: build-tour-gleam 7s ease-in-out 1.8s infinite; transition: transform 0.2s, filter 0.2s;
          }
          #${BUILD_TOUR} svg { width: 20px; height: 20px; transition: transform 0.2s; }
          #${BUILD_TOUR}:hover { transform: translateY(-1px); filter: brightness(1.12); animation: none; }
          #${BUILD_TOUR}:hover svg { transform: translateX(4px); }
          @keyframes build-tour-gleam { 35%, to { background-position: 0 0, 0 0; } }
          @media (prefers-reduced-motion: reduce) { #${BUILD_TOUR} { animation: none; } }
        </style>
        <${TAG}${attributes.replace(side, '')}></${TAG}>
        <a id="${BUILD_TOUR}" href="${attr(url)}" target="_blank" rel="noopener"
           onclick="if (parent !== window) { parent.postMessage({ type: 'dp-demo-build-tour' }, '*'); return false; }">
          Show Me How To Build It
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h18M15 6l6 6-6 6" /></svg>
        </a>
      </div>`);
}

/**
 * @param {string} html the dashboard page
 * @param {{ label?: string, into?: string, buildTour?: string }} [options]
 * @returns {{ html: string, changed: boolean, where: 'already' | 'beside' | 'bar' | 'own-bar' | 'root' }}
 * @throws when the page has no place for the button
 */
export function patchTour(html, options = {}) {
  const result = withTour(html, options);
  if (!options.buildTour || result.html.includes(`id="${BUILD_TOUR}"`)) return result;
  return { html: withBuildTour(result.html, options.buildTour), changed: true, where: result.changed ? result.where : 'beside' };
}

function withTour(html, options) {
  const label = options.label ?? 'Take the Tour';
  const into = options.into ?? 'pageBar';
  if (html.includes('<' + TAG)) return { html, changed: false, where: 'already' };

  const labelAttr = label === 'Take the Tour' ? '' : ` label="${attr(label)}"`;

  // 1. The page's own bar: the button goes first, on the left; the bar's other items stay on the right.
  const idEsc = into.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const bar = new RegExp(`<([a-zA-Z][\\w-]*)\\b[^>]*\\bid="${idEsc}"[^>]*>`).exec(html);
  if (bar) {
    const at = bar.index + bar[0].length;
    const tag = `\n      <${TAG}${labelAttr} style="margin-right:auto"></${TAG}>`;
    return { html: html.slice(0, at) + tag + html.slice(at), changed: true, where: 'bar' };
  }

  // 2 and 3. A bar of its own. It has the page bar's class, so it is left out of a printout like the bar is,
  // and the style it needs written on it, for a page that has no such class of its own.
  const own =
    `<div class="rb-page-bar" id="tourBar" style="display:flex;justify-content:flex-start;margin-bottom:12px">\n` +
    `      <${TAG}${labelAttr}></${TAG}>\n` +
    `    </div>\n`;
  const above = /<div\b[^>]*\bid="parameterBarContainer"|<div\b[^>]*\bclass="[^"]*\bdashboard-grid\b/.exec(html);
  if (above) {
    return { html: html.slice(0, above.index) + '    ' + own + html.slice(above.index), changed: true, where: 'own-bar' };
  }
  const root = /<div\b[^>]*\bclass="[^"]*\brb-dashboard-root\b[^"]*"[^>]*>/.exec(html);
  if (root) {
    const at = root.index + root[0].length;
    return { html: html.slice(0, at) + '\n    ' + own + html.slice(at), changed: true, where: 'root' };
  }

  throw new Error(`no place for the tour button: no element with id="${into}", no parameter bar, no dashboard grid and no rb-dashboard-root`);
}

function parseArgs(argv) {
  const o = { inputs: [], out: '', outDir: '', inPlace: false, check: false, label: undefined, into: undefined, buildTour: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--out') o.out = value();
    else if (a === '--out-dir') o.outDir = value();
    else if (a === '--in-place') o.inPlace = true;
    else if (a === '--check') o.check = true;
    else if (a === '--label') o.label = value();
    else if (a === '--into') o.into = value();
    else if (a === '--build-tour') o.buildTour = value();
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else o.inputs.push(a);
  }
  return o;
}

function main() {
  let o;
  try {
    o = parseArgs(process.argv.slice(2));
    if (o.inputs.length === 0) throw new Error('give the dashboard html to patch (see the top of this file)');
    if (o.out && o.inputs.length > 1) throw new Error('--out takes one input; use --out-dir for several');
  } catch (e) {
    console.error(`tour-patch: ${e.message}`);
    process.exit(2);
  }
  let failed = 0;
  for (const input of o.inputs) {
    try {
      const result = patchTour(readFileSync(input, 'utf8'), { label: o.label, into: o.into, buildTour: o.buildTour });
      if (o.check) {
        console.error(`${input}: ok (${result.where})`);
        continue;
      }
      if (o.out) writeFileSync(o.out, result.html);
      else if (o.outDir) {
        mkdirSync(o.outDir, { recursive: true });
        writeFileSync(join(o.outDir, basename(input)), result.html);
      } else if (o.inPlace) writeFileSync(input, result.html);
      else process.stdout.write(result.html);
      console.error(`${input}: ${result.changed ? 'patched (' + result.where + ')' : 'already has the tour button'}`);
    } catch (e) {
      failed++;
      console.error(`${input}: ${e.message}`);
    }
  }
  process.exit(failed > 0 ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
