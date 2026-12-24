import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gaugeEnds, gaugeScale, type GaugeScale } from './gauge-scale.ts';

const ends = (value: number, given = {}, format?: string) => {
  const { min, max } = gaugeEnds(value, given, format);
  return [min, max];
};
const scale = (value: number, given = {}) => gaugeScale(value, given) as GaugeScale;

test('without ends, the scale has room for the number, whatever its size', () => {
  assert.deepEqual(ends(73), [0, 150]);
  assert.deepEqual(ends(0), [0, 100]);
  assert.deepEqual(ends(0.03), [0, 0.06]);
  assert.deepEqual(ends(1354458.59), [0, 3000000]);
  assert.deepEqual(ends(-40), [-80, 80]);
});

test('a share ends at all of it, and further when it is more than all', () => {
  assert.deepEqual(ends(0.34, {}, 'percent'), [0, 1]);
  assert.deepEqual(ends(34, {}, 'percent100'), [0, 100]);
  assert.deepEqual(ends(1.2, {}, 'percent'), [0, 2.5]);
});

test('the ends of the author stay, and the other one goes around them', () => {
  assert.deepEqual(ends(73, { min: 0, max: 50 }), [0, 50]);
  assert.deepEqual(ends(73, { min: 200 }), [200, 350]);
  assert.deepEqual(ends(73, { max: -10 }), [-160, -10]);
});

test('no colored ranges unless the author wants some', () => {
  assert.deepEqual(scale(5, { min: 0, max: 30 }).bands, []);
});

test('ranges that say nothing share the scale evenly, bad to good, and the other way round when higher is worse', () => {
  assert.deepEqual(scale(5, { min: 0, max: 30, bands: [{}, {}, {}] }).bands,
    [{ to: 10, color: '#ef8c8c' }, { to: 20, color: '#f9d45c' }, { to: 30, color: '#88bf4d' }]);
  assert.deepEqual(scale(5, { min: 0, max: 30, bands: [{}, {}], higherIsWorse: true }).bands,
    [{ to: 15, color: '#88bf4d' }, { to: 30, color: '#ef8c8c' }]);
});

test('what the author says of a range stays, and the last one goes to the end', () => {
  assert.deepEqual(scale(5, { min: 0, max: 30, bands: [{ to: 12, color: 'red' }, { color: 'green' }] }).bands,
    [{ to: 12, color: 'red' }, { to: 30, color: 'green' }]);
});

test('a range that says nothing shares the room up to the next one that does', () => {
  const to = (bands: { to?: number }[], min = 0, max = 150) => scale(5, { min, max, bands }).bands.map((band) => band.to);
  assert.deepEqual(to([{ to: 100 }, {}, {}]), [100, 125, 150]);
  assert.deepEqual(to([{}, { to: 80 }, {}]), [40, 80, 150]);
  assert.deepEqual(to([{}, {}, {}], 10000, 10030), [10010, 10020, 10030]);
});

test('a scale that cannot be drawn says why', () => {
  assert.equal(gaugeScale(5, { min: 10, max: 10 }), 'The gauge ends at 10, which is not more than its start, 10.');
  assert.equal(gaugeScale(5, { max: 100, bands: [{ to: 50 }, { to: 20 }] }),
    'The ranges of the gauge end at 50, 20: each one has to end after the one before it.');
});
