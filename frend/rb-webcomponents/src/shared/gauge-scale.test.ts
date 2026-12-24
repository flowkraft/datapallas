import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gaugeScale, type GaugeScale } from './gauge-scale.ts';

const ends = (value: number, given = {}) => {
  const { min, max } = gaugeScale(value, given) as GaugeScale;
  return [min, max];
};

test('without ends, the scale has room for the number', () => {
  assert.deepEqual(ends(73), [0, 100]);
  assert.deepEqual(ends(0.73), [0, 100]);
  assert.deepEqual(ends(1354458.59), [0, 3000000]);
  assert.deepEqual(ends(-40), [-80, 100]);
});

test('the ends of the author stay, and the other one goes around them', () => {
  assert.deepEqual(ends(73, { min: 0, max: 50 }), [0, 50]);
  assert.deepEqual(ends(73, { min: 200 }), [200, 400]);
});

test('the bands of the author stay, the default ones share the scale in equal parts', () => {
  assert.deepEqual((gaugeScale(5, { min: 0, max: 30 }) as GaugeScale).bands.map((b) => b.to), [10, 20, 30]);
  assert.deepEqual((gaugeScale(5, { min: -30, max: 30 }) as GaugeScale).bands.map((b) => b.to), [-10, 10, 30]);
  const bands = [{ to: 12, color: 'red' }, { to: 30, color: 'green' }];
  assert.deepEqual((gaugeScale(5, { min: 0, max: 30, bands }) as GaugeScale).bands, bands);
});

test('a scale that cannot be drawn says why', () => {
  assert.equal(gaugeScale(5, { min: 10, max: 10 }), 'The gauge ends at 10, which is not more than its start, 10.');
  assert.equal(gaugeScale(5, { max: 100, bands: [{ to: 50, color: 'red' }, { to: 20, color: 'green' }] }),
    'The bands of the gauge end at 50, 20: each one has to end after the one before it.');
});
