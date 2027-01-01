// The e2e configuration for going through ONE test by hand (see server.ts). The tests, the window size and the
// browser are the ones of ../playwright.config.ts; what differs is what a person at the wheel needs: nothing times
// out while they look, and nothing is recorded (but see "Take Screenshots", screenshots.ts).
import * as os from 'os';
import * as path from 'path';

import { CANVAS_SPECS } from './code';

const e2e = require('../playwright.config');

module.exports = {
  testDir: '..',
  // the others wipe the installation they run on before every test: only where there is one for them (bench.ts)
  testMatch: process.env.STEP_THROUGH_BENCH ? '**/*.spec.ts' : CANVAS_SPECS.map((name) => `**/${name}`),
  timeout: 0, // Playwright's "somebody is debugging": the tests' own test.setTimeout is then ignored too
  retries: 0,
  workers: 1,
  reporter: 'line',
  outputDir: path.join(os.tmpdir(), 'step-through'),
  // an action on something that never comes says so after a minute, instead of looking busy for ever
  use: { ...e2e.use, trace: 'off', actionTimeout: e2e.use.actionTimeout || 60_000 },
};

// Only in the process that runs the test, before it loads the spec: here every action learns to wait for the person.
if (process.env.TEST_WORKER_INDEX) require('./in-the-test');
