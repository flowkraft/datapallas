// Argus's folders.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** argus/. */
export const argusDir = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Where Argus writes its page, the tools' pages, their logs and the run's summary. */
export const argusReportDir = join(argusDir, 'target', 'argus-report');

/** The repository Argus checks: the folder above argus/. */
export const repoDir = join(argusDir, '..');

/** The Agora's scratch copy, where the prepare step installs its ESLint plugins (nothing is written into db-template). */
export const agoraCopyDir = join(argusDir, 'target', 'agora-copy');
