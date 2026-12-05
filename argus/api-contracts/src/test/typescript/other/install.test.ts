import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const composeFile = join(moduleDir, '..', '..', 'asbl', 'docker', 'docker-compose.yml');
const contractFile = join(moduleDir, 'contracts', 'other', 'install.txt');

interface Service {
  image?: string;
  ports?: string[];
  environment?: string[];
  volumes?: string[];
  restart?: string;
}

interface Compose {
  services: Record<string, Service>;
  networks?: Record<string, { name?: string }>;
}

/** The install as the shipped compose file declares it: a line per service setting, port, variable and folder. */
function installLines(): string[] {
  const compose = parse(readFileSync(composeFile, 'utf8')) as Compose;
  const lines: string[] = [];
  for (const [name, service] of Object.entries(compose.services)) {
    lines.push(`${name} | image ${service.image?.replace(/:[^:/]+$/, ':<version>') ?? '-'}`);
    for (const port of service.ports ?? []) lines.push(`${name} | port ${port}`);
    for (const variable of service.environment ?? []) lines.push(`${name} | environment ${variable}`);
    for (const volume of service.volumes ?? []) lines.push(`${name} | folder ${volume}`);
    lines.push(`${name} | restart ${service.restart ?? '-'}`);
  }
  for (const [name, network] of Object.entries(compose.networks ?? {})) {
    lines.push(`network ${name} | name ${network.name ?? name}`);
  }
  return lines;
}

function contractLines(): string[] {
  return readFileSync(contractFile, 'utf8')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

describe('the Docker install, as asbl/docker/docker-compose.yml declares it', () => {
  it('has exactly the services, ports, settings and folders contracts/other/install.txt writes', () => {
    // given
    const written = contractLines();

    // when
    const declared = installLines();

    // then
    assert.deepEqual(
      declared,
      written,
      'The install changed: customers\' installs keep these ports and folders. If the change is meant, update '
        + 'contracts/other/install.txt in the same commit. '
        + 'AI agents: stop here and show the owner this message; '
        + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).',
    );
  });
});
