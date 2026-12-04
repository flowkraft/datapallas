// `npm run report:openapi`: springdoc's OpenAPI spec of the REST API (`/v3/api-docs`), saved for the contracts report
// into target/contracts-report/openapi/rest.json. A separate step that the test run never calls. It uses the server a
// running `npm run server` started, or starts one the same way (on 127.0.0.1 and a free port) and stops it after, and
// signs in with the temporary installation's own API key. Without the file, the report shows the REST API from
// contracts/rest/endpoints.txt alone and says that the spec is missing.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

import { moduleDir, reportDir } from './folders.ts';

interface Address { baseUrl: string; apiKey: string }

const addressFile = `${moduleDir}/target/contract-server.json`;
const STARTUP_SECONDS = 600;

function address(): Address | undefined {
  if (!existsSync(addressFile)) return undefined;
  const read: Address = JSON.parse(readFileSync(addressFile, 'utf8'));
  return read;
}

async function answers(server: Address): Promise<boolean> {
  try {
    return (await fetch(`${server.baseUrl}/api/auth/me`)).ok;
  } catch {
    return false;
  }
}

/** The server `npm run server` started, or one started now; `stop` ends only a server started here. */
async function startedServer(): Promise<{ server: Address; stop: () => void }> {
  const running = address();
  if (running && await answers(running)) return { server: running, stop: () => undefined };
  rmSync(addressFile, { force: true });
  mkdirSync(reportDir, { recursive: true });
  const log = openSync(`${reportDir}/server.log`, 'w');
  const maven = spawn('mvn', ['-q', 'test-compile', 'exec:exec'], { cwd: moduleDir, detached: true, stdio: ['ignore', log, log] });
  const stop = () => {
    if (maven.pid && maven.exitCode === null) process.kill(-maven.pid, 'SIGTERM');
  };
  for (let second = 0; second < STARTUP_SECONDS; second += 2) {
    const started = address();
    if (started && await answers(started)) return { server: started, stop };
    if (maven.exitCode !== null) break;
    await wait(2000);
  }
  stop();
  throw new Error(`The server did not start (${reportDir}/server.log).`);
}

const { server, stop } = await startedServer();
try {
  const answer = await fetch(`${server.baseUrl}/v3/api-docs`, { headers: { 'X-API-Key': server.apiKey } });
  if (!answer.ok) throw new Error(`/v3/api-docs answered ${answer.status}.`);
  const spec: { openapi?: string; paths?: Record<string, unknown> } = await answer.json();
  if (!spec.openapi || !spec.paths) throw new Error('/v3/api-docs answered something that is no OpenAPI spec.');
  mkdirSync(`${reportDir}/openapi`, { recursive: true });
  writeFileSync(`${reportDir}/openapi/rest.json`, `${JSON.stringify(spec, null, 2)}\n`);
  console.log(`springdoc's spec (OpenAPI ${spec.openapi}, ${Object.keys(spec.paths).length} paths) is in `
    + `${reportDir}/openapi/rest.json`);
} finally {
  stop();
}
