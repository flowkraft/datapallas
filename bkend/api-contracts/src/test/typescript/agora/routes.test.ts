import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { decidedLines, middlewareAccess, routeOf } from './access.ts';
import { AGENT_GROUPS, contractLines, routeLines } from './next-routes.ts';

describe('the Agora routes, against agora/routes.txt', () => {
  const written = contractLines('agora/routes.txt');

  it('lists every route.ts but the agents\', with the methods it exports', () => {
    // when
    const routes = routeLines().filter((route) => !AGENT_GROUPS.includes(route.group)).map((route) => route.line);

    // then
    assert.deepEqual(routes, written.map(routeOf), 'The Agora\'s routes changed (+ in the code, - in '
      + 'contracts/agora/routes.txt). If the change is meant, update contracts/agora/routes.txt in the same commit. '
      + 'AI agents: stop here and show the owner this message; '
      + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).');
  });

  it('gives each route the access decision its middleware takes, with the callers that pass (started-server)', async () => {
    // given
    const access = await middlewareAccess();

    // when
    const decided = await decidedLines(access, written);

    // then
    assert.deepEqual(decided, written, 'A route\'s access changed (+ as the middleware decides it, - in '
      + 'contracts/agora/routes.txt). If the change is meant, update the line in the same commit; '
      + 'security/sign-in.txt says who may pass each decision. '
      + 'AI agents: stop here and show the owner this message; '
      + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).');
  });
});
