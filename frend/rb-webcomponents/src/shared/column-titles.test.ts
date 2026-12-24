// A published table heads the columns it made from its data the way a reader writes them.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/column-titles.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { readerTitle } from './column-titles.ts';

describe('the header of a column named by a query', () => {
  test('words joined by _ become words, the first one capitalised', () => {
    assert.equal(readerTitle('revenue_this_year'), 'Revenue this year');
    assert.equal(readerTitle('first_order_value'), 'First order value');
    assert.equal(readerTitle('product'), 'Product');
  });

  test('the short words a reader writes otherwise', () => {
    assert.equal(readerTitle('growth_pct'), 'Growth %');
    assert.equal(readerTitle('customer_id'), 'Customer ID');
    assert.equal(readerTitle('sku'), 'SKU');
  });

  test('a sum is called after what it adds up, the other summaries say what they are', () => {
    assert.equal(readerTitle('total_amount_sum'), 'Total amount');
    assert.equal(readerTitle('rating_avg'), 'Average rating');
    assert.equal(readerTitle('unit_cost_max'), 'Maximum unit cost');
    assert.equal(readerTitle('order_id_count'), 'Order count');
    assert.equal(readerTitle('customer_id_count distinct'), 'Distinct customer count');
    assert.equal(readerTitle('id_count'), 'ID count');
    assert.equal(readerTitle('order_ts_max'), 'Latest order time');
    assert.equal(readerTitle('signup_date_min'), 'First signup date');
    assert.equal(readerTitle('Freight_sum'), 'Freight');
    assert.equal(readerTitle('UnitPrice_avg'), 'Average UnitPrice');
    assert.equal(readerTitle('sum'), 'Sum');
    assert.equal(readerTitle('count'), 'Count');
  });

  test('a summary read as a share, a rank or over time says so', () => {
    assert.equal(readerTitle('total_amount_sum_pct'), 'Total amount %');
    assert.equal(readerTitle('total_amount_sum_running'), 'Total amount running total');
    assert.equal(readerTitle('rating_avg_change'), 'Average rating change');
  });

  test('a name written for the reader already is kept', () => {
    assert.equal(readerTitle('On hand'), null);
    assert.equal(readerTitle('Days overdue'), null);
    assert.equal(readerTitle('OrderedAt'), null);
  });
});
