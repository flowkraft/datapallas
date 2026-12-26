//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/column-widths.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  areLaidOutByAuthor, COLUMN_CAP_PX, COLUMN_FLOOR_PX, CUT_FLOOR_PX, fitColumnsToContent, isAuthorSized, shareWidths, withColumnFloor, writeFittedWidth,
} from './column-widths.ts';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('table columns as wide as what they hold', () => {
  test('everything fits: each column its own width, the room left shared out in proportion', () => {
    const r = shareWidths([100, 200, 100], 800)!;
    assert.equal(r.scroll, false);
    assert.equal(sum(r.widths), 800);
    assert.deepEqual(r.widths, [200, 400, 200]);
  });

  test('a short column is drawn no narrower than the floor', () => {
    const r = shareWidths([30, 300], 390)!;
    assert.equal(r.widths[0] >= COLUMN_FLOOR_PX, true);
    assert.equal(sum(r.widths), 390);
  });

  test('not everything fits: only the widest columns are cut, all to the same width', () => {
    // SKU, a long product name, category, warehouse, three numbers (DD19 "Stock by SKU").
    const natural = [110, 420, 150, 150, 110, 140, 180];
    const r = shareWidths(natural, 1200)!;
    assert.equal(r.scroll, false);
    assert.equal(sum(r.widths), 1200);
    assert.deepEqual(r.widths.slice(0, 1), [110], 'the SKU keeps its whole width');
    assert.equal(r.widths[1] < 420 && r.widths[1] > 300, true, 'only the product name is cut');
    assert.deepEqual([r.widths[2], r.widths[3], r.widths[4], r.widths[5], r.widths[6]], [150, 150, 110, 140, 180]);
  });

  test('no column is cut more than the even split would cut it', () => {
    const natural = [140, 160, 180, 90, 150, 120, 130, 150, 160, 120];
    const room = 1316;
    const r = shareWidths(natural, room)!;
    const even = Math.floor(room / natural.length);
    natural.forEach((w, i) => assert.equal(r.widths[i] >= Math.min(w, even), true, `column ${i}`));
    assert.equal(sum(r.widths), room);
  });

  test('when cutting would leave too little, the table scrolls with each column whole, up to a cap', () => {
    const r = shareWidths([90, 250, 160, 900], 340)!;
    assert.equal(r.scroll, true);
    assert.deepEqual(r.widths, [90, 250, 160, COLUMN_CAP_PX]);
    assert.equal(CUT_FLOOR_PX > COLUMN_FLOOR_PX, true);
  });

  test('an author floor is kept, cut or scrolled', () => {
    assert.deepEqual(shareWidths([50, 50], 400, [150, 90])!.widths.map((w) => w >= 90), [true, true]);
    assert.equal(shareWidths([50, 50], 400, [150, 90])!.widths[0] >= 150, true);
    assert.equal(shareWidths([400, 400], 300, [350, 90])!.widths[0], 350);
  });

  test('nothing to share: no columns, no room', () => {
    assert.equal(shareWidths([], 500), null);
    assert.equal(shareWidths([100], 0), null);
  });

  test('a table whose author shares its width out, or groups its columns, is theirs', () => {
    assert.equal(areLaidOutByAuthor([{ field: 'a' }, { field: 'b', width: 120 }]), false);
    assert.equal(areLaidOutByAuthor([{ field: 'a', widthGrow: 2 }]), true);
    assert.equal(areLaidOutByAuthor([{ title: 'Group', columns: [{ field: 'a' }] }]), true);
  });

  test('a width the author gave is not one written here', () => {
    const column: Record<string, unknown> = { field: 'a' };
    assert.equal(isAuthorSized(column), false);
    writeFittedWidth(column, 140);
    assert.equal(column.width, 140);
    assert.equal(isAuthorSized(column), false);
    column.width = 200;
    assert.equal(isAuthorSized(column), true, "changed since: the author's again");
  });

  test('no column is squeezed to two letters, unless its author says so', () => {
    const options: Record<string, any> = { layout: 'fitColumns' };
    withColumnFloor(options);
    assert.deepEqual(options.columnDefaults, { minWidth: COLUMN_FLOOR_PX });
    const own: Record<string, any> = { columnDefaults: { minWidth: 40, headerSort: false } };
    withColumnFloor(own);
    assert.deepEqual(own.columnDefaults, { minWidth: 40, headerSort: false });
  });

  test('the numbers of the rows stand in a narrow column of their own; one that shows data is as wide as any', () => {
    const rowHeader = (said: object) => { const options: Record<string, any> = { rowHeader: said }; withColumnFloor(options); return options.rowHeader; };
    assert.deepEqual(rowHeader({ formatter: 'rownum' }), { width: 48, minWidth: 0, headerSort: false, hozAlign: 'center', formatter: 'rownum' });
    assert.equal(rowHeader({ formatter: 'rownum', width: 30 }).width, 30);
    assert.deepEqual(rowHeader({ field: 'id' }), { field: 'id' });
  });

  test('a table of 80 columns is measured in one go, not laid out again for each of them', () => {
    let layouts = 0, isStale = true;
    const element = (content: number, inside: Record<string, unknown> = {}): any => {
      let width = '';
      return {
        style: { get width() { return width; }, set width(w: string) { width = w; isStale = true; } },
        getBoundingClientRect: () => { if (isStale) layouts++; isStale = false; return { width: width === 'max-content' ? content : 100 }; },
        querySelector: (s: string) => inside[s] ?? null, querySelectorAll: () => [], ...inside,
      };
    };
    const widths: number[] = [];
    const columns = Array.from({ length: 80 }, (_, n) => {
      const definition = {}, head = element(0, { '.tabulator-col-title': element(60) }), cells = [90, 120 + n].map((w) => element(w));
      return { isVisible: () => true, getDefinition: () => definition, getField: () => `c${n}`, getElement: () => head,
        getCells: () => cells.map((c) => ({ getElement: () => c })), getWidth: () => 100, setWidth: (w: number) => { widths[n] = w; } };
    });
    const holder = element(900, { clientWidth: 900, offsetWidth: 900 });
    assert.equal(fitColumnsToContent({ options: { layout: 'fitColumns' }, getColumnDefinitions: () => [], getColumns: () => columns },
      element(900, { '.tabulator-tableholder': holder })), true);
    assert.deepEqual([widths[0], widths[79]], [120, 199], 'each as wide as its widest cell');
    assert.equal(layouts <= 3, true, `${layouts} layouts`);
  });
});
