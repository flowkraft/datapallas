// The code of the tests, for the Code view of the page: which lines are a test, which lines are each step of a recipe,
// and a file coloured line by line.
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

export const E2E = path.resolve(__dirname, '..');
export const REPORTING = path.resolve(E2E, '..');

/** When a file, or anything in a folder, was changed last. */
export function newestChange(at: string): number {
  const found = fs.lstatSync(at);
  if (!found.isDirectory()) return found.mtimeMs;
  return Math.max(0, ...fs.readdirSync(at).map((name) => newestChange(path.join(at, name))));
}

/** The specs that work on a running Agora alone, through its screens: they need no DataPallas of their own. */
export const CANVAS_SPECS = [
  'explore-data-use-cases',
  'explore-data-visualizations',
  'canvas-dashboard-demos',
  'canvas-dashboard-demos-low-code',
  'canvas-mechanics',
].map((name) => `${name}.spec.ts`);

/** A place in the code, its file named from the e2e folder. `to`: it is more than one line. */
export interface Place { file: string; line: number; to?: number }

/** The last line of the test that starts at `line`: the first closing bracket at the same margin. */
export function lastLineOfTest(lines: string[], line: number): number {
  const margin = /^\s*/.exec(lines[line - 1] ?? '')![0];
  const end = lines.slice(line).findIndex((text) => text.startsWith(`${margin}}`) || text.startsWith(`${margin})`));
  return end < 0 ? lines.length : line + 1 + end;
}

/** Where each step of a dashboard demo's recipe is written. */
export function placesOfRecipe({ nn, id }: { nn?: number; id: string }): Place[] {
  const file = path.join('dashboard-demos', 'recipes', `${nn === undefined ? '' : `${String(nn).padStart(2, '0')}-`}${id}.recipe.ts`);
  const source = ts.createSourceFile(file, fs.readFileSync(path.join(E2E, file), 'utf8'), ts.ScriptTarget.Latest);
  const lineAt = (position: number): number => source.getLineAndCharacterOfPosition(position).line + 1;
  let places: Place[] = [];
  const look = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node) && node.name.getText(source) === 'steps' && ts.isArrayLiteralExpression(node.initializer)) {
      places = node.initializer.elements.map((step) => ({ file, line: lineAt(step.getStart(source)), to: lineAt(step.getEnd()) }));
    } else ts.forEachChild(node, look);
  };
  look(source);
  return places;
}

/** A text as HTML, one entry per line: what spans lines (a comment, an SQL text) is coloured on each of them. */
export function colouredLines(text: string): string[] {
  const Prism = require('prismjs');
  require('prismjs/components/prism-typescript');
  const lines = [''];
  const put = (piece: string, kind: string): void => piece.split(/\r?\n/).forEach((part, index) => {
    if (index) lines.push('');
    if (!part) return;
    const html = part.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    lines[lines.length - 1] += kind ? `<i class="${kind}">${html}</i>` : html;
  });
  const walk = (tokens: any, kind: string): void => [tokens].flat().forEach((token: any) =>
    (typeof token === 'string' ? put(token, kind) : walk(token.content, token.type)));
  walk(Prism.tokenize(text, Prism.languages.typescript), '');
  return lines;
}
