// `npm run page`: writes Argus's page, target/argus-report/index.html, from what the last run left there
// (page/argus-page.ts). Argus's command runs it last; by hand it shows again what is there. It never fails: what it
// lacks, the page says.
import { join } from 'node:path';

import { buildArgusPage } from './argus-page.ts';
import { argusReportDir } from './folders.ts';

try {
  const { groups } = await buildArgusPage();
  console.log(`Argus's page is ${join(argusReportDir, 'index.html')}: the API contracts and ${groups.length} quality tools.`);
} catch (error) {
  console.error(`Argus's page could not be written: ${error instanceof Error ? error.stack : String(error)}`);
}
