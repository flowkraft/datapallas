// The areas of the REST API and the CLI (contracts/common/areas.txt; the README's Conventions, "Areas"): every endpoint
// of rest/endpoints.txt and every command of cli/commands.txt has exactly one area, and today's misplaced ones, which a
// `move` line names, are listed in common/known-departures.json until their TODO moves them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const TEST = 'common/areas.test.ts';

interface Area { id: string; kind: string; rest: string[]; cli: string[]; useCases: string; why: string }
interface Move { api: string; pattern: string; to: string; todo: string; why: string }

const contractLines = (...path: string[]) => readFileSync(join(moduleDir, 'contracts', ...path), 'utf8').split('\n')
  .map((line) => line.trimEnd()).filter((line) => line !== '' && !line.startsWith('#'));

const patterns = (field: string, api: string) => {
  const list = field.replace(new RegExp(`^${api} `), '');
  return list === '-' ? [] : list.split(', ');
};

function areasFile(): { areas: Area[]; moves: Move[] } {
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
function callables(): { item: string; api: string; words: string[] }[] {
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
function specificity(pattern: string, api: string, words: string[]): number {
  const parts = api === 'rest' ? pattern.split('/').filter(Boolean) : pattern.split(' ');
  const wild = parts.at(-1) === '**';
  const fixed = wild ? parts.slice(0, -1) : parts;
  if (wild ? words.length <= fixed.length : words.length !== fixed.length) return -1;
  const same = fixed.every((part, at) => part === words[at] || part === '*'
    || (isVariable(part) && isVariable(words[at])));
  return same ? fixed.length : -1;
}

/** The areas whose most specific pattern matches best (one when the call has its home). */
function homes(areas: Area[], api: string, words: string[]): string[] {
  const scored = areas.map((area) => ({
    id: area.id,
    score: Math.max(-1, ...(api === 'rest' ? area.rest : area.cli).map((pattern) => specificity(pattern, api, words))),
  })).filter(({ score }) => score >= 0);
  const best = Math.max(-1, ...scored.map(({ score }) => score));
  return scored.filter(({ score }) => score === best).map(({ id }) => id);
}

/** What has no area or two, and what a `move` line names. */
function departures(): string[] {
  const { areas, moves } = areasFile();
  return callables().flatMap(({ item, api, words }) => {
    const found = homes(areas, api, words);
    const moving = moves.filter((move) => move.api === api && specificity(move.pattern, api, words) >= 0);
    if (moving.length > 0) return [item];
    return found.length === 1 ? [] : [item];
  }).sort();
}

function listed(): Record<string, string> {
  const all: Record<string, Record<string, string>> =
    JSON.parse(readFileSync(join(moduleDir, 'contracts', 'common', 'known-departures.json'), 'utf8'));
  return all[TEST] ?? {};
}

/** The rows of the README table that starts with this header line, below "## Conventions". */
function readmeTable(header: string): string[][] {
  const readme = readFileSync(join(moduleDir, 'README.md'), 'utf8');
  const lines = readme.slice(readme.indexOf('\n## Conventions')).split('\n');
  const start = lines.findIndex((line) => line.startsWith(header));
  const end = lines.findIndex((line, at) => at > start && !line.startsWith('|'));
  return lines.slice(start + 2, end).map((line) => line.split(' | ').map((cell) => cell.replace(/^\| |\s*\|$/g, '')));
}

const code = (names: string[]) => names.map((name) => `\`${name}\``).join(', ') || '-';

describe('the areas of the REST API and the CLI', () => {
  it('give every endpoint and command exactly one home, but for the misplaced ones listed', () => {
    // when
    const found = departures();

    // then
    assert.deepEqual(found, Object.keys(listed()).sort(), 'An endpoint or command has no area, two areas, or is named '
      + 'by a move line (+ found, - listed in contracts/common/known-departures.json). Give it its area in '
      + 'contracts/common/areas.txt, or list it with its reason.');
    assert.deepEqual(Object.entries(listed()).filter(([, reason]) => reason.trim() === '').map(([item]) => item), []);
  });

  it('move only what is there today, to an area or nowhere, each with its TODO and reason', () => {
    // given
    const { areas, moves } = areasFile();
    const all = callables();

    // when
    const wrong = moves.filter((move) => !all.some(({ api, words }) => api === move.api
      && specificity(move.pattern, api, words) >= 0)
      || !(move.to === 'gone' || areas.some((area) => area.id === move.to))
      || !/^TODO \d+$/.test(move.todo) || !move.why);

    // then
    assert.deepEqual(wrong, [], 'A move names nothing there today (it is done: remove the line and its departures), '
      + 'an unknown area, or lacks its TODO or reason.');
  });

  it('say for each area whether it is core or a helper, its use cases and why', () => {
    // when
    const incomplete = areasFile().areas.filter((area) => !['core', 'helper'].includes(area.kind)
      || !area.useCases || !area.why || area.rest.length + area.cli.length === 0);

    // then
    assert.deepEqual(incomplete, []);
  });

  it("are the tables of the README's Conventions", () => {
    // given
    const { areas, moves } = areasFile();

    // when
    const areaRows = areas.map((area) => [`\`${area.id}\``, area.kind, code(area.rest), code(area.cli), area.useCases,
      area.why]);
    const moveRows = moves.map((move) => [`${move.api} \`${move.pattern}\``, move.to, move.todo, move.why]);

    // then
    assert.deepEqual(areaRows, readmeTable('| Area |'), "contracts/common/areas.txt and the README's area table "
      + 'differ (+ the file, - the README): change both in the same commit.');
    assert.deepEqual(moveRows, readmeTable('| Today |'), "contracts/common/areas.txt and the README's moves differ.");
  });
});
