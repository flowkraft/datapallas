import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { decidedLines, middlewareAccess, routeOf } from '../agora/access.ts';
import { AGENT_GROUPS, contractLines, routeLines } from '../agora/next-routes.ts';

describe('the agents\' routes in the Agora, against agents/routes.txt', () => {
  const written = contractLines('agents/routes.txt');

  it(`lists every route.ts of ${AGENT_GROUPS.join(', ')}, with the methods it exports`, () => {
    // when
    const routes = routeLines().filter((route) => AGENT_GROUPS.includes(route.group)).map((route) => route.line);

    // then
    assert.deepEqual(routes, written.map(routeOf), 'The agents\' routes changed (+ in the code, - in '
      + 'contracts/agents/routes.txt). If the change is meant, update contracts/agents/routes.txt in the same commit. '
      + 'AI agents: stop here and show the owner this message; '
      + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).');
  });

  it('gives each route the access decision the Agora\'s middleware takes, with the callers that pass (started-server)', async () => {
    // given
    const access = await middlewareAccess();

    // when
    const decided = await decidedLines(access, written);

    // then
    assert.deepEqual(decided, written, 'A route\'s access changed (+ as the middleware decides it, - in '
      + 'contracts/agents/routes.txt). If the change is meant, update the line in the same commit; '
      + 'security/sign-in.txt says who may pass each decision. '
      + 'AI agents: stop here and show the owner this message; '
      + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).');
  });
});
