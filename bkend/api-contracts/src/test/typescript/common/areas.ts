// The areas of the REST API and the CLI (contracts/common/areas.txt): its areas and moves, today's endpoints and
// commands, and the area each belongs to. common/areas.test.ts checks them; the contracts report shows them.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

export interface Area { id: string; kind: string; rest: string[]; cli: string[]; useCases: string; why: string }
export interface Move { api: string; pattern: string; to: string; todo: string; why: string }
export interface Callable { item: string; api: string; words: string[] }

const contractLines = (...path: string[]) => readFileSync(join(moduleDir, 'contracts', ...path), 'utf8').split('\n')
  .map((line) => line.trimEnd()).filter((line) => line !== '' && !line.startsWith('#'));

const patterns = (field: string, api: string) => {
  const list = field.replace(new RegExp(`^${api} `), '');
  return list === '-' ? [] : list.split(', ');
};

export function areasFile(): { areas: Area[]; moves: Move[] } {
  const lines = contractLines('common', 'areas.txt').map((line) => line.split(' | '));
  const areas = lines.filter(([head]) => head.startsWith('area ')).map(([head, kind, rest, cli, useCases, why]) => ({
    id: head.replace('area ', ''), kind, rest: patterns(rest, 'rest'), cli: patterns(cli, 'cli'), useCases, why,
  }));
  const moves = lines.filter(([head]) => head.startsWith('move ')).map(([head, todo, why]) => {
    const [, api, pattern, to] = /^move (rest|cli) (.+) -> (\S+)$/.exec(head) ?? [];
    return { api, pattern, to, todo, why };
  });
  return { areas, moves };
}

/** Today's endpoints (`rest GET /api/jobs`) and commands below the program (`cli job burst`), each once. */
export function callables(): Callable[] {
  const endpoints = contractLines('rest', 'endpoints.txt').map((line) => line.split(' | ')[0])
    .map((call) => ({ item: `rest ${call}`, api: 'rest', words: call.split(' ')[1].split('/').filter(Boolean) }));
  const commands = contractLines('cli', 'commands.txt').filter((line) => line.endsWith('| command'))
    .map((line) => line.split(' | ')[0].split(' ').slice(1))
    .filter((words) => words.length > 0)
    .map((words) => ({ item: `cli ${words.join(' ')}`, api: 'cli', words }));
  const all = [...endpoints, ...commands];
  return all.filter((one, at) => all.findIndex((other) => other.item === one.item) === at);
}

const isVariable = (word: string) => /^\{.+\}$/.test(word);

/** How specific a pattern matching these words is (its segments other than **), or -1 when it does not match. */
export function specificity(pattern: string, api: string, words: string[]): number {
  const parts = api === 'rest' ? pattern.split('/').filter(Boolean) : pattern.split(' ');
  const wild = parts.at(-1) === '**';
  const fixed = wild ? parts.slice(0, -1) : parts;
  if (wild ? words.length <= fixed.length : words.length !== fixed.length) return -1;
  const same = fixed.every((part, at) => part === words[at] || part === '*'
    || (isVariable(part) && isVariable(words[at])));
  return same ? fixed.length : -1;
}

/** The areas whose most specific pattern matches best (one when the call has its home). */
export function homes(areas: Area[], api: string, words: string[]): string[] {
  const scored = areas.map((area) => ({
    id: area.id,
    score: Math.max(-1, ...(api === 'rest' ? area.rest : area.cli).map((pattern) => specificity(pattern, api, words))),
  })).filter(({ score }) => score >= 0);
  const best = Math.max(-1, ...scored.map(({ score }) => score));
  return scored.filter(({ score }) => score === best).map(({ id }) => id);
}

/** The move lines that name a call. */
export const movesOf = (moves: Move[], { api, words }: Callable) =>
  moves.filter((move) => move.api === api && specificity(move.pattern, api, words) >= 0);
