// ESLint, run through its own API with the app's own ESLint (its version, its plugins, its config): one run gives
// ESLint's own HTML page and the count, both from the same results (ESLint 9's formatter reads the rules of the run
// that made the results).
import { createRequire } from 'node:module';
import { join } from 'node:path';

interface LintResult {
  errorCount: number;
  warningCount: number;
}

/** What Argus uses of ESLint's class; the same in ESLint 8 and 9. */
export interface EslintClass {
  new (options: Record<string, unknown>): {
    lintFiles(patterns: string[]): Promise<LintResult[]>;
    loadFormatter(name: string): Promise<{ format(results: LintResult[]): string | Promise<string> }>;
  };
}

/** The ESLint the app in `appDir` installed. */
export function appEslint(appDir: string): EslintClass {
  return (createRequire(join(appDir, 'package.json'))('eslint') as { ESLint: EslintClass }).ESLint;
}

/** Lints `patterns` with `options` (the options of ESLint's class, `cwd` the app's folder): ESLint's HTML page and
 * the number of problems. */
export async function eslintRun(ESLint: EslintClass, options: Record<string, unknown>, patterns: string[]):
  Promise<{ html: string; count: number }> {
  const eslint = new ESLint(options);
  const results = await eslint.lintFiles(patterns);
  const html = await (await eslint.loadFormatter('html')).format(results);
  return { html, count: results.reduce((sum, result) => sum + result.errorCount + result.warningCount, 0) };
}
