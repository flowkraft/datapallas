/**
 * The words a chart, a table and a pivot take in code, as the server knows them: it names a wrong one and the right one beside
 * the line somebody writes (`DslCheck.java`). Nobody keeps that list by hand. It is read here from the libraries themselves and from
 * the components, and this test says when the file is behind:
 *
 *   WRITE=1 node --experimental-strip-types --test src/shared/widget-words.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { aggregators } from '../wc/services/pivot-data.ts';
import { pivotTypes } from '../wc/services/pivot-renderers.ts';
import { CELL_FORMATS } from './cell-format.ts';
import { PALETTES } from './chart-colors.ts';
import { CHART_TYPES } from './chart-parts.ts';
import { NUMBER_FORMATS } from './number-format.ts';
import { HIGHLIGHT_COLORS } from './table-columns.ts';
import { TABLE_THEMES } from './tabulator-config.ts';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const FILE = at('../../../../bkend/server/src/main/resources/dsl/widget-words.txt');
const TABULATOR = at('../../node_modules/tabulator-tables/dist/js/tabulator_esm.js');

const HEAD = `# The words of a chart, a table and a pivot that are not setters of a DSL class: a library's own, and the lists of the components.
# One line each: its place, and what it takes: 'words', text, number, a whole number of a range (0..10), a currency, true/false, a list,
# a block, a function, or anything. A star stands for any name.
# Written from the libraries by frend/rb-webcomponents/src/shared/widget-words.test.ts (WRITE=1), never by hand.
`;

type Taken = Map<string, Set<string>>;
const words = (list: Iterable<string>) => new Set(Array.from(list, (word) => `'${word}'`));

// ── What a type of TypeScript says ──────────────────────────────────────────

const PROBE = at('./widget-words.probe.ts');
const CHARTS = ['bar', 'line', 'pie', 'polarArea', 'radar', 'scatter', 'bubble', 'boxplot'];
const PROBED = `
import type { ChartDataset, ChartOptions } from 'chart.js';
import type {} from '@sgratzl/chartjs-chart-boxplot';
import type { CellFormat } from './cell-format.ts';
import type { Highlight } from './table-columns.ts';
import type { PivotOptions, SortOrder } from '../wc/services/pivot-types.ts';
${CHARTS.map((type) => `export declare const ${type}_chart: { options: ChartOptions<'${type}'>; dataset: ChartDataset<'${type}'> };`).join('\n')}
export declare const cell: CellFormat;
export declare const column: CellFormat & { highlight: Highlight };
export declare const pivot: { options: PivotOptions; order: SortOrder };
`;
/** Blocks nobody writes in code, or that repeat the rest of the list: what is in them is not looked at. */
const CLOSED = new Set(['datasets', 'animation', 'animations', 'transitions']);

function typesRead(): Taken {
  const settings: ts.CompilerOptions = {
    moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, strict: true,
    skipLibCheck: true, noEmit: true, allowImportingTsExtensions: true, types: [],
  };
  const host = ts.createCompilerHost(settings);
  const { getSourceFile, fileExists } = host;
  host.getSourceFile = (name, version, ...rest) => (name === PROBE ? ts.createSourceFile(name, PROBED, version) : getSourceFile.call(host, name, version, ...rest));
  host.fileExists = (name) => name === PROBE || fileExists.call(host, name);
  const program = ts.createProgram([PROBE], settings, host);
  const checker = program.getTypeChecker();
  const probe = program.getSourceFile(PROBE)!;
  assert.deepEqual(program.getSemanticDiagnostics(probe).map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' ')), []);

  const taken: Taken = new Map();
  /** A picture, an element of the page: nothing a person writes. */
  const isOfThePage = (type: ts.Type) => checker.getPropertiesOfType(type).some((p) => p.declarations?.[0].getSourceFile().fileName.includes('/typescript/lib/'));
  function read(type: ts.Type, path: string, over: ts.Type[]): void {
    const takes = taken.get(path) ?? new Set<string>();
    taken.set(path, takes);
    for (const one of type.isUnion() ? type.types : [type]) {
      const { flags } = one;
      if (flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void)) continue;
      if (one.isStringLiteral()) takes.add(`'${one.value}'`);
      else if (flags & ts.TypeFlags.StringLike) takes.add('text');
      else if (flags & ts.TypeFlags.NumberLike) takes.add('number');
      else if (flags & ts.TypeFlags.BooleanLike) takes.add('true/false');
      else if (flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) takes.add('anything');
      else if (checker.isArrayLikeType(one)) takes.add('list');
      else if (one.getCallSignatures().length > 0) takes.add('function');
      else if (!isOfThePage(one)) {
        takes.add('block');
        if (!over.includes(one) && !CLOSED.has(path.split('.').pop()!)) inside(one, path, [...over, one]);
      }
    }
  }
  function inside(type: ts.Type, path: string, over: ts.Type[]): void {
    for (const property of checker.getPropertiesOfType(type)) read(checker.getTypeOfSymbol(property), `${path}.${property.name}`, over);
    const others = checker.getIndexTypeOfType(type, ts.IndexKind.String);
    if (others) read(others, `${path}.*`, over);
  }
  for (const symbol of checker.getExportsOfModule(checker.getSymbolAtLocation(probe)!)) {
    inside(checker.getTypeOfSymbol(symbol), symbol.name.endsWith('_chart') ? 'chart' : symbol.name, []);
  }
  return taken;
}

// ── What Tabulator says ─────────────────────────────────────────────────────

/** Its modules register their settings one by one, and it warns of any other. */
function tabulatorRead(): Taken {
  const source = readFileSync(TABULATOR, 'utf8');
  const registered = (how: string) => Array.from(source.matchAll(new RegExp(`${how}\\(["'](\\w+)["']`, 'g')), (m) => m[1]);
  const listed = (name: string) => {
    const from = source.indexOf(`var ${name} = {`);
    assert.notEqual(from, -1, `Tabulator has no ${name} any more`);
    return Array.from(source.slice(from, source.indexOf('\n};', from)).matchAll(/^\t["']?(\w+)["']?:/gm), (m) => m[1]);
  };
  const [formatters, sorters, editors, calculations, layouts] = ['Formatters', 'Sorters', 'Editors', 'Calculations', 'Modes'].map((what) => words(listed(`default${what}`)));
  const sides = words(['left', 'center', 'right']);
  const ONE_OF: Record<string, Set<string>> = {
    formatter: formatters, topCalcFormatter: formatters, bottomCalcFormatter: formatters, titleFormatter: formatters, sorter: sorters,
    editor: new Set([...editors, 'true/false']), headerFilter: new Set([...editors, 'true/false']), topCalc: calculations, bottomCalc: calculations,
    hozAlign: sides, headerHozAlign: sides, vertAlign: words(['top', 'middle', 'bottom']),
  };
  const taken: Taken = new Map();
  for (const word of [...listed('defaultOptions'), ...registered('registerTableOption')]) taken.set(`table.options.${word}`, new Set(['anything']));
  taken.set('table.options.layout', layouts);
  taken.set('table.column', new Set(['block']));
  for (const word of [...listed('defaultColumnOptions'), ...registered('registerColumnOption')]) taken.set(`table.column.${word}`, ONE_OF[word] ?? new Set(['anything']));
  taken.delete('table.column.title'); // a column is headed by its label
  return taken;
}

/** The lists of the components. */
const OURS: Taken = new Map([
  ['chart.type', words(CHART_TYPES)],
  ['chart.palette', words(PALETTES.map((p) => p.id))],
  ['table.options.theme', words(TABLE_THEMES)],
  ['chart.format', words(NUMBER_FORMATS)],
  ...['cell', 'column'].flatMap((of): [string, Set<string>][] => [
    [`${of}.format`, words(CELL_FORMATS)],
    [`${of}.currency`, new Set(['currency'])],
    [`${of}.decimals`, new Set(['0..10'])],
  ]),
  ['cell', new Set(['block'])],
  ['column.total', words(['sum', 'avg', 'none'])],
  ['column.highlight.color', words(Object.keys(HIGHLIGHT_COLORS))],
  ['pivot.aggregation', words(Object.keys(aggregators))],
  ['pivot.type', words(pivotTypes)],
  ['pivot.columnTitle', new Set(['text'])],
  // One value left out is a list of one.
  ['pivot.excluded', new Set(['text', 'number', 'true/false', 'list'])],
]);

test('the server knows the words the libraries and the components take', () => {
  const taken = new Map([...typesRead(), ...tabulatorRead(), ...OURS]);
  const lines = [...taken].map(([place, takes]) => `${place} | ${[...takes].sort().join(' ')}`).sort();
  const wanted = `${HEAD}\n${lines.join('\n')}\n`;
  if (process.env.WRITE) writeFileSync(FILE, wanted);
  assert.equal(readFileSync(FILE, 'utf8').replaceAll('\r\n', '\n') === wanted, true, 'the file is behind: run this test with WRITE=1');
});
