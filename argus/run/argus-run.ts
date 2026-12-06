// Argus's command: the steps (run/argus-steps.ts) one after the other, never stopping at a failed one, then the page,
// also when steps failed. Each result goes into the summary file (target/argus-report/summary.json) as the step
// records it; the run ends with one ARGUS_RESULT line. With step names, only those steps run; `without` leaves steps
// out; either way the summary keeps the last run's results of the steps that did not run.
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildArgusPage } from '../page/argus-page.ts';
import { agoraCopyDir, argusReportDir, repoDir } from '../page/folders.ts';
import { toolLog } from '../page/quality-tools.ts';
import { type PartResult, type PartState, readSummary, type RunSummary, SUMMARY_FILE } from '../page/run-summary.ts';
import { ARGUS_STEPS, type ArgusStep, type StepContext } from './argus-steps.ts';
import { TOOL_STARTERS, type ToolStarters } from './tool-starters.ts';

export interface ArgusRunOptions {
  /** The steps to run, by id; all of them, in their order, when empty. */
  only?: string[];
  /** The steps left out, by id (`npm run all-without-junit`). */
  without?: string[];
  repo?: string;
  out?: string;
  agoraCopy?: string;
  /** How the tools start (the tests give stubs). */
  start?: ToolStarters;
  /** `false` leaves the contracts report's tools out of the page (its pages then say so). */
  copyTools?: boolean;
  /** Where the run's progress lines go. */
  print?: (line: string) => void;
}

export interface ArgusRun {
  summary: RunSummary;
  /** This run's results, in the order they were recorded. */
  results: PartResult[];
  resultLine: string;
  /** 0, or 1 when Argus's page could not be written: a failed tool is recorded, never an exit code. */
  exitCode: number;
}

/** The steps' ids that are not Argus's steps. */
export const unknownSteps = (ids: string[]) => ids.filter((id) => !ARGUS_STEPS.some((step) => step.id === id));

const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');

const resultWords = (result: PartResult) =>
  `${result.tool}/${result.part}=${result.result}${result.count === undefined ? '' : `:${result.count}`}`;

/** `ARGUS_RESULT parts=N ok=N failed=N <tool>/<part>=<ok|rcN>[:<count>] ... exit=<0|1>`. */
export function resultLine(results: PartResult[], exitCode: number): string {
  const ok = results.filter((result) => result.result === 'ok').length;
  return [`ARGUS_RESULT parts=${results.length} ok=${ok} failed=${results.length - ok}`,
    ...results.map(resultWords), `exit=${exitCode}`].join(' ');
}

export async function runArgus(options: ArgusRunOptions = {}): Promise<ArgusRun> {
  const { repo = repoDir, out = argusReportDir, agoraCopy = agoraCopyDir, start = TOOL_STARTERS, copyTools = true,
    print = console.log } = options;
  const only = options.only ?? [];
  const without = options.without ?? [];
  const unknown = unknownSteps([...only, ...without]);
  if (unknown.length) throw new Error(`Not Argus's steps: ${unknown.join(', ')}`);
  const steps: ArgusStep[] = ARGUS_STEPS
    .filter((step) => (!only.length || only.includes(step.id)) && !without.includes(step.id));
  mkdirSync(join(out, 'logs'), { recursive: true });

  const running = new Set(steps.map((step) => step.id));
  const kept = steps.length < ARGUS_STEPS.length
    ? (readSummary(out)?.results ?? []).filter((result) => !running.has(result.tool)) : [];
  const summary: RunSummary = { started: now(), results: kept };
  const commit = await start.command('git', ['rev-parse', '--short=8', 'HEAD'], { cwd: repo });
  if (commit.code === 0) summary.commit = commit.output.split('\n').map((line) => line.trim()).filter(Boolean).pop();
  const save = () => writeFileSync(join(out, SUMMARY_FILE), `${JSON.stringify(summary, null, 2)}\n`);
  save();

  const results: PartResult[] = [];
  for (const step of steps) {
    print(`--- argus: ${step.id}: ${step.what} ---`);
    const log = join(out, toolLog(step.id));
    rmSync(log, { force: true });
    rmSync(join(out, 'tools', step.id), { recursive: true, force: true });
    const note = (text: string) => appendFileSync(log, `${text}\n`);
    const record = (part: string, result: PartState, count?: number, tool = step.id) => {
      const recorded: PartResult = { tool, part, result, ...(count === undefined ? {} : { count }) };
      for (const list of [summary.results, results]) {
        const at = list.findIndex((one) => one.tool === tool && one.part === part);
        if (at >= 0) list[at] = recorded;
        else list.push(recorded);
      }
      save();
      print(`argus: ${resultWords(recorded)}`);
    };
    const context: StepContext = {
      repo, out, agoraCopy, start, log, note, record,
      resultOf: (tool, part) => summary.results.find((one) => one.tool === tool && one.part === part),
    };
    try {
      await step.run(context);
    } catch (error) {
      note(`Argus's ${step.id} step stopped: ${error instanceof Error ? error.stack : String(error)}`);
    }
    for (const part of step.parts) {
      if (!results.some((one) => one.tool === step.id && one.part === part)) {
        note(`${step.id}: no result for ${part}`);
        record(part, 'rc1');
      }
    }
  }
  summary.finished = now();
  save();

  let exitCode = 0;
  try {
    await buildArgusPage(out, copyTools);
    print(`Argus's page is ${join(out, 'index.html')}`);
  } catch (error) {
    exitCode = 1;
    print(`Argus's page could not be written: ${error instanceof Error ? error.stack : String(error)}`);
  }
  const line = resultLine(results, exitCode);
  print(line);
  return { summary, results, resultLine: line, exitCode };
}
