// Fast checks of how the Apps and Starter Packs cards end the wait of a start that failed, say a start that first builds,
// keep a stop on Stopping until its container is gone, and show a container that fails its health check as an error
// (DockerLifecycleService and the progress the backend keeps for each start): a made-up backend and clock, no app, no server, no browser.
// Named *.unit.ts so the sets (*.spec.ts) never pick it up; run it alone:
//   cd frend/reporting && E2E_SPEC='apps-start-failure\.unit\.ts' npx playwright test --config e2e/playwright.config.ts
import { test, expect } from '@playwright/test';

import { DockerLifecycleService } from '../../../src/app/providers/docker-lifecycle.service';
import { PollingHelper } from '../../../src/app/providers/polling.helper';

let now = 0;
const realNow = Date.now;
const realSetInterval = globalThis.setInterval;
const realClearInterval = globalThis.clearInterval;

test.beforeEach(() => {
  now = 1_000_000;
  Date.now = () => now;
  // The service's 1 s timer is driven by hand here (tick below)
  (globalThis as any).setInterval = () => 1;
  (globalThis as any).clearInterval = () => undefined;
});

test.afterEach(() => {
  Date.now = realNow;
  globalThis.setInterval = realSetInterval;
  globalThis.clearInterval = realClearInterval;
});

/** Lets an ask that was answered finish (the service awaits the answer). */
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** The service, a backend answering with what `progress` holds at the time of each ask, and the clock. */
function setUp() {
  const progress: Record<string, unknown> = {};
  const asks: string[] = [];
  const api = {
    get: async (_url: string, params: { ids: string }) => {
      asks.push(params.ids);
      return { ...progress };
    },
  };
  const lifecycle = new DockerLifecycleService(api as any, {} as any, {} as any);
  const tick = async (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      (lifecycle as any).followTick();
      await settle();
    }
  };
  return { lifecycle, progress, asks, tick };
}

test('a failed start ends the wait, and its reason stays beside the Start button', async () => {
  const { lifecycle, progress, tick } = setUp();
  progress.p1 = { text: 'Building chat2db: step 2 of 7, installing system packages', ageMs: 4000, done: false, failed: false };
  lifecycle.markCommandStart('chat2db');
  lifecycle.followStart('chat2db', 'p1');
  await settle();
  expect(lifecycle.startLine('chat2db')).toBe('Building chat2db: step 2 of 7, installing system packages · 4 s');
  expect(lifecycle.startFailure('chat2db')).toBe('');
  // No container yet and the start still going: Starting (an image may still be downloading)
  expect(lifecycle.resolveNextStatus('chat2db', 'starting', null)).toEqual({ status: 'starting', clearInFlight: false });

  progress.p1 = { text: 'Failed to build (exit code 1)', ageMs: 0, done: true, failed: true };
  await tick(3);
  expect(lifecycle.isCommandInFlight('chat2db')).toBe(false);
  // The next status poll: no container and nothing in flight is Stopped, the button says Start again
  expect(lifecycle.resolveNextStatus('chat2db', 'starting', null)).toEqual({ status: 'stopped', clearInFlight: true });
  expect(lifecycle.startFailure('chat2db')).toBe('Failed to build (exit code 1)');
  // While the card shows it, it stays
  for (let shown = 0; shown < 5; shown++) {
    await tick(50);
    expect(lifecycle.startFailure('chat2db')).toBe('Failed to build (exit code 1)');
  }
});

test('a stop stays Stopping while its container is still up, even when Docker says its health is starting', async () => {
  const { lifecycle } = setUp();
  lifecycle.markCommandStart('postgres');
  // The polls while docker compose stop runs: the container still listed, healthy or (health: starting)
  expect(lifecycle.resolveNextStatus('postgres', 'stopping', 'running')).toEqual({ status: 'stopping', clearInFlight: false });
  expect(lifecycle.resolveNextStatus('postgres', 'stopping', 'starting')).toEqual({ status: 'stopping', clearInFlight: false });
  // The container gone: Stopped, the stop is over and the button says Start again
  expect(lifecycle.resolveNextStatus('postgres', 'stopping', null)).toEqual({ status: 'stopped', clearInFlight: true });
});

test('a start that ended without failing leaves the wait to Docker', async () => {
  const { lifecycle, progress } = setUp();
  progress.p1 = { text: 'Containers are up, waiting for the app to answer', ageMs: 0, done: true, failed: false };
  lifecycle.markCommandStart('grafana');
  lifecycle.followStart('grafana', 'p1');
  await settle();
  expect(lifecycle.isCommandInFlight('grafana')).toBe(true);
  expect(lifecycle.resolveNextStatus('grafana', 'starting', null)).toEqual({ status: 'starting', clearInFlight: false });
  expect(lifecycle.startFailure('grafana')).toBe('');
});

test('a start no card shows is still asked about, less often: a failure while the user is elsewhere ends the wait too', async () => {
  const { lifecycle, progress, asks, tick } = setUp();
  progress.p1 = { text: 'Downloading the image oracle', ageMs: 0, done: false, failed: false };
  lifecycle.markCommandStart('oracle');
  lifecycle.followStart('oracle', 'p1');
  await settle();
  // The user goes elsewhere: no card asks for the line
  await tick(60);
  const before = asks.length;
  await tick(60);
  expect(asks.length - before).toBe(4); // every 15 s instead of every 3 s

  progress.p1 = { text: 'Failed to start the database (exit code 1)', ageMs: 0, done: true, failed: true };
  await tick(15);
  expect(lifecycle.isCommandInFlight('oracle')).toBe(false);
  // No card has shown the reason yet: it waits for one (back 10 minutes later)...
  await tick(600);
  expect(lifecycle.startFailure('oracle')).toBe('Failed to start the database (exit code 1)');
  // ...and once shown, goes when no card has shown it for a minute
  await tick(61);
  expect(lifecycle.startFailure('oracle')).toBe('');

  // A failure no card ever shows is kept 15 minutes
  progress.p2 = { text: 'Failed: Docker did not finish in time', ageMs: 0, done: true, failed: true };
  lifecycle.markCommandStart('mysql');
  lifecycle.followStart('mysql', 'p2');
  await settle();
  await tick(15 * 60 + 1);
  expect(lifecycle.startFailure('mysql')).toBe('');
});

test('a new command for the item drops the earlier start; a late answer about that start changes nothing', async () => {
  const answers: Array<(answer: unknown) => void> = [];
  const api = { get: () => new Promise((resolve) => answers.push(resolve)) };
  const lifecycle = new DockerLifecycleService(api as any, {} as any, {} as any);
  lifecycle.markCommandStart('redis');
  lifecycle.followStart('redis', 'p1'); // its first ask is out...
  lifecycle.markCommandStart('redis'); // ...when Start is clicked again
  lifecycle.followStart('redis', 'p2');
  answers[0]({ p1: { text: 'Failed to start (exit code 1)', ageMs: 0, done: true, failed: true } });
  await settle();
  expect(lifecycle.isCommandInFlight('redis')).toBe(true);
  expect(lifecycle.startFailure('redis')).toBe('');

  // The second start fails too; a Stop (or Start) afterwards ends what it said
  now += 3000;
  (lifecycle as any).followTick();
  now += 3000;
  (lifecycle as any).followTick();
  now += 3000;
  (lifecycle as any).followTick();
  answers[answers.length - 1]({ p2: { text: 'Failed to start (exit code 1)', ageMs: 0, done: true, failed: true } });
  await settle();
  expect(lifecycle.startFailure('redis')).toBe('Failed to start (exit code 1)');
  lifecycle.markCommandStart('redis');
  expect(lifecycle.startFailure('redis')).toBe('');
});

test('a start that first builds its images says so while it goes on; one that builds nothing does not', async () => {
  const { lifecycle, progress, tick } = setUp();
  progress.p1 = { text: 'Starting…', ageMs: 0, done: false, failed: false, downloadsOrBuildsImages: false };
  lifecycle.markCommandStart('flowkraft-data-canvas');
  lifecycle.followStart('flowkraft-data-canvas', 'p1');
  await settle();
  expect(lifecycle.startDownloadsOrBuildsImages('flowkraft-data-canvas')).toBe(false);

  // The server found an image missing: the start builds first
  progress.p1 = { text: 'Building chat2db: step 2 of 7, installing system packages', ageMs: 0, done: false, failed: false, downloadsOrBuildsImages: true };
  await tick(3);
  expect(lifecycle.startDownloadsOrBuildsImages('flowkraft-data-canvas')).toBe(true);
  // Compose is done, the app is still coming up: still the same start
  progress.p1 = { text: 'Containers are up, waiting for the app to answer', ageMs: 0, done: true, failed: false, downloadsOrBuildsImages: true };
  await tick(3);
  expect(lifecycle.startDownloadsOrBuildsImages('flowkraft-data-canvas')).toBe(true);

  // A new start of it, with every image there
  progress.p2 = { text: 'Containers are up, waiting for the app to answer', ageMs: 0, done: false, failed: false, downloadsOrBuildsImages: false };
  lifecycle.markCommandStart('flowkraft-data-canvas');
  lifecycle.followStart('flowkraft-data-canvas', 'p2');
  await settle();
  expect(lifecycle.startDownloadsOrBuildsImages('flowkraft-data-canvas')).toBe(false);
  expect(lifecycle.startDownloadsOrBuildsImages('never-started')).toBe(false);
});

test('a container that runs but fails its health check is an error, not a Starting that never ends', async () => {
  const { lifecycle, progress, tick } = setUp();
  // The backend says 'error' for a running container whose health check fails ("Up 12 hours (unhealthy)")
  const unhealthy = PollingHelper.mapBackendStatusToUiState('error');
  expect(unhealthy).toBe('error');

  // Started by something else (a dev server's own launcher): no start of ours to wait for
  expect(lifecycle.resolveNextStatus('flowkraft-data-canvas', undefined, unhealthy)).toEqual({ status: 'error', clearInFlight: true });
  // A card left on Starting by an earlier poll moves to the error too
  expect(lifecycle.resolveNextStatus('flowkraft-data-canvas', 'starting', unhealthy)).toEqual({ status: 'error', clearInFlight: true });

  // Our own start: Starting while the start command runs, the error once it ended
  progress.p1 = { text: 'Containers are up, waiting for the app to answer', ageMs: 0, done: false, failed: false };
  lifecycle.markCommandStart('chat2db');
  lifecycle.followStart('chat2db', 'p1');
  await settle();
  expect(lifecycle.resolveNextStatus('chat2db', 'starting', unhealthy)).toEqual({ status: 'starting', clearInFlight: false });
  progress.p1 = { text: 'Containers are up, waiting for the app to answer', ageMs: 0, done: true, failed: false };
  await tick(3);
  expect(lifecycle.resolveNextStatus('chat2db', 'starting', unhealthy)).toEqual({ status: 'error', clearInFlight: true });
});
