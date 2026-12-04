// `npm run report`, also run by the module's Maven package phase: writes target/contracts-report/index.html
// (report/build.ts). It never fails the build: what it cannot do, it says, and it exits 0.
import { join } from 'node:path';

import { buildReport } from './build.ts';
import { reportDir } from './folders.ts';

try {
  const { warnings, results } = await buildReport();
  console.log(`The contracts report is ${join(reportDir, 'index.html')}: ${warnings.length} warnings, `
    + `${results.size} tests with results.`);
} catch (error) {
  console.error(`The contracts report could not be written: ${error instanceof Error ? error.stack : String(error)}`);
}
