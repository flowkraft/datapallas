// `npm run report:routes`: an OpenAPI file for the Agora's routes and one for the agents' routes, written from
// contracts/agora/routes.txt and contracts/agents/routes.txt into target/contracts-report/openapi/agora.json and
// agents.json, so the report shows them in Swagger UI like the REST API. The contracts hold each route's method and
// path only, so the files describe no bodies or answers.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { moduleDir, reportDir } from './folders.ts';

interface Operation {
  summary: string;
  tags: string[];
  parameters: { name: string; in: 'path'; required: true; description: string; schema: { type: 'string' } }[];
  responses: { default: { description: string } };
}

/** `METHOD /api/path` lines of a routes file. */
function routes(file: string): { method: string; path: string }[] {
  return readFileSync(join(moduleDir, 'contracts', file), 'utf8').split('\n')
    .map((line) => line.split(' | ')[0].trim())
    .filter((line) => /^[A-Z]+ \//.test(line))
    .map((line) => {
      const [method, path] = line.split(' ');
      return { method: method.toLowerCase(), path };
    });
}

/** Next.js's segments as OpenAPI path parameters: `[agentId]`, `[...path]` and `[[...path]]` become `{name}`. */
const openApiPath = (path: string) => path.replace(/\[{1,2}(?:\.\.\.)?(\w+)\]{1,2}/g, '{$1}');

function operation(method: string, path: string): Operation {
  const parameters = [...path.matchAll(/\[{1,2}(\.\.\.)?(\w+)\]{1,2}/g)]
    .map(([, rest, name]): Operation['parameters'][number] => ({
      name,
      in: 'path',
      required: true,
      description: rest ? 'the rest of the path, slashes included (a Next.js catch-all segment)' : 'a path segment',
      schema: { type: 'string' },
    }));
  return {
    summary: `${method.toUpperCase()} ${path}`,
    tags: [path.split('/')[2] ?? 'api'],
    parameters,
    responses: { default: { description: 'not in the contract yet: the contract holds the method and path only' } },
  };
}

function spec(title: string, file: string) {
  const paths: Record<string, Record<string, Operation>> = {};
  for (const { method, path } of routes(file)) {
    paths[openApiPath(path)] = { ...paths[openApiPath(path)], [method]: operation(method, path) };
  }
  return {
    openapi: '3.1.0',
    info: { title, version: 'contracts', description: `Written from contracts/${file} by npm run report:routes.` },
    paths,
  };
}

mkdirSync(join(reportDir, 'openapi'), { recursive: true });
for (const [name, title, file] of [
  ['agora', "The Agora's routes", 'agora/routes.txt'],
  ['agents', "The agents' routes", 'agents/routes.txt'],
]) {
  const written = spec(title, file);
  writeFileSync(join(reportDir, 'openapi', `${name}.json`), `${JSON.stringify(written, null, 2)}\n`);
  console.log(`${title}: ${Object.keys(written.paths).length} paths in ${join(reportDir, 'openapi', `${name}.json`)}`);
}
