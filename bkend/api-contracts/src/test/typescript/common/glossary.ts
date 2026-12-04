// The glossary (contracts/common/glossary.json): one name per concept in each layer, today's other names, the
// exceptions and the DSLs' shared keywords, as the rule tests read them.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const glossaryFile = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'contracts', 'common',
  'glossary.json');

export interface Concept {
  concept: string;
  java: string[];
  rest: string[];
  cli: string[];
  webComponent: string[];
  /** The Groovy DSLs' and data scripts' names. */
  dsl: string[];
  /** Today's other names, by layer (java, rest, cli). */
  otherNames: Record<string, string[]>;
}

export interface Glossary {
  concepts: Concept[];
  decided: Record<string, string>;
  /** Names a layer keeps on purpose, by layer, then by `<where> <name>`, with the reason. */
  exceptions: Record<string, Record<string, string>>;
  dslKeywords: Record<string, string[] | string>;
}

export function glossary(): Glossary {
  const read: Glossary = JSON.parse(readFileSync(glossaryFile, 'utf8'));
  return read;
}
