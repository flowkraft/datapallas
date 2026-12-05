// `npm run serve [-- <port>]`: Argus's page, target/argus-report/, served on http://127.0.0.1:<port>/ (8046 when no
// port is given) by Node's own http server, on this machine only; VS Code's Remote SSH forwards the port to the
// browser. The page also opens without it, by double-click on index.html.
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

import { argusReportDir } from './folders.ts';
import { serveFolder } from './static-server.ts';

const DEFAULT_PORT = 8046;

const port = Number(process.argv[2] ?? DEFAULT_PORT);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`Not a port: ${process.argv[2]}`);
  process.exitCode = 2;
} else {
  const server = await serveFolder(argusReportDir, port);
  console.log(`Argus's page (${join(argusReportDir, 'index.html')}): `
    + `http://127.0.0.1:${(server.address() as AddressInfo).port}/  (Ctrl+C stops it)`);
}
