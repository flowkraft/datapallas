// The static HTML report of the contracts (TODO 17): target/contracts-report/index.html and the pages of the tools it
// embeds (views/), with the tools copied into vendor/. `npm run report` and the module's Maven package phase run it
// (report/report.ts); it reads what the other report steps wrote (springdoc's spec, the CLI help) when they are there.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { reportDir } from './folders.ts';
import { cliHelpFiles, indexHtml, type Inputs } from './page.ts';
import { routesSpec } from './routes-spec.ts';
import { contractFile, results, warnings } from './sources.ts';
import {
  asyncApiPage, copyTools, customElementsPage, swaggerPage, type Tools, writeView,
} from './tools.ts';

/** The REST API as rest/endpoints.txt writes it, in OpenAPI's format, for when springdoc's spec is not there. */
export function endpointsSpec(): unknown {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const { at, text } of contractFile('rest/endpoints.txt').lines) {
    const [call, ...fields] = text.split(' | ');
    const [method, path] = call.split(' ');
    const field = (name: string) => fields.find((one) => one.startsWith(`${name}: `))?.slice(name.length + 2) ?? '-';
    const parameters = [
      ...field('path').split(', ').filter((name) => name !== '-')
        .map((name) => ({ name, in: 'path', required: true, schema: { type: 'string' } })),
      ...field('params').split(', ').filter((name) => name !== '-')
        .map((name) => ({ name: name.replace(/\?$/, ''), in: 'query', required: !name.endsWith('?'),
          schema: { type: 'string' } })),
    ];
    paths[path] = { ...paths[path], [method === 'ANY' ? 'get' : method.toLowerCase()]: {
      summary: text.split(' | ')[0],
      description: `contracts/rest/endpoints.txt:${at}. Body: ${field('body')}. Answer: ${field('answer')}.`,
      tags: [path.split('/')[2] || 'pages'],
      parameters,
      responses: { default: { description: field('answer') } },
    } };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'DataPallas REST API', version: 'contracts', description: 'Written from contracts/rest/'
      + "endpoints.txt: springdoc's spec is not in this report (npm run report:openapi saves it)." },
    paths,
  };
}

/** Writes the report into `out`; `copy: false` leaves the tools out (their pages then say so). */
export async function buildReport(out = reportDir, copy = true): Promise<Inputs> {
  mkdirSync(out, { recursive: true });
  const tools: Tools = copy ? await copyTools(out)
    : { 'swagger-ui': 'left out', asyncapi: 'left out', 'api-viewer': 'left out' };
  const springdocFile = join(reportDir, 'openapi', 'rest.json');
  const springdoc = existsSync(springdocFile);
  const restSpec: unknown = springdoc ? JSON.parse(readFileSync(springdocFile, 'utf8')) : endpointsSpec();
  writeView(out, 'swagger-rest', swaggerPage('REST API', restSpec, tools));
  writeView(out, 'swagger-agora', swaggerPage("The Agora's routes", routesSpec("The Agora's routes", 'agora/routes.txt'),
    tools));
  writeView(out, 'swagger-agents', swaggerPage("The agents' routes", routesSpec("The agents' routes",
    'agents/routes.txt'), tools));
  writeView(out, 'asyncapi', asyncApiPage(tools));
  writeView(out, 'custom-elements', customElementsPage(tools));
  const inputs: Inputs = { results: results(), warnings: warnings(), springdoc, cliHelp: cliHelpFiles() };
  writeFileSync(join(out, 'index.html'), indexHtml(inputs));
  return inputs;
}
