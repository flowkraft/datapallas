// Argus's folders.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** argus/. */
export const argusDir = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Where Argus writes its page, the tools' pages, their logs and the run's summary. */
export const argusReportDir = join(argusDir, 'target', 'argus-report');
