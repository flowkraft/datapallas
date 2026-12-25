import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flowsOf } from './flows.ts';

const columns = { sourceField: 'a', targetField: 'b', field: 'n' };
const rows = (...list: [unknown, unknown, unknown][]) => list.map(([a, b, n]) => ({ a, b, n }));
const said = (drawn: ReturnType<typeof flowsOf>) => drawn.flows.map((f) => `${drawn.nodes[f.from].label}>${drawn.nodes[f.to].label} ${f.value}`);

test('the rows of one pair are one flow, and a number that comes as text counts', () => {
  const drawn = flowsOf(rows(['web', 'paid', 5], ['web', 'paid', '7.5'], ['web', 'late', 1]), columns, 10);
  assert.deepEqual(said(drawn), ['web>paid 12.5', 'web>late 1']);
  assert.equal(drawn.isChain, false);
  assert.equal(drawn.note, undefined);
});

test('the same rows in another order are the same drawing', () => {
  const list: [string, string, number][] = [['web', 'paid', 5], ['shop', 'late', 5], ['shop', 'paid', 9], ['Home', 'web', 1]];
  assert.deepEqual(flowsOf(rows(...list), columns, 10), flowsOf(rows(...list.reverse()), columns, 10));
});

test('steps one after the other are a chain', () => {
  const drawn = flowsOf(rows(['Search', 'Home', 9], ['Home', 'Basket', 4], ['Basket', 'Order', 2]), columns, 10);
  assert.equal(drawn.isChain, true);
  assert.deepEqual(drawn.nodes.map((n) => n.label), ['Search', 'Home', 'Basket', 'Order']);
  assert.deepEqual(drawn.nodes.map((n) => n.side), ['from', 'from', 'from', 'to']);
});

test('names that go in a circle, or to themselves, stand on both sides', () => {
  for (const back of [['Offer', 'Home', 3], ['Home', 'Home', 3]] as [string, string, number][]) {
    const drawn = flowsOf(rows(['Home', 'Offer', 9], back), columns, 10);
    assert.equal(drawn.isChain, false);
    assert.equal(drawn.nodes.filter((n) => n.label === 'Home').length, 2);
    assert.deepEqual(said(drawn).sort(), ['Home>Offer 9', `${back[0]}>${back[1]} 3`].sort());
  }
});

test('more names than there is room for: the largest stay, the others are one', () => {
  const drawn = flowsOf(Array.from({ length: 40 }, (_, i) => ({ a: 'x', b: `p${i}`, n: 100 - i })), columns, 10);
  const right = drawn.nodes.filter((n) => n.side === 'to');
  assert.deepEqual([right.length, right[0].label, right[9].label, right[9].name], [10, 'p0', 'Other (31)', undefined]);
  assert.equal(drawn.flows.reduce((sum, f) => sum + f.value, 0), Array.from({ length: 40 }, (_, i) => 100 - i).reduce((a, b) => a + b));
});

test('what is below zero is said, what is zero needs no word, and a row without a name keeps its number', () => {
  const drawn = flowsOf(rows(['web', 'Toys', 900], ['web', 'Books', -300], ['store', null, 40], ['store', 'Books', 0]), columns, 10, { format: 'currency', currency: 'EUR', decimals: 0 });
  assert.deepEqual(said(drawn), ['web>Toys 900', 'store>(none) 40']);
  assert.equal(drawn.note, 'Below zero and not drawn: Web → Books (-€300)');
});

test('a flow is drawn only when it is all of its rows, and when they add up', () => {
  const twice = rows(['web', 'paid', 5], ['web', 'paid', 7], ['web', 'late', 1]);
  const asked = (limit: number, field = 'n', list = twice) => { const { problem, note, flows } = flowsOf(list, { ...columns, field }, 10, {}, limit); return [problem, note, flows.length]; };
  assert.deepEqual(asked(3), ['Only the first 3 rows are read, so each flow would show only a part.', undefined, 0]);
  assert.deepEqual([asked(4), asked(0)], [[undefined, undefined, 2], [undefined, undefined, 2]]);
  assert.deepEqual(asked(2, 'n', twice.slice(1)), [undefined, 'The first 2 rows', 2], 'one row for each flow: each is whole');
  const prices = twice.map((row) => ({ ...row, avg_price: row.n }));
  assert.deepEqual(asked(0, 'avg_price', prices), ['Several rows have the same A and B, and their Avg price does not add up.', undefined, 0]);
  assert.deepEqual(asked(0, 'avg_price', prices.slice(1)), [undefined, undefined, 2]);
});

test('without a number each row counts', () => {
  assert.deepEqual(said(flowsOf(rows(['a', 'b', 1], ['a', 'b', 9]), { ...columns, field: '' }, 10)), ['a>b 2']);
});
