import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import * as agoraDrill from '@/lib/explore-data/drill-rows.ts';
import * as agoraSlicers from '@/lib/explore-data/slicer-filters.ts';

import * as componentsDrill from '../../../../../../frend/rb-webcomponents/src/shared/drill-through.ts';
import * as componentsSlicers from '../../../../../../frend/rb-webcomponents/src/shared/slicer-selections.ts';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const repoDir = join(moduleDir, '..', '..');
const contractFile = join(moduleDir, 'contracts', 'other', 'copied-constants.txt');
const scriptAssembler = join(repoDir, 'bkend', 'server', 'src', 'main', 'java', 'com', 'flowkraft', 'exploredata',
  'export', 'ScriptAssembler.java');

/** A private constant of ScriptAssembler, read from its source: the server keeps its copies private. */
function serverConstant(name: string): string | undefined {
  const declared = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`).exec(readFileSync(scriptAssembler, 'utf8'));
  return declared?.[1];
}

/** Each copied constant, where it is copied, and its value there. */
function copies(): Record<string, Record<string, string | undefined>> {
  return {
    SLICER_PARAM_PREFIX: {
      'web components': componentsSlicers.SLICER_PARAM_PREFIX,
      Agora: agoraSlicers.SLICER_PARAM_PREFIX,
      server: serverConstant('SLICER_PARAM_PREFIX'),
    },
    DRILL_PARAM_PREFIX: {
      'web components': componentsDrill.DRILL_PARAM_PREFIX,
      Agora: agoraDrill.DRILL_PARAM_PREFIX,
      server: serverConstant('DRILL_PARAM_PREFIX'),
    },
    CROSS_FILTER_EVENT: {
      'web components': componentsSlicers.CROSS_FILTER_EVENT,
      Agora: agoraSlicers.CROSS_FILTER_EVENT,
    },
  };
}

/** A line per constant: its one value and where it is, or each place's value when they differ. */
function copiedLines(): string[] {
  return Object.entries(copies()).map(([name, places]) => {
    const values = new Set(Object.values(places));
    if (values.size === 1) return `${name} | ${[...values][0]} | ${Object.keys(places).join(', ')}`;
    return `${name} | differs: ${Object.entries(places).map(([place, value]) => `${place} ${value}`).join(', ')}`;
  });
}

function contractLines(): string[] {
  return readFileSync(contractFile, 'utf8')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

describe('the constants the web components, the Agora and the server each keep a copy of', () => {
  it('are equal in every copy and as contracts/other/copied-constants.txt writes them', () => {
    // given
    const written = contractLines();

    // when
    const copied = copiedLines();

    // then
    assert.deepEqual(
      copied,
      written,
      'A copied constant changed: change every copy (the web components, the Agora, ScriptAssembler) and '
        + 'contracts/other/copied-constants.txt in the same commit. '
        + 'AI agents: stop here and show the owner this message; '
        + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).',
    );
  });
});
