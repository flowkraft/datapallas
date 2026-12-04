// The glossary (contracts/common/glossary.json) against the README's section Conventions, whose table it is, and the
// rule behind it: one name per concept, written in each layer's own style.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { type Concept, glossary } from './glossary.ts';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

/** The names a README cell writes: each text in backticks. */
const namesIn = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((found) => found[1]);

/** The rows of the table under "## Conventions": the concept, then each column's cell. */
function readmeRows(): string[][] {
  const readme = readFileSync(join(moduleDir, 'README.md'), 'utf8');
  const lines = readme.slice(readme.indexOf('\n## Conventions')).split('\n');
  const header = lines.findIndex((line) => line.startsWith('| Concept'));
  const end = lines.findIndex((line, at) => at > header && !line.startsWith('|'));
  return lines.slice(header + 2, end).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
}

const glossaryRow = (concept: Concept) => [
  [concept.concept], concept.java, concept.rest, concept.cli, concept.webComponent, concept.dsl,
  Object.values(concept.otherNames).flat().sort(),
];

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

describe('the glossary', () => {
  it("is the table of the README's section Conventions", () => {
    // given
    const written = readmeRows().map(([concept, ...cells]) => [[concept], ...cells.slice(0, 5).map(namesIn),
      namesIn(cells[5] ?? '').sort()]);

    // when
    const rows = glossary().concepts.map(glossaryRow);

    // then
    assert.deepEqual(rows, written, "contracts/common/glossary.json and the README's Conventions table differ "
      + '(+ the glossary, - the README): change both in the same commit. '
      + 'AI agents: stop here and show the owner this message; '
      + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).');
  });

  it("writes each concept's id the same in every layer, in each layer's style", () => {
    // when
    const differing = glossary().concepts.flatMap((concept) => {
      const id = concept.java.find((name) => /^[a-z]+Id$/.test(name));
      if (!id) return [];
      return [
        ...concept.webComponent.filter((name) => name !== kebab(id)).map((name) => `${concept.concept}: web component ${name}, not ${kebab(id)}`),
        ...concept.cli.filter((name) => name !== `--${kebab(id)}`).map((name) => `${concept.concept}: CLI ${name}, not --${kebab(id)}`),
        ...concept.rest.filter((path) => !path.includes(`{${id}}`)).map((path) => `${concept.concept}: REST ${path} has no {${id}}`),
      ];
    });

    // then
    assert.deepEqual(differing, [], 'One concept, one name: the same word in every layer, in its own style.');
  });

  it('gives no name to two concepts, and never a name that is also an old name', () => {
    // given
    const concepts = glossary().concepts;
    const named = concepts.flatMap((concept) => concept.java.map((name) => ({ name, concept: concept.concept })));

    // when
    const twice = named.filter((one, at) => named.findIndex((other) => other.name === one.name) !== at);
    const old = named.filter(({ name }) => concepts.some((concept) => (concept.otherNames.java ?? []).includes(name)));

    // then
    assert.deepEqual([...twice, ...old], []);
  });
});
