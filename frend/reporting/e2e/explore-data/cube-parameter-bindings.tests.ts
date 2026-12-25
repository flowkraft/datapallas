// A dashboard parameter, bound to a member of a cube (R1, TODO 21).
//
// A table widget binds a dashboard filter by typing ${country} into a filter's value box. A cube
// widget has no value box: the tree asks the question and the canvas freezes the SQL. So the
// author says, once per widget, which cube member the dashboard's own filter narrows, and the
// canvas turns that into a filter whose value is the parameter's name. The generator leaves such
// a name standing, so the frozen text carries ${country} and the published script binds it.
//
// These are the pure parts of that: what a binding becomes, and which operators it may use.

import {
  DEFAULT_BINDING_OPERATOR,
  bindingsAsFilters,
  bindingWithFilter,
  cubeBindableMembers,
  cubeDimensionNames,
  filtersFor,
  fittingBinding,
  membersThatFit,
  narrowedBy,
  nextBinding,
  seedCubeColumnSettings,
  readsDaysAsDeclared,
  selectionWithBindings,
} from '@/lib/explore-data/cube-selection';
import { kindsOfServerValue, kindsOfType } from '@/lib/explore-data/question-steps';
import { askedFormats, titleOfColumn } from '@/lib/explore-data/column-settings';
import {
  CUBE_BINDABLE_OPS,
  CUBE_QUERY_OPERATORS,
  PARAM_BINDABLE_OPS,
  bindingTakesTwoEnds,
  cubeBindableOpsFor,
} from '@/lib/explore-data/filter-operators';
import type { CubeParamBinding, CubeSelection } from '@/lib/stores/canvas-store';

function selection(patch: Partial<CubeSelection> = {}): CubeSelection {
  return {
    dimensions: ['Country'],
    measures: ['NetSales'],
    segments: [],
    filters: [],
    granularities: {},
    order: [],
    limit: null,
    ...patch,
  } as CubeSelection;
}

/** A cube file as the tree hands it over: the unnamed cube, plus a named one beside it. */
const CUBE_FILE = {
  dimensions: [
    { name: 'Country', type: 'string' },
    { name: 'Channel' },
    { name: 'Category', type: 'string' },
    { name: 'OrderDate', type: 'time' },
    { name: 'Returned', type: 'boolean' },
  ],
  measures: [{ name: 'NetSales', type: 'sum' }],
  namedOptions: {
    'shop-for-a-period': { dimensions: [{ name: 'OrderDate' }, { name: 'Status' }] },
  },
};

describe('CUBE - what it says of a field is what the widget starts with', () => {
  const file = {
    currency: 'EUR',
    dimensions: [{ name: 'OrderedAt', label: 'Ordered', type: 'time' }, { name: 'Channel', label: 'Channel' }],
    measures: [{ name: 'MarginPct', label: 'Profit margin', format: 'percent' }, { name: 'Revenue', label: 'Revenue', format: 'currency' }, { name: 'Qty' }],
  };
  const picked = selection({ dimensions: ['OrderedAt.month', 'Channel'], measures: ['MarginPct', 'Revenue', 'Qty'], granularities: { OrderedAt: 'month' } });
  it('a column is called what the tree calls it, and money is money', () => {
    const said = seedCubeColumnSettings(file, '', picked, undefined)!;
    expect(said).toEqual({
      OrderedAt: { columnTitle: 'Ordered' }, MarginPct: { columnTitle: 'Profit margin', format: 'percent' }, Revenue: { format: 'currency', currency: 'EUR' },
    });
    expect(titleOfColumn('MarginPct', said)).toBe('Profit margin');
    // Its own name in words needs no other one.
    expect(titleOfColumn('MarginPct', undefined)).toBe('Margin %');
  });
  it('what a person has settled stays, and with nothing to add nothing is written', () => {
    const own = { OrderedAt: { columnTitle: 'When' }, MarginPct: { decimals: 1 }, Revenue: { format: 'number' } };
    expect(seedCubeColumnSettings(file, '', picked, own)).toBeNull();
  });
  it('its dates are written as fine as they are asked for', () => {
    expect(askedFormats({ kind: 'cube', cubeSelection: picked } as never)).toEqual({ OrderedAt: { dateUnit: 'month' } });
  });
});

describe('CUBE - a filter and the field it narrows are a pair that fits', () => {
  const members = [{ name: 'OrderId', type: 'number', measure: false }, ...cubeBindableMembers(CUBE_FILE, '')];
  const period = { value: 'period_from', label: 'Period', kinds: kindsOfType('date'), to: 'period_to' }, lastDay = { value: 'period_to', label: 'Period (to)', kinds: kindsOfType('date') };
  const channel = { value: 'channel', label: 'Channel', kinds: kindsOfType('string') }, least = { value: 'least', label: 'At least', kinds: kindsOfType('decimal') };
  const all = [channel, period, lastDay, least], days = { member: 'OrderDate', param: 'period_from', operator: 'between', paramTo: 'period_to' };
  it('the filter goes to the field of its name, a period to the date of the cube with both of its days, a number to a measure', () => {
    expect(nextBinding([], members, all)).toEqual({ member: 'Channel', param: 'channel', operator: 'in', paramTo: undefined });
    expect([nextBinding([], members, [period, lastDay]), nextBinding([{ member: 'Channel', param: 'channel' }], members, all)]).withContext('the first one that narrows nothing yet').toEqual([days, days]);
    expect(nextBinding([{ member: 'Channel', param: 'channel' }, days], members, all)).toEqual({ member: 'NetSales', param: 'least', operator: 'greater_than', paramTo: undefined });
    expect(nextBinding([], members, [{ value: 'desk', label: 'Desk', kinds: kindsOfType('string') }]).member).withContext('no field of that name').toBe('Country');
  });
  it('another field takes a filter that means something for it, and what a person compares by stays', () => {
    expect(fittingBinding({ ...days, member: 'Channel' }, members, all)).toEqual({ member: 'Channel', param: 'channel', operator: 'in', paramTo: undefined });
    expect(fittingBinding({ member: 'OrderDate', param: 'channel', operator: 'in' }, members, all)).toEqual(days);
    expect(fittingBinding({ member: 'OrderDate', param: 'gone', operator: 'less_than' }, members, all).param).withContext('a filter the dashboard does not have is said, not changed').toBe('gone');
    const date = { member: 'OrderDate', param: 'dp_today', operator: 'equals' }, offers = [...all, { value: 'dp_today', label: 'dp_today', kinds: kindsOfServerValue('dp_today') }];
    expect(bindingWithFilter(date, 'period_from', members, offers)).toEqual(days);
    expect(bindingWithFilter({ ...date, operator: 'greater_than' }, 'period_from', members, offers)).toEqual({ ...date, param: 'period_from', operator: 'greater_than', paramTo: undefined });
  });
  it('only a measure that is asked for is offered, and a total is not compared with a name', () => {
    expect([narrowedBy(members, selection()), narrowedBy(members, selection({ measures: [] })), narrowedBy(members, undefined)].map((some) => some.some((m) => m.name === 'NetSales'))).toEqual([true, false, false]);
    expect(filtersFor(members.at(-1), [least, { ...channel, kinds: kindsOfServerValue('dp_user_id') }])).toEqual([least]);
  });
  it('a field no filter can be compared with is not offered', () => {
    expect(membersThatFit(members, [period, lastDay]).map((m) => m.name)).toEqual(['OrderDate']);
    expect(membersThatFit(members, [{ value: 'dp_user_id', label: 'dp_user_id', kinds: kindsOfServerValue('dp_user_id') }]).map((m) => m.name)).toEqual(['OrderId', 'Country', 'Channel', 'Category']);
  });
});

describe('Cube parameter bindings', () => {

  describe('what the author can bind with', () => {

    it('offers the bindable operators a cube can be asked', () => {
      const offered = CUBE_BINDABLE_OPS.map((operator) => operator.value);
      expect(offered).toContain('in');
      expect(offered).toContain('equals');
      expect(offered).toContain('not_in');
      expect(offered).toContain('greater_or_equal');
      // `between` is one of them: the chip's row shows a second parameter for the other end
      // (owner, 2026-09-28), exactly as the table chip binds one parameter per end.
      expect(offered).toContain('between');
      expect(bindingTakesTwoEnds('between')).toBe(true);
      expect(bindingTakesTwoEnds('in')).toBe(false);
      // Each one is bindable in the Filter step and has a cube form, and is offered once.
      for (const value of offered) {
        expect(PARAM_BINDABLE_OPS.has(value)).toBe(true, value + ' is bindable in the Filter step');
        expect(CUBE_QUERY_OPERATORS[value]).toBeDefined();
        expect(offered.filter((other) => other === value).length).toBe(1, value + ' is offered once');
      }
    });

    it('leaves out what a cube cannot be asked this way', () => {
      const offered = CUBE_BINDABLE_OPS.map((operator) => operator.value);
      // Not bindable at all in the Filter step either: these take no value to bind.
      expect(offered).not.toContain('is_null');
      expect(offered).not.toContain('is_not_null');
      // A LIKE the chip cannot bind stays unbindable here too.
      expect(offered).not.toContain('starts_with');
      expect(offered).not.toContain('contains');
    });

    it('offers every member a dashboard filter can narrow, measures included', () => {
      expect(cubeBindableMembers(CUBE_FILE, '').map((member) => member.name))
        .toEqual(['Country', 'Channel', 'Category', 'OrderDate', 'Returned', 'NetSales']);
      // A measure says so, because that is what makes its binding a HAVING rather than a WHERE.
      expect(cubeBindableMembers(CUBE_FILE, '').find((member) => member.name === 'NetSales'))
        .toEqual({ name: 'NetSales', type: 'sum', measure: true });
      expect(cubeBindableMembers(CUBE_FILE, '').find((member) => member.name === 'Country'))
        .toEqual({ name: 'Country', type: 'string', measure: false });
      // A named cube in the same file is its own list, and nothing to read is no members.
      expect(cubeBindableMembers(CUBE_FILE, 'shop-for-a-period').map((member) => member.name))
        .toEqual(['OrderDate', 'Status']);
      expect(cubeBindableMembers(null, '')).toEqual([]);
      // A member with no name is not one anybody can bind to.
      expect(cubeBindableMembers({ dimensions: [{ name: 'Country' }, {}] }, '').length).toBe(1);
      // The word of the tree above, where the file has one: "Ordered" there is not "OrderedAt" here.
      expect(cubeBindableMembers({ dimensions: [{ name: 'OrderedAt', label: 'Ordered', type: 'time' }, { name: 'Country', label: 'Country' }] }, '').map((m) => m.label)).toEqual(['Ordered', undefined]);
    });

    it('narrows the comparisons by what the member is', () => {
      const names = (type: string | undefined, measure: boolean) =>
        cubeBindableOpsFor(type, measure).map((operator) => operator.value);

      // A measure is a number whatever its own `sum` or `count` says: all nine.
      expect(names('sum', true).length).toBe(9);
      expect(names('number', false)).toEqual(names('sum', true));

      // Text is compared or listed, never ordered: `>` on a country is not a question, and
      // PostgreSQL refuses it outright.
      expect(names('string', false)).toEqual(['equals', 'not_equals', 'in', 'not_in']);
      expect(names(undefined, false)).toEqual(['equals', 'not_equals', 'in', 'not_in'],
        'a dimension with no declared type is text');
      expect(names('geo', false)).toEqual(['equals', 'not_equals', 'in', 'not_in']);

      // A day is ordered and has a range; it is not a list anybody types out.
      expect(names('time', false)).toContain('between');
      expect(names('time', false)).not.toContain('in');
      expect(names('time', false)).toContain('less_or_equal');

      // A yes/no is one of two things, so only `=` says anything about it.
      expect(names('boolean', false)).toEqual(['equals']);

      // Every offered operator is one of the nine, whatever the type.
      for (const type of ['string', 'time', 'boolean', 'number', undefined]) {
        for (const value of names(type, false)) {
          expect(PARAM_BINDABLE_OPS.has(value)).toBe(true, value);
        }
      }
    });

    it('lists the cube members the author picks from', () => {
      expect(cubeDimensionNames(CUBE_FILE, ''))
        .toEqual(['Country', 'Channel', 'Category', 'OrderDate', 'Returned']);
      expect(cubeDimensionNames(CUBE_FILE, 'shop-for-a-period')).toEqual(['OrderDate', 'Status']);
      // Nothing to read is no members, not a crash.
      expect(cubeDimensionNames(null, '')).toEqual([]);
      expect(cubeDimensionNames({ measures: [{ name: 'NetSales' }] }, '')).toEqual([]);
      // A dimension with no name is not a member anyone can bind to.
      expect(cubeDimensionNames({ dimensions: [{ name: 'Country' }, {}] }, '')).toEqual(['Country']);
    });
  });

  describe('what a binding becomes', () => {

    it('is a filter whose value is the parameter name', () => {
      const filters = bindingsAsFilters([{ param: 'country', member: 'Country', operator: 'in' }]);
      expect(filters).toEqual([{ member: 'Country', operator: 'in', values: ['${country}'] }]);
    });

    it('speaks the cube query name of the operator, not the chip one', () => {
      const filters = bindingsAsFilters([
        { param: 'country', member: 'Country', operator: 'not_in' },
        { param: 'floor', member: 'NetSales', operator: 'greater_or_equal' },
        { param: 'status', member: 'Status', operator: 'equals' },
      ]);
      expect(filters.map((filter) => filter.operator)).toEqual(['notIn', 'gte', 'equals']);
    });

    it('binds with `in` when the author said nothing', () => {
      expect(DEFAULT_BINDING_OPERATOR).toBe('in');
      const filters = bindingsAsFilters([{ param: 'country', member: 'Country' }]);
      // `IN (${country})` is what lets the dashboard's All through: `*` binds as 1=1, while
      // `equals` against '-- All --' would answer with no rows at all.
      expect(filters).toEqual([{ member: 'Country', operator: 'in', values: ['${country}'] }]);
    });

    it('binds one parameter per end for a between', () => {
      const filters = bindingsAsFilters([
        { param: 'fromDate', paramTo: 'toDate', member: 'OrderDate', operator: 'between' },
      ]);
      expect(filters).toEqual([
        { member: 'OrderDate', operator: 'between', values: ['${fromDate}', '${toDate}'] },
      ]);
      // One end is half a range, and half a range is not a filter yet.
      expect(bindingsAsFilters([
        { param: 'fromDate', member: 'OrderDate', operator: 'between' },
      ])).toEqual([]);
      expect(bindingsAsFilters([
        { param: 'fromDate', paramTo: '  ', member: 'OrderDate', operator: 'between' },
      ])).toEqual([]);
    });

    it('takes a filter declared as a Date for the whole day it names', () => {
      const types = { from: 'date', to: 'date', moment: 'datetime' };
      const one = (operator: string, param = 'to') => bindingsAsFilters([{ param, member: 'OrderDate', operator }], types)
        .map((filter) => `${filter.operator} ${filter.values}`);
      // The orders of the last afternoon are there as well: the column may hold the hours.
      expect(bindingsAsFilters([{ param: 'from', paramTo: 'to', member: 'OrderDate', operator: 'between' }], types)).toEqual([
        { member: 'OrderDate', operator: 'gte', values: ['${from}'] },
        { member: 'OrderDate', operator: 'lt', values: ['${to__next_day}'] },
      ]);
      expect(one('less_or_equal')).toEqual(['lt ${to__next_day}']);
      expect(one('greater_than')).toEqual(['gte ${to__next_day}']);
      expect(one('equals')).toEqual(['gte ${to}', 'lt ${to__next_day}']);
      expect(one('greater_or_equal')).toEqual(['gte ${to}']);
      expect(one('less_than')).toEqual(['lt ${to}']);
      // A date with an hour is that moment.
      expect(one('less_or_equal', 'moment')).toEqual(['lte ${moment}']);
      expect(one('equals', 'moment')).toEqual(['equals ${moment}']);
    });

    it('is written again when a filter becomes a Date, or stops being one', () => {
      const bound: CubeParamBinding[] = [{ param: 'to', member: 'OrderDate', operator: 'less_or_equal' }];
      const asDay = 'WHERE d < ${to__next_day}', asMoment = 'WHERE d <= ${to}';
      expect(readsDaysAsDeclared(asDay, bound, { to: 'date' })).toBe(true);
      expect(readsDaysAsDeclared(asMoment, bound, { to: 'datetime' })).toBe(true);
      expect(readsDaysAsDeclared(asMoment, bound, { to: 'date' })).toBe(false);
      expect(readsDaysAsDeclared(asDay, bound, { to: 'datetime' })).toBe(false);
      expect(readsDaysAsDeclared('SELECT 1', undefined, { to: 'date' })).toBe(true);
    });

    it('is nothing at all when it is half written or cannot be asked', () => {
      expect(bindingsAsFilters(undefined)).toEqual([]);
      expect(bindingsAsFilters([])).toEqual([]);
      // No parameter picked yet, no member picked yet, and whitespace for either.
      expect(bindingsAsFilters([{ param: '', member: 'Country' }])).toEqual([]);
      expect(bindingsAsFilters([{ param: 'country', member: '' }])).toEqual([]);
      expect(bindingsAsFilters([{ param: '  ', member: '  ' }])).toEqual([]);
      // An operator with no cube form is not silently turned into another one.
      expect(bindingsAsFilters([{ param: 'q', member: 'Country', operator: 'starts_with' }])).toEqual([]);
    });
  });

  describe('the question the canvas asks', () => {

    it('carries the bindings as filters beside the author\'s own', () => {
      const own = { member: 'Status', operator: 'notIn', values: ['Cancelled', 'Returned'] };
      const bound: CubeParamBinding[] = [{ param: 'country', member: 'Country', operator: 'in' }];
      const asked = selectionWithBindings(selection({ filters: [own] }), bound);
      expect(asked.filters).toEqual([
        own,
        { member: 'Country', operator: 'in', values: ['${country}'] },
      ]);
      // And the rest of the question is the one the tree reported.
      expect(asked.dimensions).toEqual(['Country']);
      expect(asked.measures).toEqual(['NetSales']);
    });

    it('reads the bindings the selection carries when it is given none', () => {
      const saved = selection({ paramBindings: [{ param: 'country', member: 'Country' }] });
      expect(selectionWithBindings(saved).filters)
        .toEqual([{ member: 'Country', operator: 'in', values: ['${country}'] }]);
    });

    it('changes nothing when there is nothing bound, and never edits what it was given', () => {
      const own = { member: 'Status', operator: 'notIn', values: ['Cancelled'] };
      const plain = selection({ filters: [own] });
      // The same object back: a canvas saved before bindings existed asks what it always asked.
      expect(selectionWithBindings(plain, [])).toBe(plain);
      expect(selectionWithBindings(plain, undefined)).toBe(plain);
      expect(selectionWithBindings(plain, [{ param: '', member: '' }])).toBe(plain);

      const bound = selection({ filters: [own] });
      selectionWithBindings(bound, [{ param: 'country', member: 'Country' }]);
      expect(bound.filters).toEqual([own], 'the selection the caller holds is untouched');
    });
  });
});
