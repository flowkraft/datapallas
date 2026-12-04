// `npm run report:routes`: the OpenAPI files of the Agora's routes and the agents' routes (report/routes-spec.ts),
// written into target/contracts-report/openapi/agora.json and agents.json for other OpenAPI tools. The report itself
// writes the same specs into its Swagger UI pages.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { reportDir } from './folders.ts';
import { routesSpec } from './routes-spec.ts';

mkdirSync(join(reportDir, 'openapi'), { recursive: true });
for (const [name, title, file] of [
  ['agora', "The Agora's routes", 'agora/routes.txt'],
  ['agents', "The agents' routes", 'agents/routes.txt'],
]) {
  const written = routesSpec(title, file);
  writeFileSync(join(reportDir, 'openapi', `${name}.json`), `${JSON.stringify(written, null, 2)}\n`);
  console.log(`${title}: ${Object.keys(written.paths).length} paths in ${join(reportDir, 'openapi', `${name}.json`)}`);
}
