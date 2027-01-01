//   npm test        (inside frend/rb-webcomponents)
//   node --experimental-strip-types --test src/shared/parameter-controls.test.ts

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { controlTypeOf, emptyValueOf, isTicked, meansAll, resetControlWarnings, selectValueOf } from './parameter-controls.ts';

/** Runs `body` with console.warn caught, and answers what it said. */
function warningsDuring(body: () => void): string[] {
  const said: string[] = [];
  const realWarn = console.warn;
  console.warn = (...args: unknown[]) => { said.push(String(args[0])); };
  try {
    body();
  } finally {
    console.warn = realWarn;
  }
  return said;
}

describe('given a parameter that names no control', () => {
  test('when its type is one of the six words, then the type picks the control', () => {
    assert.equal(controlTypeOf({ type: 'string' }), 'text');
    assert.equal(controlTypeOf({ type: 'integer' }), 'integer');
    assert.equal(controlTypeOf({ type: 'decimal' }), 'decimal');
    assert.equal(controlTypeOf({ type: 'boolean' }), 'checkbox');
    assert.equal(controlTypeOf({ type: 'date' }), 'date');
    assert.equal(controlTypeOf({ type: 'datetime' }), 'datetime');
  });

  test('when it has no type, or a type that is not a word, then it is a text box', () => {
    assert.equal(controlTypeOf({}), 'text');
    assert.equal(controlTypeOf({ type: 'Double' }), 'text');
    assert.equal(controlTypeOf({ type: 'LocalDate' }), 'text');
  });

  test('when the type picks the control, then nothing is said in the console', () => {
    resetControlWarnings();
    const said = warningsDuring(() => {
      controlTypeOf({ id: 'note', type: 'string' });
      controlTypeOf({ id: 'other' });
    });
    assert.equal(said.length, 0);
  });
});

describe('given a parameter that names its control', () => {
  test('when the control is one of the eight words, then that control is drawn', () => {
    for (const control of ['text', 'date', 'datetime', 'select', 'multiselect', 'radio', 'checkbox', 'dateRange']) {
      assert.equal(controlTypeOf({ id: 'p', control }), control);
    }
  });

  test('when its type would pick another control, then the named control still wins', () => {
    assert.equal(controlTypeOf({ type: 'decimal', control: 'multiselect' }), 'multiselect');
    assert.equal(controlTypeOf({ type: 'integer', control: 'select' }), 'select');
  });

  test('when the control is not a word, then it is a text box, and the console says so once', () => {
    // given
    resetControlWarnings();
    // when
    const said = warningsDuring(() => {
      assert.equal(controlTypeOf({ id: 'mystery', control: 'slider' }), 'text');
      assert.equal(controlTypeOf({ id: 'mystery', control: 'slider' }), 'text');
    });
    // then
    assert.equal(said.length, 1);
    assert.ok(said[0].includes('mystery') && said[0].includes('slider'));
  });

  test('when it uses a spelling the DSL no longer knows, then it is not a control', () => {
    resetControlWarnings();
    warningsDuring(() => {
      assert.equal(controlTypeOf({ id: 'a', control: 'multi-select' }), 'text');
      assert.equal(controlTypeOf({ id: 'b', control: 'date-range' }), 'text');
      assert.equal(controlTypeOf({ id: 'c', control: 'datepicker' }), 'text');
    });
  });
});

describe('given a parameter nobody has filled in', () => {
  test('when it is a number, then it starts empty', () => {
    assert.equal(emptyValueOf({ type: 'integer' }), null);
    assert.equal(emptyValueOf({ type: 'decimal' }), null);
  });

  test('when it is a boolean, then it starts unticked', () => {
    assert.equal(emptyValueOf({ type: 'boolean' }), false);
    assert.equal(emptyValueOf({ type: 'boolean', control: 'checkbox' }), false);
  });

  test('when it is a boolean in a list, then it starts with all of them', () => {
    for (const control of ['select', 'radio', 'multiselect']) assert.equal(emptyValueOf({ type: 'boolean', control }), null);
  });

  test('when it is text or a date, then it starts as the empty text', () => {
    assert.equal(emptyValueOf({ type: 'string' }), '');
    assert.equal(emptyValueOf({ type: 'date' }), '');
    assert.equal(emptyValueOf({}), '');
  });
});

describe('given a boolean tick box', () => {
  test('when a default of false arrives as text, then the box is unticked', () => {
    assert.equal(isTicked('false'), false);
    assert.equal(isTicked('FALSE'), false);
    assert.equal(isTicked(false), false);
  });

  test('when true arrives, as a value or as text, then the box is ticked', () => {
    assert.equal(isTicked(true), true);
    assert.equal(isTicked('true'), true);
    assert.equal(isTicked(' True '), true);
  });

  test('when no value arrives, then the box is unticked', () => {
    assert.equal(isTicked(undefined), false);
    assert.equal(isTicked(null), false);
    assert.equal(isTicked(''), false);
  });
});

describe('given a drop-down and its options', () => {
  test('when the value is a number, then it is the option that says it', () => {
    assert.equal(selectValueOf(10), '10');
    assert.equal(selectValueOf(10), selectValueOf('10'));
  });

  test('when there is no value, then it is the empty option, "-- All --"', () => {
    assert.equal(selectValueOf(null), '');
    assert.equal(selectValueOf(undefined), '');
    assert.equal(selectValueOf(''), '');
  });

  test('when the value is zero or false, then it stays a value', () => {
    assert.equal(selectValueOf(0), '0');
    assert.equal(selectValueOf(false), 'false');
  });
});

describe('given a list that need not be filled in', () => {
  test('when its own choices have one for every value, then no second "All" is wanted', () => {
    assert.equal(meansAll({ label: '-- All --', value: '-- All --' }), true);
    assert.equal(meansAll({ label: 'All', value: 'all' }), true);
    assert.equal(meansAll({ label: '-- All customers --', value: '' }), true);
    assert.equal(meansAll({ label: 'Any', value: null }), true);
  });

  test('when a choice only starts with those letters, or is the currency ALL, then it is a value', () => {
    assert.equal(meansAll({ label: 'Allentown', value: 'Allentown' }), false);
    assert.equal(meansAll({ label: 'All Purpose Flour', value: 7 }), false);
    assert.equal(meansAll({ label: 'ALL', value: 'ALL' }), false);
  });
});
