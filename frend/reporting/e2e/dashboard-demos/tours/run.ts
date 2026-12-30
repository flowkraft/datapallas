// Runs in the container of `on-dp-dev.sh`: dp-dev and its Agora behind the addresses the tests know, then the tests.
import { spawn } from 'child_process';

import { Caller, openDoor } from '../../step-through/doors';

const DATAPALLAS = 'http://datapallas-dev:9090';
const caller = new Caller(DATAPALLAS);
openDoor(9090, DATAPALLAS, () => caller.signedIn());
openDoor(8440, 'http://datapallas-agora-fe:3000');
spawn('xvfb-run', ['-a', process.execPath, 'node_modules/@playwright/test/cli.js', 'test', '-c', 'e2e/dashboard-demos/tours/tours.config.ts'], { stdio: 'inherit' })
  .on('exit', (code) => process.exit(code ?? 1));
