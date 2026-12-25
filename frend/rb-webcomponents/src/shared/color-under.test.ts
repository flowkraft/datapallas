//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/color-under.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { onThemeChange } from './color-under.ts';

const moment = () => new Promise<void>((done) => setImmediate(done));

test('a page that fades from one theme to the next is read when it has its new colors, and not after it was let go', async () => {
  const g = globalThis as Record<string, unknown>;
  const saved = { MutationObserver: g.MutationObserver, requestAnimationFrame: g.requestAnimationFrame, document: g.document };
  let changes = () => {}, isWatched = true;
  let running: object[] = [];
  Object.assign(g, {
    MutationObserver: class { constructor(then: () => void) { changes = then; } observe() {} disconnect() { isWatched = false; } },
    requestAnimationFrame: (then: () => void) => setImmediate(then),
    document: { documentElement: {}, body: {}, getAnimations: () => running },
  });
  try {
    let read = 0;
    const stop = onThemeChange(() => { read++; });
    changes(); await moment(); await moment();
    assert.equal(read, 1, 'nothing fades');

    let faded = () => {}, broken = () => {};
    // Something that turns for ever is no fading.
    running = [{ animationName: 'spin', finished: new Promise(() => {}) },
      { transitionProperty: 'color', finished: new Promise<void>((done) => { faded = done; }) }, { transitionProperty: 'width', finished: new Promise((_, no) => { broken = () => no(new Error('taken back')); }) }];
    changes(); await moment(); await moment();
    broken(); await moment();
    assert.equal(read, 1);
    faded(); await moment();
    assert.equal(read, 2);

    changes(); stop(); await moment(); await moment();
    assert.deepEqual([read, isWatched], [2, false]);
  } finally { Object.assign(g, saved); }
});
