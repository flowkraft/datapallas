// The one way a number is written, and what a column's name and values say of it.
//
//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/number-format.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { currencyOfName, formatOfColumn, inDashboard, kindOfName, namesBadNews, namesGoal, namesLimit, numberIn, writeLike, writeNumber, writeTick, writtenLike, type NumberFormat } from './number-format.ts';

const reads = (value: unknown, how: object | undefined, text: string) =>
  assert.equal(writeNumber(value, how as any).replace(/\u00a0/g, ' '), text, JSON.stringify([value, how]));

describe('a number', () => {
  test('is grouped, and keeps two decimals at most', () => {
    reads(1234567, { format: 'number' }, '1,234,567');
    reads(70.55555555, undefined, '70.56');
    reads(836.5, { format: 'number' }, '836.5');
    reads(-1000.4, { format: 'number' }, '-1,000.4');
  });

  test('has the decimals asked for, and no sign when it rounds to nothing', () => {
    reads(12.5, { decimals: 3 }, '12.500');
    reads(1354458.59, { decimals: 0 }, '1,354,459');
    reads(-0.4, { decimals: 0 }, '0');
  });

  test('is never nothing when it is only small', () => {
    reads(0.00042, { format: 'number' }, '0.00042');
    reads(0.0000123, { format: 'percent' }, '0.0012%');
    reads(0, { format: 'number' }, '0');
  });

  test('is short from a thousand up', () => {
    reads(1234, { compact: true }, '1.2K');
    reads(3456789, { compact: true, decimals: 2 }, '3.46M');
    reads(999.99, { compact: true }, '999.99');
    reads(-1354458.59, { format: 'currency', currency: 'EUR', compact: true }, '-€1.4M');
  });
});

describe('money', () => {
  test('has its cents, and a sign only when somebody named its currency', () => {
    reads(1234.5, { format: 'currency' }, '1,234.50');
    reads(1234.5, { format: 'currency', currency: 'EUR' }, '€1,234.50');
    reads(1234.5, { format: 'currency', currency: 'EUR', decimals: 0 }, '€1,235');
    reads(1234.5, { format: 'currency', currency: 'JPY' }, '¥1,235');
    reads(-1234.5, { format: 'currency', currency: 'EUR' }, '-€1,234.50');
    reads(12, { format: 'currency', currency: 'SEK' }, 'SEK 12.00');
  });

  test('in short has no sign either', () => {
    reads(1234567, { format: 'currency', compact: true }, '1.2M');
  });

  test('in a currency nobody knows is still written', () => {
    reads(12.5, { format: 'currency', currency: 'nonsense' }, 'nonsense 12.50');
  });
});

describe('a percentage', () => {
  test('is a fraction, or already counted to a hundred', () => {
    reads(0.34, { format: 'percent' }, '34%');
    reads(0.0811, { format: 'percent' }, '8.11%');
    reads(1.037, { format: 'percent', decimals: 1 }, '103.7%');
    reads(34.2, { format: 'percent100' }, '34.2%');
    reads(0.5, { format: 'percent100' }, '0.5%');
  });

  test('has no short form', () => reads(2500, { format: 'percent100', compact: true }, '2,500%'));
});

test('the examples of the docs page of rb-value are written as it says', () => {
  reads(58153, { format: 'currency' }, '58,153.00');
  reads(58153, { format: 'currency', currency: 'USD' }, '$58,153.00');
  reads(1234, { format: 'number' }, '1,234');
  reads(0.73, { format: 'percent' }, '73%');
  reads(73, { format: 'percent100' }, '73%');
  reads(1234, { compact: true }, '1.2K');
  reads(3400000, { compact: true }, '3.4M');
});

describe('what is no number', () => {
  test('is shown as it came, and nothing stays nothing', () => {
    reads(null, { format: 'currency' }, '');
    reads('', { format: 'number' }, '');
    reads('N/A', { format: 'currency' }, 'N/A');
    reads('2024-03-01', { format: 'number' }, '2024-03-01');
    reads('Route 66', { format: 'number' }, 'Route 66');
  });

  test('a number in text is one', () => {
    assert.equal(numberIn('1234.50'), 1234.5);
    assert.equal(numberIn('-$1,234.50'), -1234.5);
    assert.equal(numberIn('12 €'), 12);
    assert.equal(numberIn('1.2e3'), 1200);
    assert.equal(numberIn('12:30'), null);
  });

  test('as the data has it: no commas in a year', () => reads(2024, { format: 'raw' }, '2024'));
  test('what stands around it is written as typed', () => reads(72, { prefix: '~', suffix: ' kg' }, '~72 kg'));
});

test('a thousand numbers are written with the writers made for the first one: making one takes longer than writing hundreds', () => {
  const { NumberFormat } = Intl, { toLocaleString } = Number.prototype;
  let made = 0;
  Intl.NumberFormat = new Proxy(NumberFormat, { construct: (real, how) => { made += 1; return new real(...how); } });
  Number.prototype.toLocaleString = function (...how) { made += 1; return toLocaleString.apply(this, how as []); };
  try {
    for (let n = 0; n < 1000; n++) {
      writeNumber(n * 1.5, { format: 'currency', currency: 'CHF' });
      writeNumber(n * 1.5, { format: 'percent', decimals: 4 });
      writeNumber(n * 1.5, { decimals: 4 });
    }
  } finally { Intl.NumberFormat = NumberFormat; Number.prototype.toLocaleString = toLocaleString; }
  assert.equal(made, 4, 'francs, how many decimals they have, percentages, and plain numbers');
});

describe('the ticks of an axis', () => {
  test('have the decimals they need and no more', () => {
    assert.equal(writeTick(20000, { format: 'currency', currency: 'EUR' }), '€20,000');
    assert.equal(writeTick(0.30000000000000004, { format: 'currency' }), '0.3');
    assert.equal(writeTick(0.409, { format: 'percent' }), '40.9%');
    assert.equal(writeTick(1250, { compact: true }), '1.25K');
    assert.equal(writeTick(0.5, { decimals: 0 }), '0.5');
    assert.equal(writeTick(2000, { format: 'raw' }), '2000');
  });
});

describe('what a name says', () => {
  const kinds: Record<string, string[]> = {
    currency: ['revenue', 'total_amount_sum', 'grossProfit', 'mrr_delta', 'owed', 'avg_order_value', 'order_total', 'Unit prices', 'hourly_rate', 'Total (€)', 'fees', 'revenue_this_year', 'cost_per_year', 'gross_pay', 'net_pay_sum'],
    share: ['late_pct', 'win_rate_pct', 'discount_rate', 'pct_of_orders', 'Late %', 'gross_margin_pct', 'churn_rate'],
    raw: ['order_id', 'fiscal_year', 'year', 'zip_code', 'invoice_number', 'ship_lng'],
    '': ['payment_count', 'closed_deals', 'order_id_count', 'headcount', 'total', 'csat', 'value', 'avg_orders', 'exchange_rate', 'total_weight', 'number'],
  };
  for (const [kind, names] of Object.entries(kinds)) {
    test(kind || 'nothing', () => names.forEach((name) => assert.equal(kindOfName(name), kind, name)));
  }

  test('and which currency', () => {
    assert.equal(currencyOfName('price_eur'), 'EUR');
    assert.equal(currencyOfName('amountGBP'), 'GBP');
    assert.equal(currencyOfName('revenue_usd_2024'), 'USD');
    assert.equal(currencyOfName('Amount (€)'), 'EUR');
    assert.equal(currencyOfName('price_eur_sum'), 'EUR');
    assert.equal(currencyOfName('revenue'), undefined);
  });
});

describe('the format of a column nobody formatted', () => {
  test('its name, and what its values make of it', () => {
    assert.deepEqual(formatOfColumn('revenue', [1326265.8]), { format: 'currency' });
    assert.deepEqual(formatOfColumn('Amount EUR', [9.5]), { format: 'currency', currency: 'EUR' });
    assert.deepEqual(formatOfColumn('late_pct', [12.38, 0.4]), { format: 'percent100' });
    assert.deepEqual(formatOfColumn('late_pct', [0.12, 0.004]), { format: 'percent' });
    assert.deepEqual(formatOfColumn('pct_of_rows_returned', [0.12, 0.4]), { format: 'percent100' });
    assert.deepEqual(formatOfColumn('total_amount_sum_pct', [0.02]), { format: 'percent100' });
    assert.deepEqual(formatOfColumn('count_where_status_returned_pct', [0.02]), { format: 'percent100' });
    assert.deepEqual(formatOfColumn('discount', [0, 0.15, 0.25]), { format: 'percent' });
    assert.deepEqual(formatOfColumn('discount', [0.5, 12.25]), { format: 'currency' });
    assert.deepEqual(formatOfColumn('order_id', [10248]), { format: 'raw' });
    assert.deepEqual(formatOfColumn('last_year', [2025]), { format: 'raw' });
    assert.deepEqual(formatOfColumn('last_year', [528582.39]), { format: 'number' });
    assert.deepEqual(formatOfColumn('quantity', [2253]), { format: 'number' });
    assert.deepEqual(formatOfColumn('current_ratio', [1.8]), { format: 'number' });
    assert.deepEqual(formatOfColumn('churn_last_month', [0.0123]), { format: 'percent' });
    assert.deepEqual(formatOfColumn('churned_customers', [12]), { format: 'number' });
    // Of a goal there can be more than all.
    assert.deepEqual(formatOfColumn('pct_of_target', [0.98, 1.04]), { format: 'percent' });
    assert.deepEqual(formatOfColumn('quota_attainment', [1.2]), { format: 'percent' });
    assert.deepEqual(formatOfColumn('pct_of_target', [98.2, 104.1]), { format: 'percent100' });
    assert.deepEqual(formatOfColumn('total', [14]), { format: 'number' });
    assert.deepEqual(formatOfColumn('total', [14.25]), { format: 'currency' });
  });

  test('a label that says a percentage tells a margin from money', () => {
    assert.deepEqual(formatOfColumn('ProfitMargin', [32, 35], 'Profit Margin (%)'), { format: 'percent100' });
    assert.deepEqual(formatOfColumn('gross_margin', [1250.5], 'Gross margin'), { format: 'currency' });
  });
});

describe('a number that says how much there should be, or can be', () => {
  test('a goal by its name, and what is measured against one is none', () => {
    for (const name of ['target', 'sales_goal', 'budget_sum', 'target_revenue', 'RevenueTarget', 'quota']) assert.ok(namesGoal(name), name);
    for (const name of ['pct_of_target', 'over_budget', 'goal_attainment', 'plan_price', 'target_gap', 'sales']) assert.ok(!namesGoal(name), name);
  });
  test('and a limit', () => {
    for (const name of ['capacity', 'credit_limit', 'seats_capacity_max']) assert.ok(namesLimit(name), name);
    for (const name of ['capacity_used', 'over_limit', 'max', 'sales']) assert.ok(!namesLimit(name), name);
  });
  test('and what is worse the more there is of it', () => {
    for (const name of ['shipping_cost', 'costs_sum', 'LateOrders', 'error_rate', 'Refunds']) assert.ok(namesBadNews(name), name);
    for (const name of ['cost_savings', 'errors_fixed', 'current_not_overdue', 'latest_total', 'revenue', '']) assert.ok(!namesBadNews(name), name);
  });
});

describe('the page is written like a language', () => {
  const inGerman = (check: () => void) => { writeLike('de-DE'); try { check(); } finally { writeLike(undefined); } };

  test('its numbers, on a tile and on an axis', () => inGerman(() => {
    reads(1234.5, {}, '1.234,5');
    reads(1234.5, { format: 'currency', currency: 'EUR' }, '1.234,50 €');
    assert.equal(writeTick(0.5, { format: 'percent' }), '50\u00a0%');
    writeLike('en-US');
    reads(1234.5, { format: 'currency', currency: 'EUR' }, '€1,234.50');
  }));

  test('and as the reader does when nobody knows the language', () => {
    for (const nobody of ['', undefined, 'no language', 'xx-XX']) {
      writeLike(nobody);
      assert.equal(writtenLike(), undefined, String(nobody));
    }
  });
});

describe('on a dashboard', () => {
  const all = { currency: 'EUR', decimals: 1, compact: true };

  test('a number has what the dashboard says, unless its widget says something else', () => {
    assert.deepEqual(inDashboard({ format: 'currency' }, 'amount', [1.25], all), { format: 'currency', ...all });
    assert.deepEqual(inDashboard({ format: 'currency', currency: 'GBP', decimals: 0, compact: false }, 'amount', [1.25], all), { format: 'currency', currency: 'GBP', decimals: 0, compact: false });
    assert.deepEqual(inDashboard({ format: 'currency' }, 'amount', [1.25], {}), { format: 'currency' });
  });

  test('a column that names its currency is in that one', () => {
    assert.equal(inDashboard<NumberFormat>({ format: 'currency' }, 'price_usd', [1], all).currency, 'USD');
  });

  test('a count has no decimals, a share no currency and no short form', () => {
    assert.deepEqual(inDashboard({ format: 'number' }, 'orders', [3, 4], all), { format: 'number', compact: true });
    assert.deepEqual(inDashboard({}, 'average', [3, 4.5], all), { compact: true, decimals: 1 });
    assert.deepEqual(inDashboard({ format: 'percent' }, 'margin', [0.25], all), { format: 'percent', decimals: 1 });
  });

  test('a year, a day and a name stay as they are', () => {
    for (const format of ['raw', 'date', 'country']) assert.deepEqual(inDashboard({ format }, 'year', [2026], all), { format });
  });
});
