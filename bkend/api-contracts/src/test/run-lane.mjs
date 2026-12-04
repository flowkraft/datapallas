// Runs one lane of the contract tests against the started server: `node src/test/run-lane.mjs typescript|python`.
// `npm run test:typescript`, `npm run test:python` and the Maven test run (LanesSpec) all run it, so a lane runs
// the same way by hand and in the build, on every machine. A lane first installs what it imports, the way each
// package's own build does, and only when that is missing or older than its package files: so a build machine
// needs only a JDK, Node and Python 3 with venv. The TypeScript lane also builds the web components' bundle its widget
// tests load, when it is missing or older than its sources: the package build (asbl) builds it only later.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const repoDir = join(moduleDir, '..', '..');
const lane = process.argv[2];
const componentsDir = join(repoDir, 'frend', 'rb-webcomponents');
const bundle = join(componentsDir, 'dist', 'rb-webcomponents.umd.js');
/** Where each lane writes its results per test, for the contracts report (report/build.ts). */
const laneReports = join(moduleDir, 'target', 'lane-reports');

/** The npm packages each lane imports: the module's own, the web components' and the Agora's. */
const npmPackages = [
  { dir: moduleDir, install: ['ci'] },
  { dir: componentsDir, install: ['ci'] },
  {
    // no lock file: its Dockerfile installs it this way
    dir: join(repoDir, 'asbl', 'src', 'main', 'external-resources', 'db-template', '_apps', 'flowkraft', '_ai-hub', 'ui-startpage'),
    install: ['install', '--legacy-peer-deps'],
  },
];

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: moduleDir, stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

function modifiedAt(file) {
  return existsSync(file) ? statSync(file).mtimeMs : 0;
}

function installNpmPackages({ dir, install }) {
  const packageFile = ['package-lock.json', 'package.json'].map((name) => join(dir, name)).find(existsSync);
  // npm writes node_modules/.package-lock.json on every install
  if (modifiedAt(join(dir, 'node_modules', '.package-lock.json')) >= modifiedAt(packageFile)) return 0;
  console.log(`Installing the npm packages of ${dir}`);
  // shell: npm is npm.cmd on Windows
  return run('npm', [...install, '--no-audit', '--no-fund'], { cwd: dir, shell: true });
}

/** The last change to what the web components' bundle is built from: its sources and its build's own files. */
function lastSourceChange() {
  const buildFiles = ['package.json', 'package-lock.json', 'vite.config.ts', 'svelte.config.js', 'tsconfig.json',
    'tsconfig.app.json'].map((name) => join(componentsDir, name));
  const sources = readdirSync(join(componentsDir, 'src'), { recursive: true }).map((file) => join(componentsDir, 'src', file));
  return Math.max(...[...buildFiles, ...sources].map(modifiedAt));
}

/** The bundle the widget tests load, built by the components' own `npm run build` when missing or out of date. */
function buildWebComponents() {
  if (modifiedAt(bundle) >= lastSourceChange()) return 0;
  console.log(`Building the web components' bundle ${bundle}`);
  // shell: npm is npm.cmd on Windows
  return run('npm', ['run', 'build'], { cwd: componentsDir, shell: true });
}

function typescriptLane() {
  for (const npmPackage of npmPackages) {
    const status = installNpmPackages(npmPackage);
    if (status !== 0) return status;
  }
  const built = buildWebComponents();
  if (built !== 0) return built;
  const testsDir = join(moduleDir, 'src', 'test', 'typescript');
  const tests = readdirSync(testsDir, { recursive: true })
    .filter((file) => file.endsWith('.test.ts'))
    .map((file) => join(testsDir, file))
    .sort();
  const tsx = createRequire(join(moduleDir, 'package.json')).resolve('tsx/cli');
  mkdirSync(laneReports, { recursive: true });
  return run(process.execPath, [tsx, '--test', '--test-reporter=spec', '--test-reporter-destination=stdout',
    // relative to the module folder, the lane's working folder: an absolute Windows path is no module specifier
    '--test-reporter=./src/test/lane-results.mjs',
    `--test-reporter-destination=${join(laneReports, 'typescript.json')}`, ...tests]);
}

/** The first Python 3 on this machine that has venv (on Windows `python3` may be the Store's placeholder). */
function systemPython() {
  return ['python3', 'python', 'py'].find(
    (candidate) => spawnSync(candidate, ['-c', 'import venv, ensurepip'], { stdio: 'ignore' }).status === 0,
  );
}

/** The module's Python environment in target/venv, made and kept in step with requirements.txt. */
function venvPython() {
  const venv = join(moduleDir, 'target', 'venv');
  const interpreter = () =>
    [join(venv, 'bin', 'python'), join(venv, 'Scripts', 'python.exe')].find((candidate) => existsSync(candidate));
  const requirements = join(moduleDir, 'requirements.txt');
  // what was installed: requirements.txt and the files it includes with -r, as they were
  const wanted = [requirements, ...readFileSync(requirements, 'utf8').split('\n')
    .filter((line) => line.startsWith('-r '))
    .map((line) => join(moduleDir, line.slice(3).trim()))]
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
  const installed = join(venv, 'installed-requirements.txt');
  if (interpreter() && existsSync(installed) && readFileSync(installed, 'utf8') === wanted) return interpreter();

  if (!interpreter()) {
    const python = systemPython();
    if (!python) throw new Error('The Python lane needs Python 3 with venv on the PATH.');
    console.log(`Making the Python environment ${venv}`);
    if (run(python, ['-m', 'venv', venv]) !== 0) throw new Error(`${python} -m venv ${venv} failed`);
  }
  console.log('Installing the packages of requirements.txt');
  if (run(interpreter(), ['-m', 'pip', 'install', '--quiet', '-r', requirements]) !== 0) {
    throw new Error('pip install -r requirements.txt failed');
  }
  writeFileSync(installed, wanted);
  return interpreter();
}

function pythonLane() {
  const python = venvPython();
  mkdirSync(laneReports, { recursive: true });
  return run(python, ['-m', 'pytest', `--junitxml=${join(laneReports, 'python.xml')}`]);
}

/** Not a test lane: ruff over the folders given, from the same Python environment (`npm run lint`). */
function ruff() {
  return run(venvPython(), ['-m', 'ruff', 'check', ...process.argv.slice(3)]);
}

const lanes = { typescript: typescriptLane, python: pythonLane, ruff };
if (!lanes[lane]) {
  console.error(`Usage: node src/test/run-lane.mjs ${Object.keys(lanes).join('|')}`);
  process.exit(2);
}
process.exit(lanes[lane]());
