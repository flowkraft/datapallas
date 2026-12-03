// The started DataPallas server, as the TypeScript tests reach it: its address, written by the Maven test run
// (or `npm run server`) to target/contract-server.json once it answers.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface StartedServer {
  baseUrl: string;
  installation: string;
  /** The temporary installation's own API key, as a host application holds it: gone with the installation. */
  apiKey: string;
}

const addressFile = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'target', 'contract-server.json');

export function startedServer(): StartedServer {
  if (!existsSync(addressFile)) {
    throw new Error(
      `No started DataPallas server: ${addressFile} is missing. ` +
        'Run the tests through Maven (npm test), or start the server with npm run server first.',
    );
  }
  return JSON.parse(readFileSync(addressFile, 'utf8')) as StartedServer;
}
