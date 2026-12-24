// The colors of a chart: the set its author names, and what follows when a set runs out.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/chart-colors.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { colorAt, PALETTES, paletteOf, seenThrough } from './chart-colors.ts';

describe('a set of colors', () => {
  test('goes by its name; a name nobody knows is none', () => {
    assert.equal(paletteOf('warm')?.[0], '#d62728');
    assert.equal(paletteOf('neon'), undefined);
    assert.equal(paletteOf(undefined), undefined);
  });

  test('has no color twice, and none that is lost on a white or on a black page', () => {
    for (const { id, colors } of PALETTES) {
      assert.equal(new Set(colors).size, colors.length, id);
      for (const color of colors) {
        const light = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).reduce((sum, part, i) => sum + part * [0.2126, 0.7152, 0.0722][i], 0);
        assert.ok(light > 0.1 && light < 0.92, `${id} ${color} is ${light.toFixed(2)} light`);
      }
    }
  });

  test('comes again a step darker, so the ninth line is not the first one', () => {
    const colors = PALETTES[0].colors;
    assert.equal(colorAt(colors, 1), '#88bf4d');
    assert.equal(colorAt(colors, 8), '#3a72a3');
    assert.equal(new Set(Array.from({ length: 24 }, (_, i) => colorAt(colors, i))).size, 24);
    assert.equal(colorAt(['tomato'], 3), 'tomato', 'a color by its name is what it is');
  });

  test('seen through', () => {
    assert.equal(seenThrough('#509ee3', 0.5), 'rgba(80, 158, 227, 0.5)');
    assert.equal(seenThrough('rgb(1, 2, 3)', 0.2), 'rgba(1, 2, 3, 0.2)');
    assert.equal(seenThrough('rgba(1 2 3 / 0.9)', 0.2), 'rgba(1, 2, 3, 0.2)');
    assert.equal(seenThrough('oklch(0.84 0.01 252)', 0.2), 'oklch(0.84 0.01 252 / 0.2)');
    assert.equal(seenThrough('oklch(0.84 0.01 252 / 0.5)', 0.2), 'oklch(0.84 0.01 252 / 0.2)');
    assert.equal(seenThrough('tomato', 0.2), 'tomato');
  });
});
