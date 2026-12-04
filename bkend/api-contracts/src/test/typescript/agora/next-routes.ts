// The Agora's HTTP routes, read from its sources with the TypeScript compiler: every `app/api/**/route.ts`, as the
// path Next.js serves it at and the methods the file exports.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
export const agoraDir = join(moduleDir, '..', '..', 'asbl', 'src', 'main', 'external-resources', 'db-template', '_apps',
  'flowkraft', '_ai-hub', 'ui-startpage');
const apiDir = join(agoraDir, 'app', 'api');

/** The methods Next.js routes to a route file's exports of the same name. */
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

/** The route groups that are the agents' (agents/routes.txt); every other route is the Agora's (agora/routes.txt). */
export const AGENT_GROUPS = ['agents-lc', 'a2a', 'a2a-agent', 'openai', 'voice', 'voice-lc', 'workspaces', 'agent-boards',
  'agent-plans', 'agent-actions'];

/** The names a module exports, with `export function`, `export const` or `export { ... }`. */
function exportedNames(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const names: string[] = [];
  const isExported = (node: ts.Node) => ts.canHaveModifiers(node)
    && (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && isExported(statement)) names.push(statement.name.text);
    if (ts.isVariableStatement(statement) && isExported(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) names.push(declaration.name.text);
      }
    }
    if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const element of statement.exportClause.elements) names.push(element.name.text);
    }
  }
  return names;
}

/** Every route, as `METHOD /api/path` with Next.js's own segment names (`[agentId]`, `[...path]`), sorted. */
export function routeLines(): { group: string; line: string }[] {
  return readdirSync(apiDir, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.split(sep).at(-1) === 'route.ts')
    .flatMap((file) => {
      const path = `/api/${relative(apiDir, join(apiDir, dirname(file))).split(sep).join('/')}`;
      return exportedNames(join(apiDir, file))
        .filter((name) => METHODS.includes(name))
        .map((method) => ({ group: path.split('/')[2], line: `${method} ${path}` }));
    })
    .sort((a, b) => a.line.localeCompare(b.line));
}

/** The lines of a contract file: blank lines and `#` comments left out. */
export function contractLines(name: string): string[] {
  return readFileSync(join(moduleDir, 'contracts', name), 'utf8').split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line !== '' && !line.startsWith('#'));
}
