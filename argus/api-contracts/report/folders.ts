// The folders the report's scripts read and write.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** argus/api-contracts. */
export const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Where the report and the specs it embeds are written. */
export const reportDir = join(moduleDir, 'target', 'contracts-report');
