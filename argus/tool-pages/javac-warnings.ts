// Error Prone and NullAway have no page of their own: they run inside javac and print warnings in the compile's console,
//   [WARNING] /<repo>/bkend/<module>/src/.../Foo.java:[266,22] [NullAway] dereferenced expression x is @Nullable
//       (see http://t.uber.com/nullaway )
// This reads the first line of each, only for the checks the poms turn on (DefaultCharset and NullAway).
import { escape } from '../api-contracts/report/page.ts';
import { page } from '../page/argus-page.ts';

export const ERROR_PRONE_CHECKS = ['DefaultCharset', 'NullAway'];

export interface JavacWarning {
  /** The module under bkend/ the file is in. */
  module: string;
  /** The file, from the repository's root. */
  file: string;
  line: number;
  column: number;
  check: string;
  message: string;
}

const WARNING = /^\[WARNING\]\s+(.+?\.java):\[(\d+),(\d+)\]\s+\[([\w-]+)\]\s+(.*)$/;

/** The warnings of `checks` in a Maven console, each once (a module compiled twice prints them twice). */
export function errorProneWarnings(consoleText: string, checks = ERROR_PRONE_CHECKS): JavacWarning[] {
  const seen = new Set<string>();
  const warnings: JavacWarning[] = [];
  for (const line of consoleText.split(/\r?\n/)) {
    const found = WARNING.exec(line.trimEnd());
    if (!found || !checks.includes(found[4])) continue;
    const path = found[1].replace(/\\/g, '/');
    const from = path.search(/(?:^|\/)bkend\/[^/]+\//);
    const file = from < 0 ? path : path.slice(from).replace(/^\//, '');
    const module = /^bkend\/([^/]+)\//.exec(file)?.[1] ?? '';
    const key = `${file}:${found[2]}:${found[3]}:${found[4]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    warnings.push({ module, file, line: Number(found[2]), column: Number(found[3]), check: found[4],
      message: found[5].trim() });
  }
  return warnings;
}

/** A module's page: its Error Prone and NullAway warnings. */
export function javacWarningsPage(title: string, warnings: JavacWarning[]): string {
  const rows = warnings.map((warning) => `<tr><td><code>${escape(warning.file)}</code></td>`
    + `<td>${warning.line}:${warning.column}</td><td>${escape(warning.check)}</td><td>${escape(warning.message)}</td></tr>`)
    .join('\n');
  return page(title, `<h1>${escape(title)}</h1>
<p>${warnings.length} warning(s) of javac's Error Prone checks ${ERROR_PRONE_CHECKS.map((check) => `[${check}]`)
    .join(' and ')} (warnings only, never an error).</p>
${warnings.length ? `<table><tr><th>File</th><th>Line</th><th>Check</th><th>Warning</th></tr>
${rows}</table>` : ''}`);
}
