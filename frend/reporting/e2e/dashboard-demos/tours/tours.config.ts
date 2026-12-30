// The e2e configuration of `on-dp-dev.sh`: the spec and the browser are the ones of an e2e run; what a run prepares before its tests is done
// already on a DataPallas that is in use (step-through/skip-preparation.ts).
const e2e = require('../../playwright.config');

module.exports = {
  ...e2e,
  testDir: '../../specs/features',
  testMatch: '**/canvas-dashboard-demos*.spec.ts',
  retries: 0,
  workers: 1,
  reporter: 'line',
  outputDir: '/tmp/tours',
  use: { ...e2e.use, trace: 'off', actionTimeout: 60_000 },
};

if (process.env.TEST_WORKER_INDEX) require('../../step-through/skip-preparation').skipPreparation();
