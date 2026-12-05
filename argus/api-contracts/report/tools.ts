// The well-established tools the report embeds, pinned and copied into the report folder (no CDN), and the pages that
// show each API with its tool, the data inlined, so the report opens offline by double-click:
// Swagger UI for OpenAPI (the REST API from springdoc, the Agora's and the agents' routes), the AsyncAPI viewer for
// the WebSocket topics and api-viewer's <api-docs> for the web components' Custom Elements Manifest.
// Swagger UI and the AsyncAPI viewer ship standalone bundles, taken from their npm packages (`npm pack`, cached in
// target/report-tools); <api-docs> is bundled from the module's devDependencies with esbuild.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { build } from 'esbuild';

import { moduleDir } from './folders.ts';
import { contractFile, contractsDir } from './sources.ts';

/** The standalone bundles, pinned: the package, its version and the files the report copies. */
const PACKED = {
  'swagger-ui': { spec: 'swagger-ui-dist@5.36.0', files: ['swagger-ui-bundle.js', 'swagger-ui.css'] },
  asyncapi: { spec: '@asyncapi/react-component@3.2.3', files: ['browser/standalone/index.js', 'styles/default.min.css'] },
};

export type Tool = keyof typeof PACKED | 'api-viewer';

/** Each tool copied into `<out>/vendor/<tool>/`, or why it could not be. */
export type Tools = Record<Tool, string | true>;

function run(command: string, args: string[], cwd: string): void {
  // shell: npm is npm.cmd on Windows
  const done = spawnSync(command, args, { cwd, shell: command === 'npm', encoding: 'utf8' });
  if (done.error) throw done.error;
  if (done.status !== 0) throw new Error(`${command} ${args.join(' ')}: ${done.stderr || done.stdout}`.trim());
}

function unpack(tool: keyof typeof PACKED, out: string): void {
  const { spec, files } = PACKED[tool];
  const cache = join(moduleDir, 'target', 'report-tools');
  const tarball = join(cache, `${spec.replace(/^@/, '').replace(/[/@]/g, '-')}.tgz`);
  const unpacked = join(cache, tool);
  mkdirSync(unpacked, { recursive: true });
  if (!existsSync(tarball)) run('npm', ['pack', spec, '--silent', '--pack-destination', cache], moduleDir);
  run('tar', ['-xzf', tarball, '-C', unpacked, ...files.map((file) => `package/${file}`)], moduleDir);
  mkdirSync(join(out, 'vendor', tool), { recursive: true });
  for (const file of files) {
    copyFileSync(join(unpacked, 'package', file), join(out, 'vendor', tool, file.split('/').at(-1) ?? file));
  }
}

async function bundleApiViewer(out: string): Promise<void> {
  await build({
    stdin: { contents: "import '@api-viewer/docs';", resolveDir: moduleDir, loader: 'js' },
    bundle: true,
    format: 'iife',
    minify: true,
    legalComments: 'none',
    outfile: join(out, 'vendor', 'api-viewer', 'api-docs.js'),
    logLevel: 'silent',
  });
}

const why = (error: unknown) => (error instanceof Error ? error.message : String(error)).split('\n')[0];

/** Copies every tool into the report; a tool that cannot be fetched is left out and its page says why. */
export async function copyTools(out: string): Promise<Tools> {
  const tools: Tools = { 'swagger-ui': true, asyncapi: true, 'api-viewer': true };
  const packed: (keyof typeof PACKED)[] = ['swagger-ui', 'asyncapi'];
  for (const tool of packed) {
    try {
      unpack(tool, out);
    } catch (error) {
      tools[tool] = why(error);
    }
  }
  try {
    await bundleApiViewer(out);
  } catch (error) {
    tools['api-viewer'] = why(error);
  }
  return tools;
}

/** JSON inside a <script>: `<` escaped, so no `</script>` in the data ends it. */
const inline = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function page(title: string, head: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(title)}</title>
${head}
<style>body { margin: 0; font-family: system-ui, sans-serif; } .missing { padding: 1rem 1.5rem; color: #8a5a00; }</style>
</head>
<body>
${body}
</body>
</html>
`;
}

const missing = (title: string, reason: string) => page(title, '', `<p class="missing">The viewer is not in this
report (${escape(reason)}). The contract files on the report's page for this API show the same.</p>`);

export function swaggerPage(title: string, spec: unknown, tools: Tools): string {
  if (tools['swagger-ui'] !== true) return missing(title, tools['swagger-ui']);
  return page(title, '<link rel="stylesheet" href="../vendor/swagger-ui/swagger-ui.css">', `<div id="ui"></div>
<script src="../vendor/swagger-ui/swagger-ui-bundle.js"></script>
<script>
SwaggerUIBundle({ spec: ${inline(spec)}, dom_id: '#ui', validatorUrl: null, deepLinking: false,
  docExpansion: 'none', defaultModelsExpandDepth: 0, supportedSubmitMethods: [] });
</script>`);
}

/** An AsyncAPI document from websocket/topics.txt: the STOMP endpoint and each topic the screens subscribe to. */
export function asyncApiDocument(): unknown {
  const lines = contractFile('websocket/topics.txt').lines.map(({ text }) => text.split(' | '));
  const endpoint = lines.find(([head]) => head.startsWith('endpoint '))?.[0].replace('endpoint ', '') ?? '/api/ws';
  const topics = lines.filter(([head]) => head.startsWith('topic ')).map(([head, ways]) => ({
    address: head.replace('topic ', ''), ways, id: head.replace('topic /topic/', ''),
  }));
  return {
    asyncapi: '3.0.0',
    info: {
      title: 'DataPallas WebSocket topics',
      version: 'contracts',
      description: 'Written from contracts/websocket/topics.txt. STOMP over SockJS at the endpoint; the server sends, '
        + "Spring's simple broker relays, the screens subscribe. The messages' shapes are not in the contract yet.",
    },
    servers: { datapallas: { host: 'localhost:9090', protocol: 'stomp', pathname: endpoint,
      description: `the endpoint ${endpoint} (SockJS)` } },
    channels: Object.fromEntries(topics.map(({ id, address, ways }) => [id, {
      address, description: ways, messages: { [id]: { name: id, payload: { type: 'object' } } },
    }])),
    operations: Object.fromEntries(topics.map(({ id, ways }) => [`receive-${id}`, {
      action: 'receive', channel: { $ref: `#/channels/${id}` }, summary: ways,
      messages: [{ $ref: `#/channels/${id}/messages/${id}` }],
    }])),
  };
}

export function asyncApiPage(tools: Tools): string {
  const title = 'WebSocket topics';
  if (tools.asyncapi !== true) return missing(title, tools.asyncapi);
  return page(title, '<link rel="stylesheet" href="../vendor/asyncapi/default.min.css">', `<div id="asyncapi"></div>
<script src="../vendor/asyncapi/index.js"></script>
<script>
AsyncApiStandalone.render({ schema: ${inline(asyncApiDocument())},
  config: { show: { sidebar: false, info: true, servers: true, operations: true, messages: true, schemas: true } } },
  document.getElementById('asyncapi'));
</script>`);
}

export function customElementsPage(tools: Tools): string {
  const title = 'Web components';
  if (tools['api-viewer'] !== true) return missing(title, tools['api-viewer']);
  const manifest: unknown = JSON.parse(readFileSync(join(contractsDir, 'web-components', 'custom-elements.json'), 'utf8'));
  return page(title, '', `<api-docs id="docs"></api-docs>
<script src="../vendor/api-viewer/api-docs.js"></script>
<script>document.getElementById('docs').manifest = ${inline(manifest)};</script>`);
}

/** Writes a view page into `<out>/views/`. */
export function writeView(out: string, name: string, html: string): void {
  mkdirSync(join(out, 'views'), { recursive: true });
  writeFileSync(join(out, 'views', `${name}.html`), html);
}
