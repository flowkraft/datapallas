import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { startedServer } from './server.ts';

describe('the started DataPallas server, as the TypeScript tests reach it', () => {
  it('answers on the address target/contract-server.json gives', async () => {
    // given
    const { baseUrl } = startedServer();

    // when
    const answer = await fetch(`${baseUrl}/api/auth/me`);

    // then
    assert.equal(answer.status, 200);
  });
});
