// The web components' conventions (the README's Conventions, Web components), checked on their declared API
// (contracts/web-components/custom-elements.json, which declared-api.test.ts checks against the sources): each
// component says its purpose in one line; the same name has the same type everywhere; every data widget has the base
// attributes, sends dataFetched, fetchError and renderError and has reload(params); no glossary old name outside the
// exceptions (common/glossary.json, each with its reason). Today's departures are listed in
// common/known-departures.json, each with its file, line and reason.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { glossary } from '../common/glossary.ts';

const testsDir = dirname(fileURLToPath(import.meta.url));
const moduleDir = join(testsDir, '..', '..', '..', '..');
const repoDir = join(moduleDir, '..', '..');
const TEST = 'web-components/conventions.test.ts';

const BASE_ATTRIBUTES = ['report-id', 'api-base-url', 'embed-token', 'component-id', 'report-params', 'test-mode'];
const EVENTS = ['dataFetched', 'fetchError', 'renderError'];

interface Member { kind: string; name: string; type?: { text: string }; parameters?: { name: string }[] }
interface Declaration { tagName: string; description?: string; attributes: { name: string }[]; members: Member[]; events: { name: string }[] }
interface Manifest { modules: { path: string; declarations: Declaration[] }[] }

interface Widget { path: string; source: string; tag: string; declaration: Declaration }

function widgets(): Widget[] {
  const manifest: Manifest = JSON.parse(readFileSync(join(moduleDir, 'contracts', 'web-components',
    'custom-elements.json'), 'utf8'));
  return manifest.modules.flatMap((module) => module.declarations.map((declaration) => ({
    path: module.path,
    source: readFileSync(join(repoDir, module.path), 'utf8'),
    tag: declaration.tagName,
    declaration,
  })));
}

/** The data widgets: the ones a data-widget test checks against the started server (web-components/rb-*.test.ts). */
const dataWidgetTags = () => readdirSync(testsDir).filter((file) => /^rb-.*\.test\.ts$/.test(file))
  .map((file) => file.replace('.test.ts', ''));

/** Where a prop is declared: `<path>:<line>`. */
function at(widget: Widget, prop: string): string {
  const index = widget.source.search(new RegExp(`export (?:let|const) ${prop}\\b`));
  return index < 0 ? widget.path : `${widget.path}:${widget.source.slice(0, index).split('\n').length}`;
}

const fields = (widget: Widget) => widget.declaration.members.filter((member) => member.kind === 'field');
const typeOf = (member: Member) => (member.type?.text ?? 'any').replace(/\s+/g, ' ').replace(/\bunknown\b/g, 'any');
const camel = (name: string) => name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

function isException(tag: string, name: string): boolean {
  const kept = glossary().exceptions.webComponents ?? {};
  return `${tag} ${name}` in kept || `* ${name}` in kept;
}

/** A name used by several widgets with another type than most of them give it. */
function typeGaps(all: Widget[]): string[] {
  const byName = new Map<string, { widget: Widget; type: string }[]>();
  for (const widget of all) {
    for (const field of fields(widget)) {
      byName.set(field.name, [...byName.get(field.name) ?? [], { widget, type: typeOf(field) }]);
    }
  }
  return [...byName].filter(([name, uses]) => uses.length > 1 && !isException('*', name)).flatMap(([name, all]) => {
    // A widget's own meaning of the name, kept with its reason, is no other type of the same thing.
    const uses = all.filter((use) => !isException(use.widget.tag, name));
    const counted = [...new Set(uses.map((use) => use.type))]
      .map((type) => ({ type, times: uses.filter((use) => use.type === type).length }))
      .sort((a, b) => b.times - a.times || a.type.localeCompare(b.type));
    return uses.filter((use) => use.type !== counted[0].type)
      .map((use) => `${at(use.widget, name)} ${use.widget.tag} ${name}: ${use.type}, elsewhere ${counted[0].type}`);
  });
}

/** What a data widget lacks of the base attributes, events and reload(params). */
function dataWidgetGaps(all: Widget[]): string[] {
  const tags = dataWidgetTags();
  return all.filter((widget) => tags.includes(widget.tag)).flatMap((widget) => {
    const attributes = widget.declaration.attributes.map((attribute) => attribute.name);
    const events = widget.declaration.events.map((event) => event.name);
    const reload = widget.declaration.members.find((member) => member.kind === 'method' && member.name === 'reload');
    const reloadParameters = reload?.parameters?.map((parameter) => parameter.name).join(', ');
    // What a widget does not need for its purpose is a glossary exception, with the reason.
    const lacks = (name: string) => !isException(widget.tag, name);
    return [
      ...BASE_ATTRIBUTES.filter((name) => !attributes.includes(name) && lacks(name)),
      ...EVENTS.filter((name) => !events.includes(name) && lacks(name)),
      ...reloadParameters === 'params' || !lacks('reload(params)') ? [] : ['reload(params)'],
    ].map((name) => `${widget.path} ${widget.tag}: no ${name}`);
  });
}

/** A prop named with one of the glossary's old names (a web component's own name for a concept is not one). */
function oldNameGaps(all: Widget[]): string[] {
  const concepts = glossary().concepts;
  const ownNames = new Set(concepts.flatMap((concept) => concept.webComponent.map(camel)));
  const oldNames = new Set(concepts.flatMap((concept) => concept.otherNames.java ?? [])
    .filter((name) => /^\w+$/.test(name) && !ownNames.has(name)));
  return all.flatMap((widget) => fields(widget)
    .filter((field) => oldNames.has(field.name) && !isException(widget.tag, field.name))
    .map((field) => `${at(widget, field.name)} ${widget.tag} ${field.name}`));
}

function listed(): Record<string, string> {
  const all: Record<string, Record<string, string>> =
    JSON.parse(readFileSync(join(moduleDir, 'contracts', 'common', 'known-departures.json'), 'utf8'));
  return all[TEST] ?? {};
}

/** Every departure found is listed (the last test finds the listed ones that are gone). */
const check = (found: string[], rule: string) => {
  const listedHere = Object.keys(listed()).filter((item) => found.includes(item));
  assert.deepEqual(found.sort(), listedHere.sort(), `A web component departs from the conventions (${rule}; + found, `
    + '- listed in contracts/common/known-departures.json). Align it, or list it with its reason.');
};

describe("the web components' conventions", () => {
  it("say each component's purpose in one line", () => {
    // when
    const without = widgets().filter((widget) => !widget.declaration.description?.trim()).map((widget) => widget.tag);

    // then
    assert.deepEqual(without, [], 'A component without its purpose line: add `<!-- @component <what it is for> -->`.');
  });

  it('give the same name the same type everywhere', () => {
    // when
    const found = typeGaps(widgets());

    // then
    check(found, 'same name, same type');
  });

  it('give every data widget the base attributes, dataFetched, fetchError, renderError and reload(params)', () => {
    // when
    const found = dataWidgetGaps(widgets());

    // then
    check(found, 'the data widgets');
  });

  it("use no glossary old name, but for the glossary's exceptions", () => {
    // when
    const found = oldNameGaps(widgets());

    // then
    check(found, 'no old name');
  });

  it('list each departure once, with its reason, and only departures still found', () => {
    // given
    const all = widgets();
    const found = [...typeGaps(all), ...dataWidgetGaps(all), ...oldNameGaps(all)];

    // when
    const reasons = listed();

    // then
    assert.deepEqual(Object.keys(reasons).sort(), found.sort(), 'contracts/common/known-departures.json lists a '
      + 'departure that is gone (-) or misses one (+): remove what was aligned.');
    assert.deepEqual(Object.entries(reasons).filter(([, reason]) => reason.trim() === '').map(([item]) => item), []);
  });
});
