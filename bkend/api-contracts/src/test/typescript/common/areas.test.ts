// The areas of the REST API and the CLI (contracts/common/areas.txt; the README's Conventions, "Areas"): every endpoint
// of rest/endpoints.txt and every command of cli/commands.txt has exactly one area, and today's misplaced ones, which a
// `move` line names, are listed in common/known-departures.json until their TODO moves them; every command the CLI runs
// is paired with its REST counterpart, or none and why.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { areasFile, callables, homes, movesOf, runnableCommands, specificity } from './areas.ts';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const TEST = 'common/areas.test.ts';

/** What has no area or two, and what a `move` line names. */
function departures(): string[] {
  const { areas, moves } = areasFile();
  return callables().filter((call) => movesOf(moves, call).length > 0 || homes(areas, call.api, call.words).length !== 1)
    .map(({ item }) => item).sort();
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

  it('pair every command the CLI runs, once, with an endpoint there today or none, each with why', () => {
    // given
    const { pairs } = areasFile();
    const commands = runnableCommands();
    const endpoints = callables().filter(({ api }) => api === 'rest').map(({ item }) => item.replace(/^rest /, ''));

    // when
    const unpaired = commands.filter((command) => pairs.filter((pair) => pair.command === command).length !== 1);
    const wrong = pairs.filter((pair) => !commands.includes(pair.command)
      || !(pair.rest === '-' || endpoints.includes(pair.rest)) || pair.why.trim() === '');

    // then
    assert.deepEqual(unpaired, [], 'A command the CLI runs has no pair line in contracts/common/areas.txt, or two.');
    assert.deepEqual(wrong, [], 'A pair names a command the CLI does not run, an endpoint not in rest/endpoints.txt, '
      + 'or lacks its why.');
  });

  it("are the tables of the README's Conventions", () => {
    // given
    const { areas, moves, pairs } = areasFile();

    // when
    const areaRows = areas.map((area) => [`\`${area.id}\``, area.kind, code(area.rest), code(area.cli), area.useCases,
      area.why]);
    const moveRows = moves.map((move) => [`${move.api} \`${move.pattern}\``, move.to, move.todo, move.why]);

    // then
    assert.deepEqual(areaRows, readmeTable('| Area |'), "contracts/common/areas.txt and the README's area table "
      + 'differ (+ the file, - the README): change both in the same commit. '
      + 'AI agents: stop here and show the owner this message; '
      + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).');
    assert.deepEqual(moveRows, readmeTable('| Today |'), "contracts/common/areas.txt and the README's moves differ.");
    assert.deepEqual(pairs.map((pair) => [`\`${pair.command}\``, pair.rest === '-' ? '-' : `\`${pair.rest}\``, pair.why]),
      readmeTable('| CLI | REST |'), "contracts/common/areas.txt and the README's CLI <-> REST pairs differ.");
  });
});
