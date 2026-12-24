// "The bench": a DataPallas the tests may do anything to. Most e2e tests empty the folders of the installation they run
// on, change its settings, start and stop its apps; they run here, never on a DataPallas somebody works with.
//
// It runs in a Docker engine of its own (start-on-dp-dev.sh), so the apps, databases and mail server a test starts have
// their usual names and ports and still touch nothing else. The code is dp-dev's: the same Java classes, the screens of
// its `ng serve`, the Agora from the sources. The installation is a copy of the package an e2e run starts from, and it is
// made anew after every test. It runs one test at a time, for server.ts, and says what the test prints and how it ended.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { type ChildProcess, execFile, spawn } from 'child_process';
import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import { promisify } from 'util';

import { newestChange, REPORTING } from './code';
import { openDoor } from './doors';

const { wsServer: WebSocketServer } = require('playwright-core/lib/utilsBundle');
const yaml = require('js-yaml');
const run = promisify(execFile);

const PORT = 8446;
const TESTGROUND = path.join(REPORTING, 'testground');
const INSTALLATION = path.join(TESTGROUND, 'e2e');
const PACKAGES = path.join(REPORTING, '../../asbl/target/package/verified-db-noexe');
/** How dp-dev runs its server, one argument per line; start-on-dp-dev.sh writes it. */
const JAVA_ARGS = path.join(TESTGROUND, 'java.args');
const DATAPALLAS = 'http://localhost:9090';
const OWN_CONTAINER = 'step-through-tests';
const JAVA_STARTS_MS = 180_000;

const packageFolder = (): string => path.join(PACKAGES, fs.readdirSync(PACKAGES).find((name) => name.startsWith('DataPallas'))!);
const seconds = (since: number): string => `${((Date.now() - since) / 1000).toFixed(1)} s`;

// ── The installation ─────────────────────────────────────────────────────────

let java: ChildProcess | null = null;
let madeAt = 0;

async function makeAnew(): Promise<void> {
  const since = Date.now();
  await stopJava();
  const names = (await run('docker', ['ps', '-a', '--format', '{{.Names}}'])).stdout.split('\n').filter((name) => name && name !== OWN_CONTAINER);
  if (names.length) await run('docker', ['rm', '-f', ...names]);
  await run('docker', ['volume', 'prune', '-af']);
  await run('docker', ['network', 'prune', '-f']);

  madeAt = Date.now();
  fs.rmSync(INSTALLATION, { recursive: true, force: true });
  fs.mkdirSync(INSTALLATION, { recursive: true });
  await run('cp', ['-a', `${packageFolder()}/.`, INSTALLATION]);
  // what the launcher writes on a real start; the screens read the Java version from it (scripts-dev/gulp/e2e.js)
  fs.writeFileSync(path.join(INSTALLATION, 'logs/rbsj-exe.log'), [
    'openjdk version "17.0.14" 2025-01-21',
    'OpenJDK Runtime Environment Temurin-17.0.14+7 (build 17.0.14+7)',
    'OpenJDK 64-Bit Server VM Temurin-17.0.14+7 (build 17.0.14+7, mixed mode, sharing)',
    'Started ServerApplication with PID 13404',
  ].join('\n'));
  agoraFromTheSources();
  await startJava();
  console.log(`bench: made anew in ${seconds(since)}`);
}

/** The Agora's own page runs from the sources, as on dp-dev; its other services are the images of the compose file. */
function agoraFromTheSources(): void {
  const file = path.join(INSTALLATION, '_apps/flowkraft/agora/docker-compose.yml');
  const sources = path.join(REPORTING, '../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage');
  const compiled = path.join(TESTGROUND, 'agora-next');
  fs.mkdirSync(compiled, { recursive: true });
  fs.chownSync(compiled, 1001, 65533); // the user of the production image
  const compose: any = yaml.load(fs.readFileSync(file, 'utf8'));
  const page = compose.services['datapallas-agora-fe'];
  Object.assign(page, { image: 'datapallas-agora-fe:dev', user: '1001:65533' });
  Object.assign(page.build, { context: sources, target: 'devserver' });
  page.environment = [...page.environment.filter((line: string) => !line.startsWith('NODE_ENV=')), 'NODE_ENV=development', 'HOME=/tmp'];
  page.volumes = [`${sources}:/app:ro`, '/app/node_modules', `${compiled}:/app/.next`, ...page.volumes];
  fs.writeFileSync(file, yaml.dump(compose, { lineWidth: -1 }));
}

async function startJava(): Promise<void> {
  const log = fs.openSync('/tmp/datapallas.log', 'w');
  const started = (java = spawn('java', [`@${JAVA_ARGS}`], { cwd: INSTALLATION, stdio: ['ignore', log, log] }));
  fs.closeSync(log);
  const until = Date.now() + JAVA_STARTS_MS;
  while (!(await fetch(`${DATAPALLAS}/api/auth/me`).then((answer) => answer.ok, () => false))) {
    if (started.exitCode !== null || Date.now() > until) {
      throw new Error(`The DataPallas of the tests did not start.\n${fs.readFileSync('/tmp/datapallas.log', 'utf8').slice(-1500)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

async function stopJava(): Promise<void> {
  const running = java;
  java = null;
  if (!running || running.exitCode !== null || running.signalCode) return;
  const gone = new Promise((resolve) => running.on('exit', resolve));
  running.kill('SIGKILL');
  await gone;
}

/** The code or the package changed since this DataPallas was made. */
function isOld(): boolean {
  const classpath = fs.readFileSync(JAVA_ARGS, 'utf8').split('\n').find((line) => line.includes('/target/classes'))!.split(':');
  return Math.max(newestChange(packageFolder()), ...classpath.map((at) => (fs.existsSync(at) ? newestChange(at) : 0))) > madeAt;
}

let ready: Promise<void> = Promise.resolve();
/** Made ready ahead, as soon as the last test ended: whoever opens the next one waits less. */
const makeReady = (): Promise<void> => {
  ready = ready.catch(() => {}).then(makeAnew);
  ready.catch((e) => console.error(e));
  return ready;
};

// ── One test ─────────────────────────────────────────────────────────────────

/** What an e2e run gives its tests (asbl/ci/dp-ci.sh, package.json `_custom:playwright-tests-web`). */
const ENVIRONMENT = {
  TEST_ENV: 'web',
  RUNNING_IN_E2E: 'true',
  PORTABLE_EXECUTABLE_DIR: 'testground/e2e',
  TEST_LICENSE_KEY: /_custom:playwright-tests-web":.*?TEST_LICENSE_KEY=(\w+)/.exec(fs.readFileSync(path.join(REPORTING, 'package.json'), 'utf8'))?.[1] ?? '',
  E2E_LICENSE_INSTANCE_ID: 'dp-ci-linux-e2e',
  E2E_CLEAN_STATE_ATTEMPTS: '60',
  E2E_ACTION_TIMEOUT_MS: '300000',
};

/** One at a time: the next one waits until the last one is gone. */
let last: Promise<void> = Promise.resolve();

async function oneTest(line: any, { args, env }: { args: string[]; env: Record<string, string> }): Promise<void> {
  const say = (message: object): void => void (line.readyState === 1 && line.send(JSON.stringify(message)));
  if (line.readyState !== 1) return; // left while it waited
  try {
    await ready.catch(() => {});
    if (!java || java.exitCode !== null || isOld()) await makeReady();
  } catch (e) {
    say({ t: 'out', data: (e as Error).message });
    say({ t: 'closed', code: 1 });
    return;
  }
  if (line.readyState !== 1) return; // left while it was made ready
  const child = spawn(process.execPath, args, { cwd: REPORTING, env: { ...process.env, ...ENVIRONMENT, ...env } });
  for (const from of [child.stdout, child.stderr]) from!.on('data', (data) => say({ t: 'out', data: String(data) }));
  const left = (): void => void child.kill('SIGKILL'); // nothing to clean up: all of it is made anew
  line.on('close', left);
  await new Promise<void>((resolve) => child.on('close', (code) => {
    void makeReady();
    say({ t: 'closed', code });
    resolve();
  }));
}

const sockets = new WebSocketServer({ noServer: true });
const server = http.createServer((_req, res) => res.writeHead(404).end());
server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url ?? '/', 'http://bench').searchParams.get('key') !== process.env.STEP_THROUGH_KEY) return void socket.destroy();
  sockets.handleUpgrade(req, socket, head, (line: any) => line.on('message', (data: Buffer) => {
    last = last.then(() => oneTest(line, JSON.parse(String(data)))).catch((e) => console.error(e));
  }));
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => process.exit(0));

// The address an e2e run has its screens at: dp-dev's `ng serve`, with this DataPallas behind it (proxy.conf.js).
openDoor(4201, (url) => (/^\/(api|rb-webcomponents|geojson|dashboard\/)/.test(url) ? DATAPALLAS : process.env.STEP_THROUGH_SCREENS!));
void makeReady();
server.listen(PORT, () => console.log('bench: listening'));
