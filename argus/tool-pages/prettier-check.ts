// `prettier --check` has no page of its own: it prints `[warn] <file>` for each file it would format differently, then
// a closing `[warn] Code style issues found ...` line. This reads that list.
import { escape } from '../api-contracts/report/page.ts';
import { page } from '../page/argus-page.ts';

/** The files `prettier --check` would format differently, as it printed them. */
export function unformattedFiles(output: string): string[] {
  return output.split(/\r?\n/).map((line) => /^\[warn\] (.+)$/.exec(line)?.[1]?.trim() ?? '')
    .filter((file) => file && !file.startsWith('Code style issues'));
}

/** An app's page: the files Prettier would format differently. */
export function prettierCheckPage(title: string, files: string[]): string {
  return page(title, `<h1>${escape(title)}</h1>
<p>${files.length} file(s) Prettier would format differently (<code>prettier --check</code>, never written).</p>
${files.length ? `<ul>${files.map((file) => `<li><code>${escape(file)}</code></li>`).join('\n')}</ul>` : ''}`);
}
