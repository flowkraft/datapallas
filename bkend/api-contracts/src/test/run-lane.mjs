// Runs one lane of the contract tests against the started server: `node src/test/run-lane.mjs typescript|python`.
// `npm run test:typescript`, `npm run test:python` and the Maven test run (LanesSpec) all run it, so a lane runs
// the same way by hand and in the build, on every machine.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lane = process.argv[2];

function run(command, args) {
  const result = spawnSync(command, args, { cwd: moduleDir, stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

function typescriptLane() {
  const testsDir = join(moduleDir, 'src', 'test', 'typescript');
  const tests = readdirSync(testsDir, { recursive: true })
    .filter((file) => file.endsWith('.test.ts'))
    .map((file) => join(testsDir, file))
    .sort();
  const tsx = createRequire(import.meta.url).resolve('tsx/cli');
  return run(process.execPath, [tsx, '--test', ...tests]);
}

function pythonLane() {
  // where venv puts the interpreter: bin/python, or Scripts/python.exe on Windows
  const python = [join('target', 'venv', 'bin', 'python'), join('target', 'venv', 'Scripts', 'python.exe')]
    .map((relative) => join(moduleDir, relative))
    .find((candidate) => existsSync(candidate));
  if (!python) {
    console.error('No Python environment at target/venv: make it with the packages of requirements.txt.');
    return 1;
  }
  return run(python, ['-m', 'pytest']);
}

const lanes = { typescript: typescriptLane, python: pythonLane };
if (!lanes[lane]) {
  console.error(`Usage: node src/test/run-lane.mjs ${Object.keys(lanes).join('|')}`);
  process.exit(2);
}
process.exit(lanes[lane]());
