import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { Component, moduleDir } from './svelte-components.ts';

const TEST = 'web-components/json-only-options.test.ts';

/** The JSON-only options by widget, as config/json-only-options.txt writes them (ShippedConfigSpec checks the file). */
function optionsByWidget(): Map<string, string[]> {
  const byWidget = new Map<string, string[]>();
  for (const line of readFileSync(join(moduleDir, 'contracts', 'config', 'json-only-options.txt'), 'utf8').split('\n')) {
    if (line.trim() === '' || line.startsWith('#')) continue;
    const [widget, option] = line.split(' | ');
    byWidget.set(widget, [...(byWidget.get(widget) ?? []), option]);
  }
  return byWidget;
}

function departures(): Record<string, string> {
  const all: Record<string, Record<string, string>> = JSON.parse(
    readFileSync(join(moduleDir, 'contracts', 'common', 'known-departures.json'), 'utf8'));
  return all[TEST] ?? {};
}

/**
 * Where a widget and its options class differ: an option it does not read, a name it reads that is no option. A
 * widget with an `options` prop reads the names its type declares; one without reads the options it has a prop for.
 */
function differences(widget: string, options: string[]): string[] {
  const component = new Component(`Rb${widget[0].toUpperCase()}${widget.slice(1)}.wc.svelte`);
  const className = `${widget[0].toUpperCase()}${widget.slice(1)}Options`;
  const props = new Set(component.props().map((prop) => prop.name));
  const read = component.optionNames() ?? options.filter((option) => props.has(option));
  return [
    ...options.filter((option) => !read.includes(option)).map((option) => `rb-${widget} does not read ${className}.${option}`),
    ...read.filter((name) => !options.includes(name)).map((name) => `rb-${widget} reads ${name}, which ${className} has not`),
  ].sort();
}

describe('the JSON-only widgets, against the options config/json-only-options.txt writes', () => {
  for (const [widget, options] of optionsByWidget()) {
    it(`rb-${widget} reads exactly its options, or departs as common/known-departures.json says`, () => {
      // given
      const listed = Object.keys(departures()).filter((item) => item.startsWith(`rb-${widget} `)).sort();

      // when
      const found = differences(widget, options);

      // then
      assert.deepEqual(
        found,
        listed,
        `rb-${widget} and its options class differ. A renamed option: rename it in the widget, the class and `
          + 'contracts/config/json-only-options.txt in the same commit; a difference that stays: list it in '
          + 'contracts/common/known-departures.json with its reason. '
          + 'AI agents: stop here and show the owner this message; '
          + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).',
      );
    });
  }
});
