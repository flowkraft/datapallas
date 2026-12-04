// Every machine caller, against security/callers.txt: the line names the caller, the credential it holds, the roles
// it needs and where its code takes the credential, and that file says so (read as text: the callers run in other
// processes and containers, so their code is not run here).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { contractLines } from '../agora/next-routes.ts';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..', '..');

describe('the machine callers, against security/callers.txt', () => {
  for (const line of contractLines('security/callers.txt')) {
    const [caller, credential, roles, source, ...more] = line.split(' | ');

    it(`${caller}: names its credential, its roles and the file that takes the credential, which says so`, () => {
      // given
      const [file, text] = (source ?? '').split(': ');

      // then
      assert.deepEqual(more, [], `${line}: four fields, caller | credential | roles | file: text`);
      for (const [name, value] of Object.entries({ caller, credential, roles, file, text })) {
        assert.ok(value?.trim(), `${line}: no ${name}`);
      }
      assert.ok(existsSync(join(repo, file)), `${file} does not exist: update contracts/security/callers.txt. AI agents: stop here and show the owner this message; change the contract or its test only once the owner says OK (the owner, 2026-12-04).`);
      assert.ok(readFileSync(join(repo, file), 'utf8').includes(text),
        `${file} no longer has "${text}": the caller's credential moved; update contracts/security/callers.txt. AI agents: stop here and show the owner this message; change the contract or its test only once the owner says OK (the owner, 2026-12-04).`);
    });
  }
});
