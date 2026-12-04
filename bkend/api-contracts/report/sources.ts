// What the report reads: the contract files, known-departures.json, the glossary, the areas, and the results of the
// last test run (surefire's reports for the specs, target/lane-reports/ for the TypeScript and Python lanes).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import type { Api, Contract } from './catalogue.ts';
import { moduleDir } from './folders.ts';

export const contractsDir = join(moduleDir, 'contracts');
export const repoDir = join(moduleDir, '..', '..');

const read = (file: string) => readFileSync(file, 'utf8');

/** A contract file: its header (the `#` lines) and its other lines, each with its line number. */
export interface ContractFile {
  path: string;
  header: string;
  lines: { at: number; text: string }[];
}

export function contractFile(path: string): ContractFile {
  const all = read(join(contractsDir, path)).split('\n');
  const header = all.filter((line) => line.startsWith('#')).map((line) => line.replace(/^# ?/, '')).join('\n');
  const lines = all.map((text, index) => ({ at: index + 1, text: text.trimEnd() }))
    .filter(({ text }) => text !== '' && !text.startsWith('#'));
  return { path, header, lines };
}

/** The text files of an API's contract folders (JSON files are shown by their tools), samples last. */
export function contractFiles(api: Api): string[] {
  return api.folders.flatMap((folder) => readdirSync(join(contractsDir, folder), { recursive: true, encoding: 'utf8' })
    .map((file) => `${folder}/${file.split(sep).join('/')}`)
    .filter((file) => file.endsWith('.txt') && statSync(join(contractsDir, file)).isFile())
    .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)));
}

/** The web components' data-widget tests, one per widget, each against the started server. */
export function dataWidgetContracts(): Contract[] {
  return readdirSync(join(moduleDir, 'src', 'test', 'typescript', 'web-components'))
    .filter((file) => /^rb-.*\.test\.ts$/.test(file)).sort()
    .map((file) => ({ what: `<${file.replace('.test.ts', '')}>'s behaviour`, test: `web-components/${file}`,
      level: 'started-server' }));
}

export type Departures = Record<string, Record<string, string>>;

export const departures = (): Departures => JSON.parse(read(join(contractsDir, 'common', 'known-departures.json')));

export interface Glossary {
  concepts: { concept: string; java: string[]; rest: string[]; cli: string[]; webComponent: string[];
    otherNames: Record<string, string[]> }[];
  decided: Record<string, string>;
}

export const glossary = (): Glossary => JSON.parse(read(join(contractsDir, 'common', 'glossary.json')));

/** A test's result in the last run: how many tests passed and failed, or undefined when it did not run. */
export interface Result { passed: number; failed: number }

const attribute = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? '';

function add(results: Map<string, Result>, test: string, passed: boolean): void {
  const result = results.get(test) ?? { passed: 0, failed: 0 };
  results.set(test, passed ? { ...result, passed: result.passed + 1 } : { ...result, failed: result.failed + 1 });
}

/** The specs' results: target/surefire-reports/TEST-com.flowkraft.contracts.<folder>.<Spec>.xml. */
function specResults(results: Map<string, Result>): void {
  const folder = join(moduleDir, 'target', 'surefire-reports');
  if (!existsSync(folder)) return;
  for (const file of readdirSync(folder).filter((name) => /^TEST-com\.flowkraft\.contracts\..*\.xml$/.test(name))) {
    const suite = /<testsuite\b[^>]*>/.exec(read(join(folder, file)))?.[0] ?? '';
    const [api, spec] = attribute(suite, 'name').replace('com.flowkraft.contracts.', '').split('.');
    const tests = Number(attribute(suite, 'tests'));
    const failed = Number(attribute(suite, 'failures')) + Number(attribute(suite, 'errors'));
    results.set(`${api}/${spec}`, { passed: tests - failed - Number(attribute(suite, 'skipped')), failed });
  }
}

/** The TypeScript lane's tests, or none while the lane still runs (the reporter writes the file at its end). */
function typescriptTests(file: string): { file?: string; passed: boolean }[] {
  if (!existsSync(file)) return [];
  try {
    return JSON.parse(read(file));
  } catch {
    return [];
  }
}

/** The TypeScript lane's results (src/test/lane-results.mjs). */
function typescriptResults(results: Map<string, Result>): void {
  const tests = typescriptTests(join(moduleDir, 'target', 'lane-reports', 'typescript.json'));
  const testsDir = join(moduleDir, 'src', 'test', 'typescript');
  for (const test of tests.filter((one) => one.file)) {
    add(results, relative(testsDir, test.file ?? '').split(sep).join('/'), test.passed);
  }
}

/** The Python lane's results: pytest's JUnit XML, each test's classname starting with its module. */
function pythonResults(results: Map<string, Result>): void {
  const file = join(moduleDir, 'target', 'lane-reports', 'python.xml');
  if (!existsSync(file)) return;
  for (const [, tag, body] of read(file).matchAll(/(<testcase\b[^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const module = /(\w+)\.(test_\w+)(?:\.|$)/.exec(attribute(tag, 'classname'));
    if (module && !/<skipped\b/.test(body ?? '')) {
      add(results, `${module[1]}/${module[2]}.py`, !/<(failure|error)\b/.test(body ?? ''));
    }
  }
}

export function results(): Map<string, Result> {
  const found = new Map<string, Result>();
  specResults(found);
  typescriptResults(found);
  pythonResults(found);
  return found;
}

/** A warning: what is not aligned, why, and where (a file and line, relative to the repo or the module). */
export interface Warning { api: string; what: string; why: string; where: string }

/** The API a departure belongs to: its test's folder; the areas' departures name their API (`rest ...`, `cli ...`). */
function apiOf(test: string, item: string): string {
  if (test === 'common/areas.test.ts') return item.split(' ')[0];
  return test.split('/')[0];
}

const placeOf = (item: string, test: string) => /(\S+\.\w+:\d+)/.exec(item)?.[1] ?? `the test ${test}`;

function departureWarnings(): Warning[] {
  return Object.entries(departures()).flatMap(([test, items]) => Object.entries(items)
    .map(([item, why]) => ({ api: apiOf(test, item), what: item, why, where: placeOf(item, test) })));
}

/** An endpoint whose body is a map or any object: its keys are neither documented nor checked. */
function untypedBodyWarnings(): Warning[] {
  return contractFile('rest/endpoints.txt').lines.flatMap(({ at, text }) => {
    const body = /\| body: ([^|]+) \|/.exec(text)?.[1].trim() ?? '-';
    if (!/^(Map<.*>|Object|JsonNode|Map)$/.test(body)) return [];
    return [{ api: 'rest', what: `${text.split(' | ')[0]} takes an untyped body (${body})`,
      why: 'its keys are neither documented nor checked: a typed DTO names them (Phase 3)',
      where: `bkend/api-contracts/contracts/rest/endpoints.txt:${at}` }];
  });
}

/** A CLI option named with one of the glossary's old CLI names. */
function cliOldNameWarnings(): Warning[] {
  const old = glossary().concepts.flatMap((concept) => (concept.otherNames.cli ?? [])
    .map((name) => ({ name: name.split(' ')[0], instead: concept.cli[0] ?? '', concept: concept.concept })));
  return contractFile('cli/commands.txt').lines.flatMap(({ at, text }) => {
    const [command, kind] = text.split(' | ');
    if (kind !== 'option') return [];
    const names = command.split(' ').filter((word) => word.startsWith('-')).map((word) => word.replace(/,$/, ''));
    return old.filter(({ name }) => names.includes(name)).map(({ name, instead, concept }) => ({
      api: 'cli', what: `${command} uses ${name}`,
      why: `glossary: ${instead} (${concept}); ${name} is its old name. TODO 24 renames it`,
      where: `bkend/api-contracts/contracts/cli/commands.txt:${at}`,
    }));
  });
}

export const warnings = (): Warning[] => [...departureWarnings(), ...untypedBodyWarnings(), ...cliOldNameWarnings()];
