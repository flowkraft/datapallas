import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AGENT_GROUPS, contractLines, routeLines } from '../agora/next-routes.ts';

describe('the agents\' routes in the Agora, against agents/routes.txt', () => {
  it(`lists every route.ts of ${AGENT_GROUPS.join(', ')}, with the methods it exports`, () => {
    // given
    const written = contractLines('agents/routes.txt');

    // when
    const routes = routeLines().filter((route) => AGENT_GROUPS.includes(route.group)).map((route) => route.line);

    // then
    assert.deepEqual(routes, written, 'The agents\' routes changed (+ in the code, - in contracts/agents/routes.txt). '
      + 'If the change is meant, update contracts/agents/routes.txt in the same commit.');
  });
});
