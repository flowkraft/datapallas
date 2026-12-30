//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/cell-format.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { cellFormatOf, evenDecimals, formatOfCells, hasTotal, isWrittenAsNumber, namesTime, readableName, writeCell, writeCellText, writeDate, writeDuration, writeName, writerOfPicks } from './cell-format.ts';

const holds = (name: string, ...values: unknown[]) => formatOfCells(name, values).format;

describe('names a database keeps its way', () => {
  test('are written for a reader, each on its own: a filter that leaves one of them changes nothing', () => {
    assert.deepEqual(['mobile_app', 'web', 'no_longer_needed', 'q1_2026'].map(readableName), ['Mobile app', 'Web', 'No longer needed', 'Q1 2026']);
  });

  test('any other text is as somebody wrote it', () => {
    const own = ['Smart Home', 'iPhone', 'kg', 'de', 'web shop', 'order_ID', 'a3f9e1', '007', ''];
    assert.deepEqual(own.map(readableName), own);
    assert.equal(readableName(null), '');
  });

  test('a code, a login or the name of a table stays: it is looked up as it stands', () => {
    for (const column of ['sku', 'product_key', 'login', 'created_by', 'UserName', 'table_name', 'currency']) assert.equal(writeName(column, 'some_name'), 'some_name', column);
    for (const column of ['channel', 'user_type', 'name', 'ShipMethod', undefined]) assert.equal(writeName(column, 'some_name'), 'Some name', column);
  });

  test('in a cell and in a list to pick from', () => {
    const how = formatOfCells('channel', ['web', 'Mobile', null]);
    assert.deepEqual(how, { format: 'words' });
    assert.equal(writeCell('sales_rep', how, 'channel'), 'Sales rep');
    assert.equal(writeCell('sales_rep', cellFormatOf('channel', ['sales_rep'], { format: 'raw' }), 'channel'), 'sales_rep', 'as in the data, when somebody says so');
    assert.equal(writerOfPicks('channel', ['web'])('web'), 'Web');
    assert.equal(writerOfPicks('sku', ['abc'])('abc'), 'abc');
  });
});

describe('what a column holds', () => {
  test('its numbers by their name', () => {
    assert.deepEqual(formatOfCells('total_revenue', [null, 1200.5]), { format: 'currency' });
    assert.deepEqual(formatOfCells('Amount EUR', [9.5]), { format: 'currency', currency: 'EUR' });
    assert.equal(holds('late_pct', 0.3), 'percent');
    assert.equal(holds('order_id', 10248), 'raw');
    assert.equal(holds('quantity', 2253), 'number');
    assert.equal(holds('ship_lat', 48.85), 'coordinate');
    assert.equal(holds('delivery_days', 5), 'number');
  });

  test('everything else by its values', () => {
    assert.equal(holds('paid', true, false), 'boolean');
    assert.equal(holds('paid', 'Y', 'n', null), 'boolean');
    assert.equal(holds('discontinued', 0, 1, 1), 'boolean');
    assert.equal(holds('units', 0, 1, 1), 'number');
    assert.equal(holds('created', '2026-05-15T12:00:00'), 'date');
    assert.equal(holds('launch_date', '2026-05-15'), 'date');
    assert.deepEqual(['2026-05', '2026-Q2', '2026-W19'].map((text) => cellFormatOf('order_ts', [text])),
      [{ format: 'date', dateUnit: 'month' }, { format: 'date', dateUnit: 'quarter' }, { format: 'date', dateUnit: 'week' }]);
    assert.equal(holds('batch', '2026-13'), 'raw', 'no month');
    assert.equal(holds('site', 'https://acme.com', 'http://b.org/x'), 'url');
    assert.equal(holds('contact', 'a@b.co'), 'email');
    assert.equal(holds('product_image', 'img/1.png'), 'image');
    assert.equal(holds('picture', 'https://acme.com/1.PNG?w=2'), 'image');
    assert.equal(holds('country_code', 'DE'), 'raw', 'a code stays the code it is');
    assert.equal(holds('state', 'NY'), 'raw');
    assert.equal(holds('customer', 'Acme'), 'raw');
    assert.equal(holds('anything'), 'raw');
  });
});

describe('what its settings say', () => {
  test('wins, and what they leave out is what it holds', () => {
    assert.deepEqual(cellFormatOf('price_eur', [1.5], { decimals: 0 }), { format: 'currency', currency: 'EUR', decimals: 0 });
    assert.deepEqual(cellFormatOf('price', [1.5], { format: 'number', decimals: undefined }), { currency: undefined, format: 'number' });
    assert.equal(cellFormatOf('n', [1.5], { format: 'currency' }).currency, undefined);
  });

  test('a part of a date is a date, though its values are numbers', () => {
    assert.deepEqual(cellFormatOf('created', [1, 5], { dateUnit: 'day-of-week' }), { dateUnit: 'day-of-week', format: 'date' });
    assert.equal(writeCell('2026-05', cellFormatOf('created', ['2026-05'])), 'May 2026', 'as a chart writes it');
    assert.equal(cellFormatOf('created', ['2026-05-01T00:00:00'], { dateUnit: 'month' }).format, 'date');
  });

  test('only what can be added up has a total', () => {
    assert.deepEqual(['number', 'currency', 'duration', 'raw', 'coordinate', 'date'].map((format) => hasTotal('amount', { format })),
      [true, true, true, false, false, false]);
    assert.equal(hasTotal('late_pct', { format: 'percent100' }), false);
    assert.equal(hasTotal('amount_sum_pct', { format: 'percent' }), true, 'the parts of a whole make 100%');
    assert.equal(hasTotal('unit_cost', { format: 'currency' }), false, 'the prices of two products are no price');
    assert.equal(hasTotal('rating', { format: 'number' }), false);
  });

  test('the numbers of a column have as many decimals as the one that needs most, two at most', () => {
    assert.equal(evenDecimals({ format: 'number' }, [1, 2.5, 3.25, null]).decimals, 2);
    assert.equal(evenDecimals({ format: 'number' }, [1, 2.5]).decimals, 1);
    assert.equal(evenDecimals({ format: 'number' }, [1, 20]).decimals ?? 0, 0);
    assert.equal(evenDecimals({ format: 'number' }, [1, 1 / 3]).decimals, 2);
    assert.equal(evenDecimals({ format: 'number', decimals: 0 }, [1, 2.5]).decimals, 0, 'unless its settings say');
  });

  test('numbers line up on the right', () => {
    assert.equal(isWrittenAsNumber({ format: 'raw' }, 2024), true);
    assert.equal(isWrittenAsNumber({ format: 'raw' }, 'Acme'), false);
    assert.equal(isWrittenAsNumber({ format: 'percent' }), true);
  });
});

describe('a cell', () => {
  test('is written as its column', () => {
    assert.equal(writeCell(1326265.8, { format: 'currency' }), '1,326,265.80');
    assert.equal(writeCell(true, { format: 'boolean' }), 'Yes');
    assert.equal(writeCell(0, { format: 'boolean' }), 'No');
    assert.equal(writeCell(null, { format: 'number' }), '');
    assert.equal(writeCell('<b>', { format: 'raw' }), '&lt;b&gt;');
    assert.equal(writeCell({ a: 1 }, { format: 'raw' }), '{&quot;a&quot;:1}');
    assert.equal(writeCell(48.85, { format: 'coordinate' }), '48.85000°');
    assert.equal(writeCellText('de', { format: 'country' }), 'Germany');
    assert.equal(writeCellText('UK', { format: 'country' }), 'United Kingdom');
    assert.equal(writeCellText('Germany', { format: 'country' }), 'Germany');
    assert.equal(writeCellText('Atlantis', { format: 'country' }), 'Atlantis');
  });

  test('a link opens a page or a mail, and nothing else', () => {
    assert.match(writeCell('https://acme.com', { format: 'url' }), /^<a href="https:\/\/acme\.com" target="_blank"/);
    assert.match(writeCell('www.acme.com', { format: 'url' }), /href="https:\/\/www\.acme\.com".*>www\.acme\.com</);
    assert.equal(writeCell('javascript:alert(1)', { format: 'url' }), 'javascript:alert(1)');
    assert.match(writeCell('a@b.co', { format: 'email' }), /href="mailto:a@b\.co"/);
  });
});

/** The writers of dates are kept, in the time zone they were made in: a page read somewhere else is another page. */
async function inNewYork(check: (page: typeof import('./cell-format.ts')) => void) {
  const was = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    check(await import(`./cell-format.ts?page=${Math.random()}`));
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
}

describe('a date', () => {
  test('is as fine as asked, and its day without asking', () => {
    assert.equal(writeDate('2026-05-15T00:00:00'), 'May 15, 2026');
    assert.equal(writeDate('2024-03-15'), 'Mar 15, 2024'); // the example of the docs page of rb-value
    assert.equal(writeDate('2026-05-01T00:00:00', 'month'), 'May 2026');
    assert.equal(writeDate('2026-05-01T00:00:00', 'quarter'), 'Q2 2026');
    assert.equal(writeDate('2026-05-01T00:00:00', 'year'), '2026');
    assert.equal(writeDate('soon'), 'soon');
  });

  test('a day without a time is that day in every time zone', () => inNewYork(({ writeDate }) => {
    assert.equal(writeDate('2026-05-15'), 'May 15, 2026');
    assert.equal(writeDate('2026-05-15T00:00:00.000+00:00'), 'May 15, 2026');
    assert.equal(writeDate('2026-05-15T02:00:00'), 'May 15, 2026');
    assert.equal(writeDate('2026-05', 'month'), 'May 2026');
    assert.equal(writeDate('2026', 'year'), '2026');
  }));

  test('kept as a number since 1970, in milliseconds or in seconds, is one where its column says so', () => inNewYork(({ formatOfCells, writeDate }) => {
    assert.deepEqual(formatOfCells('OrderDate', [1718150400000, null, 1670198400000]), { format: 'date' });
    assert.deepEqual(formatOfCells('created_at', [1718150400]), { format: 'date' });
    assert.equal(writeDate(1718150400000), 'Jun 12, 2024');
    assert.equal(writeDate(1718150400), 'Jun 12, 2024');
    assert.equal(writeDate(1718204400000, 'minute'), 'Jun 12, 2024, 11:00');
    assert.equal(formatOfCells('views', [1718150400000]).format, 'number', 'a number that no name calls a date');
    assert.equal(formatOfCells('order_date', [20240612]).format, 'number', 'nor a day written as one number');
  }));

  test('a thousand of them are written with one writer', () => inNewYork(({ writeDate }) => {
    const { DateTimeFormat } = Intl, { toLocaleDateString } = Date.prototype;
    let made = 0;
    Intl.DateTimeFormat = new Proxy(DateTimeFormat, { construct: (real, how) => { made += 1; return new real(...how); } });
    Date.prototype.toLocaleDateString = function (...how) { made += 1; return toLocaleDateString.apply(this, how as []); };
    try {
      for (let day = 0; day < 1000; day++) writeDate(new Date(2026, 0, day));
    } finally { Intl.DateTimeFormat = DateTimeFormat; Date.prototype.toLocaleDateString = toLocaleDateString; }
    assert.equal(made, 1);
  }));

  test('its parts have names', () => {
    assert.deepEqual([0, 1, 7].map((n) => writeDate(n, 'day-of-week')), ['Sunday', 'Monday', 'Sunday']);
    assert.deepEqual([1, 12].map((n) => writeDate(n, 'month-of-year')), ['January', 'December']);
    assert.equal(writeDate(9, 'hour-of-day'), '09:00');
    assert.equal(writeDate(3, 'month-of-year'), 'March');
    assert.equal(writeDate(4, 'quarter-of-year'), 'Q4');
    assert.equal(writeDate(13, 'month-of-year'), '13');
  });
});

describe('a time', () => {
  test('is written in the unit its column names, as its two largest parts', () => {
    const cases: [number, string, string][] = [
      [5, 'days', '5d'], [2.5, 'Delivery days', '2d 12h'], [1.5, 'response_hours', '1h 30m'], [90, 'minutes', '1h 30m'],
      [45, 'seconds', '45s'], [250, 'ms', '250 ms'], [0, 'days', '0d'], [-2.5, 'days', '-2d 12h'], [59.996, 'minutes', '1h'],
    ];
    for (const [n, name, text] of cases) assert.equal(writeDuration(n, name), text, `${n} ${name}`);
  });

  test('a column that names none stays a number: 5 days must not read 5s', () => {
    assert.equal(namesTime('duration'), false);
    assert.equal(namesTime('min_price'), false);
    assert.equal(writeDuration(1234.5, 'duration'), '1,234.5');
  });
});
