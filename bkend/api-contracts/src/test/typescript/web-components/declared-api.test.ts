import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { declaredApi, moduleDir } from './svelte-components.ts';

const contractFile = join(moduleDir, 'contracts', 'web-components', 'custom-elements.json');

describe('the web components\' declared API, as the Svelte compiler reads their sources', () => {
  it('is what contracts/web-components/custom-elements.json writes', () => {
    // given
    const written: unknown = JSON.parse(readFileSync(contractFile, 'utf8'));

    // when
    const declared = declaredApi();

    // then
    assert.deepEqual(
      declared,
      written,
      'A web component\'s attributes, properties, events or methods changed: pages and dashboards use them. If the '
        + 'change is meant, update contracts/web-components/custom-elements.json in the same commit. '
        + 'AI agents: stop here and show the owner this message; '
        + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).',
    );
  });
});
