// Spotless has no page of its own: `mvn spotless:check` lists what it would change in Maven's console. This reads that
// list, by Maven project, from the documented message format of the plugin's check goal:
//
//   [ERROR] Failed to execute goal com.diffplug.spotless:spotless-maven-plugin:<v>:check (default-cli) on project
//           <name>: The following files had format violations:
//   [ERROR]     src/main/java/com/x/Foo.java
//   [ERROR]         @@ -10,7 +10,7 @@
//   [ERROR]         -<line Spotless removes>
//   [ERROR]         +<line Spotless writes>
//   [ERROR] Run 'mvn spotless:apply' to fix these violations.
//
// One difference per file and hunk: the hunk's first line and what Spotless would change (its first three changed
// lines); a file listed without a hunk is one difference on line 1. Tolerant on purpose: unknown lines are skipped.
import { escape } from '../api-contracts/report/page.ts';
import { page } from '../page/argus-page.ts';

/** One place Spotless would format differently. */
export interface FormatDifference {
  /** The file, relative to its module. */
  file: string;
  line: number;
  change: string;
}

const PREFIX = /^\[(?:ERROR|WARNING|INFO)\]\s?/;
// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;
const PROJECT = /on project ([\w.-]+): The following files had format violations/;
const FILE = /^\s{2,}(\S.*\.java)\s*$/;
const HUNK = /^\s*@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@/;
const CHANGE = /^\s*([-+])(.*)$/;

/** Spotless's differences in a `spotless:check` console, by Maven project (its artifactId). */
export function spotlessDifferences(consoleText: string): Map<string, FormatDifference[]> {
  const found = new Map<string, FormatDifference[]>();
  let project: string | undefined;
  let file: string | undefined;
  let hunk: { line: number; changes: string[] } | undefined;
  let hunks = 0;

  const differences = () => {
    if (project === undefined) return [];
    if (!found.has(project)) found.set(project, []);
    return found.get(project) ?? [];
  };
  const closeHunk = () => {
    if (file !== undefined && hunk) {
      differences().push({ file, line: hunk.line, change: hunk.changes.slice(0, 3).join(' | ') || 'format differs' });
      hunks += 1;
    }
    hunk = undefined;
  };
  const closeFile = () => {
    closeHunk();
    if (file !== undefined && hunks === 0) differences().push({ file, line: 1, change: 'format differs' });
    file = undefined;
    hunks = 0;
  };

  for (const raw of consoleText.split(/\r?\n/)) {
    const line = raw.replace(ANSI, '').replace(PREFIX, '');
    const projectLine = PROJECT.exec(line);
    if (projectLine) {
      closeFile();
      project = projectLine[1];
      continue;
    }
    const fileLine = FILE.exec(line);
    if (fileLine && project !== undefined && !CHANGE.test(line)) {
      closeFile();
      file = fileLine[1].trim();
      continue;
    }
    const hunkLine = HUNK.exec(line);
    if (hunkLine && file !== undefined) {
      closeHunk();
      hunk = { line: Number(hunkLine[1]), changes: [] };
      continue;
    }
    const changeLine = CHANGE.exec(line);
    if (changeLine && hunk) {
      const text = changeLine[2].trim();
      if (text) hunk.changes.push(`${changeLine[1]} ${text}`.slice(0, 200));
      continue;
    }
    if (line.startsWith('Run ') || line.includes('BUILD') || line.startsWith('---')) {
      closeFile();
      project = undefined;
    }
  }
  closeFile();
  return found;
}

/** A module's page: what Spotless would change, file by file. */
export function spotlessPage(title: string, differences: FormatDifference[]): string {
  const rows = differences.map((difference) => `<tr><td><code>${escape(difference.file)}</code></td>`
    + `<td>${difference.line}</td><td><code>${escape(difference.change)}</code></td></tr>`).join('\n');
  return page(title, `<h1>${escape(title)}</h1>
<p>${differences.length} place(s) Spotless would format differently (<code>mvn spotless:check</code>, never applied).</p>
${differences.length ? `<table><tr><th>File</th><th>Line</th><th>What Spotless would change</th></tr>
${rows}</table>` : ''}`);
}
