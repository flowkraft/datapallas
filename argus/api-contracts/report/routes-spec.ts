// An OpenAPI spec written from a routes contract (contracts/agora/routes.txt, contracts/agents/routes.txt), so the
// report shows those routes in Swagger UI like the REST API. The contracts hold each route's method and path only, so
// the spec describes no bodies or answers.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { moduleDir } from './folders.ts';

interface Parameter { name: string; in: 'path'; required: true; description: string; schema: { type: 'string' } }

interface Operation {
  summary: string;
  tags: string[];
  parameters: Parameter[];
  responses: { default: { description: string } };
}

export interface OpenApiSpec {
  openapi: string;
  info: { title: string; version: string; description: string };
  paths: Record<string, Record<string, Operation>>;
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

const SEGMENT = /\[{1,2}(\.\.\.)?(\w+)\]{1,2}/g;

/** Next.js's segments as OpenAPI path parameters: `[agentId]`, `[...path]` and `[[...path]]` become `{name}`. */
const openApiPath = (path: string) => path.replace(SEGMENT, '{$2}');

function operation(method: string, path: string): Operation {
  const parameters = [...path.matchAll(SEGMENT)].map(([, rest, name]): Parameter => ({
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

/** The spec of one routes contract, `file` relative to contracts/. */
export function routesSpec(title: string, file: string): OpenApiSpec {
  const paths: Record<string, Record<string, Operation>> = {};
  for (const { method, path } of routes(file)) {
    paths[openApiPath(path)] = { ...paths[openApiPath(path)], [method]: operation(method, path) };
  }
  return {
    openapi: '3.1.0',
    info: { title, version: 'contracts', description: `Written from contracts/${file}.` },
    paths,
  };
}
