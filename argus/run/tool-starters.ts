// How Argus's command starts a tool: a program with its arguments in a folder (its output appended to the step's log
// and kept for the step that reads it), or ESLint through its API in an app's folder. Argus's tests replace both, so
// no tool starts there. cross-spawn starts `mvn`, `npm` and `npx` the same way on Linux and Windows (on Windows they
// are .cmd files, which Node's own spawn starts only through a shell).
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

import spawn from 'cross-spawn';

import { appEslint, eslintRun } from '../tool-pages/eslint-run.ts';

export interface CommandResult {
  /** The exit code; 127 when the program could not be started. */
  code: number;
  /** What it printed, stdout and stderr together. */
  output: string;
}

export interface CommandOptions {
  cwd: string;
  /** The log the command line and its output are appended to; none keeps the output only in the result. */
  log?: string;
}

export type StartCommand = (command: string, args: string[], options: CommandOptions) => Promise<CommandResult>;

/** Lints `patterns` in `appDir` with the app's own ESLint and ESLint's options `options`: its HTML page and the count. */
export type StartEslint = (appDir: string, options: Record<string, unknown>, patterns: string[]) =>
  Promise<{ html: string; count: number }>;

export interface ToolStarters {
  command: StartCommand;
  eslint: StartEslint;
}

export const startCommand: StartCommand = (command, args, { cwd, log }) => new Promise((resolve) => {
  const chunks: string[] = [];
  const keep = (text: string) => {
    chunks.push(text);
    if (log) appendFileSync(log, text);
  };
  if (log) mkdirSync(dirname(log), { recursive: true });
  keep(`$ ${[command, ...args].join(' ')}    (in ${cwd})\n`);
  let ended = false;
  const end = (code: number) => {
    if (ended) return;
    ended = true;
    resolve({ code, output: chunks.join('') });
  };
  const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout?.setEncoding('utf8').on('data', keep);
  child.stderr?.setEncoding('utf8').on('data', keep);
  child.on('error', (error) => {
    keep(`Could not start ${command}: ${error.message}\n`);
    end(127);
  });
  child.on('close', (code) => end(code ?? 1));
});

export const startEslint: StartEslint = (appDir, options, patterns) =>
  eslintRun(appEslint(appDir), { cwd: appDir, ...options }, patterns);

/** The real ones: Argus's command starts the tools with these. */
export const TOOL_STARTERS: ToolStarters = { command: startCommand, eslint: startEslint };
