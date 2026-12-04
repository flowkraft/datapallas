import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AGENT_GROUPS, contractLines, routeLines } from './next-routes.ts';

describe('the Agora routes, against agora/routes.txt', () => {
  it('lists every route.ts but the agents\', with the methods it exports', () => {
    // given
    const written = contractLines('agora/routes.txt');

    // when
    const routes = routeLines().filter((route) => !AGENT_GROUPS.includes(route.group)).map((route) => route.line);

    // then
    assert.deepEqual(routes, written, 'The Agora\'s routes changed (+ in the code, - in contracts/agora/routes.txt). '
      + 'If the change is meant, update contracts/agora/routes.txt in the same commit.');
  });
});
