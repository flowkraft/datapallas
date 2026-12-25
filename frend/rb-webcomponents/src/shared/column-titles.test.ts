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

  test('a database that writes its names otherwise reads the same', () => {
    assert.equal(readerTitle('ShipCountry'), 'Ship country');
    assert.equal(readerTitle('orderDate'), 'Order date');
    assert.equal(readerTitle('OrderID'), 'Order ID');
    assert.equal(readerTitle('Unit_Price'), 'Unit price');
    assert.equal(readerTitle('ORDER_TS'), 'Order date');
    assert.equal(readerTitle('TotalUSD'), 'Total USD');
    assert.equal(readerTitle('XMLFile'), 'XML file');
    assert.equal(readerTitle('OrderIDs'), 'Order IDs');
    assert.equal(readerTitle('OrderID_count'), 'Order count');
    assert.equal(readerTitle('OrderDate_max'), 'Latest order date');
  });

  test('a sum is called after what it adds up, the other summaries say what they are', () => {
    assert.equal(readerTitle('total_amount_sum'), 'Total amount');
    assert.equal(readerTitle('rating_avg'), 'Average rating');
    assert.equal(readerTitle('unit_cost_max'), 'Maximum unit cost');
    assert.equal(readerTitle('order_id_count'), 'Order count');
    assert.equal(readerTitle('customer_id_count distinct'), 'Distinct customer count');
    assert.equal(readerTitle('id_count'), 'ID count');
    assert.equal(readerTitle('order_ts_max'), 'Latest order date');
    assert.equal(readerTitle('signup_date_min'), 'First signup date');
    assert.equal(readerTitle('Freight_sum'), 'Freight');
    assert.equal(readerTitle('UnitPrice_avg'), 'Average unit price');
    assert.equal(readerTitle('sum'), 'Sum');
    assert.equal(readerTitle('count'), 'Count');
  });

  test('a summary read as a share, a rank or over time says so', () => {
    assert.equal(readerTitle('total_amount_sum_pct'), 'Total amount %');
    assert.equal(readerTitle('total_amount_sum_running'), 'Total amount running total');
    assert.equal(readerTitle('rating_avg_change'), 'Average rating change');
  });

  test('a percentage of rows is named by its condition', () => {
    assert.equal(readerTitle('count_where_status_returned'), 'Count where status returned');
    assert.equal(readerTitle('total_amount_sum_where_channel_web'), 'Total amount where channel web');
    assert.equal(readerTitle('rating_avg_where_rating_greater_than_3_5'), 'Average rating where rating greater than 3.5');
    assert.equal(readerTitle('amount_sum_where_status_paid_running'), 'Amount where status paid running total');
    assert.equal(readerTitle('pct_of_rows'), '% of rows');
    assert.equal(readerTitle('pct_of_rows_returned'), '% returned');
    assert.equal(readerTitle('pct_of_rows_web_or_mobile_app'), '% web or mobile app');
    assert.equal(readerTitle('pct_of_rows_Germany'), '% Germany');
    assert.equal(readerTitle('pct_of_rows_with_shipped_ts'), '% with shipped date');
    assert.equal(readerTitle('pct_of_rows_total_amount_over_99_5'), '% total amount over 99.5');
    assert.equal(readerTitle('pct_of_rows_profit_under_minus_5'), '% profit under -5');
    assert.equal(readerTitle('pct_of_rows_quantity_10_to_20'), '% quantity 10 to 20');
    assert.equal(readerTitle('pct_of_rows_order_ts_since_2026_01_31'), '% order date since 2026-01-31');
  });

  test('a name written for the reader already is kept', () => {
    assert.equal(readerTitle('On hand'), null);
    assert.equal(readerTitle('Days overdue'), null);
    assert.equal(readerTitle('Freight'), null);
    assert.equal(readerTitle('EMEA'), null);
  });
});
