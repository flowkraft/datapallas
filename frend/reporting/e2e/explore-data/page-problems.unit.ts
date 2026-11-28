// Fast checks of the errors the "looking at" block says (pageProblems.ts: what DevTools shows in red, counted, a few) and where the block
// says them (lookingAt.ts). No app, no server, no browser. Named *.unit.ts so the sets (*.spec.ts) never pick it up; run it alone:
//   cd frend/reporting && E2E_SPEC='page-problems\.unit\.ts' npx playwright test --config e2e/playwright.config.ts
import { test, expect } from '@playwright/test';

import { MAX_SAID, ProblemLog, addressOf, consoleText, requestText } from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/ui-startpage/lib/hub-window/pageProblems';
import { lookingAt } from '../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub/ui-startpage/lib/hub-window/lookingAt';

const HEAD = "Errors on this page since it opened (the browser's console and network):";
const here = 'https://hub.example/explore-data/c1';

test('the same error again is counted, not repeated; a page without errors says nothing', () => {
  const log = new ProblemLog();
  expect(log.lines('/explore-data/c1')).toEqual([]);
  log.add('/explore-data/c1', 'console error: TypeError: x is undefined');
  log.add('/explore-data/c1', 'console error:   TypeError: x\n is undefined'); // the same words
  log.add('/explore-data/c1', 'request failed: GET /api/dp/explorations/c1 -> 500 Internal Server Error');
  expect(log.lines('/explore-data/c1')).toEqual([
    HEAD,
    '- console error: TypeError: x is undefined (x2)',
    '- request failed: GET /api/dp/explorations/c1 -> 500 Internal Server Error',
  ]);
});

test('a few kinds are said, then how many more; long words are cut', () => {
  const log = new ProblemLog();
  for (let i = 0; i < MAX_SAID + 3; i++) log.add('/p', `console error: error number ${i} ${'y'.repeat(300)}`);
  const lines = log.lines('/p');
  expect(lines.length).toBe(1 + MAX_SAID + 1);
  expect(lines[lines.length - 1]).toBe('- and 3 more kinds of error');
  expect(lines[1].length).toBeLessThanOrEqual(2 + 200 + 1);
});

test('another page starts afresh, and says nothing of the page before', () => {
  const log = new ProblemLog();
  log.add('/explore-data/c1', 'console error: boom');
  expect(log.lines('/explore-data')).toEqual([]);
  log.entered('/explore-data');
  log.entered('/explore-data/c1'); // back again: the old errors are gone
  expect(log.lines('/explore-data/c1')).toEqual([]);
  log.add('/explore-data/c2', 'console error: one');
  log.entered('/explore-data/c2'); // the app says the page a moment after its first error: kept
  expect(log.lines('/explore-data/c2')).toEqual([HEAD, '- console error: one']);
});

test('console words as the Console prints them', () => {
  expect(consoleText(['%s failed: %o', 'Load', { code: 7 }])).toBe('Load failed: {"code":7}');
  expect(consoleText(['%cstyled', 'color: red', 'tail'])).toBe('styled tail');
  expect(consoleText([new TypeError('bad'), 'and', 3])).toBe('TypeError: bad and 3');
  expect(consoleText(['%s and %s', 'one'])).toBe('one and %s');
});

test('requests are named by method and path, never their query', () => {
  expect(addressOf('/api/dp/x?key=secret', here)).toBe('/api/dp/x');
  expect(addressOf('http://localhost:9090/rb-webcomponents/rb-webcomponents.umd.js', here)).toBe('http://localhost:9090/rb-webcomponents/rb-webcomponents.umd.js');
  expect(requestText('post', '/api/chat?x=1', here, 502, 'Bad Gateway')).toBe('request failed: POST /api/chat -> 502 Bad Gateway');
  expect(requestText('GET', 'http://localhost:9090/a', here)).toBe('request failed: GET http://localhost:9090/a -> no answer (network error)');
});

test('the block says the errors after the page', () => {
  expect(lookingAt({ page: { path: '/explore-data/c1', about: 'The canvas: "x"', problems: [HEAD, '- console error: boom'] } }))
    .toBe(`Looking at: the page /explore-data/c1\nThe canvas: "x"\n${HEAD}\n- console error: boom`);
  expect(lookingAt({ page: { path: '/explore-data/c1' } })).toBe('Looking at: the page /explore-data/c1');
});
