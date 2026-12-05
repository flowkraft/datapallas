// The summary of Argus's last run, target/argus-report/summary.json: Argus's command writes it, one result per tool and
// part as each tool ends, and the page reads it. A tool and part with no result there has not run yet.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** `ok`, or `rc<N>` when the tool ended with exit code N: recorded and shown, never gating. */
export type PartState = 'ok' | `rc${number}`;

/** One tool's result on one part (a Java module or an app). */
export interface PartResult {
  /** The tool's id in QUALITY_TOOLS. */
  tool: string;
  /** The part's id in that tool's parts. */
  part: string;
  result: PartState;
  /** The tool's count of findings on this part, when it counts them. */
  count?: number;
}

export interface RunSummary {
  /** When the run started and, once it is over, when it ended (UTC, ISO 8601). */
  started: string;
  finished?: string;
  /** The commit the run checked. */
  commit?: string;
  results: PartResult[];
}

export const SUMMARY_FILE = 'summary.json';

/** The summary in `reportDir`, or none when Argus has not run there yet. */
export function readSummary(reportDir: string): RunSummary | undefined {
  const file = join(reportDir, SUMMARY_FILE);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as RunSummary : undefined;
}

/** The result of `tool` on `part` in `summary`, or none when it has not run. */
export const resultOf = (summary: RunSummary | undefined, tool: string, part: string): PartResult | undefined =>
  summary?.results.find((result) => result.tool === tool && result.part === part);
