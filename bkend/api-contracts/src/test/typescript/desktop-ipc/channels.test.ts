// The desktop app's IPC channels, read from both sides' sources with the TypeScript compiler: what Electron's main
// process (frend/reporting/app/main.ts) listens to (`ipcMain.on`, `ipcMain.handle`) and sends (`webContents.send`,
// `event.sender.send`), and what the renderer (frend/reporting/src) sends (`ipcRenderer.send`, `invoke`) and listens to
// (`ipcRenderer.on`, `once`). A channel one side has and the other lacks is listed in common/known-departures.json,
// with its reason.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

const moduleDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const desktopApp = join(moduleDir, '..', '..', 'frend', 'reporting');
const TEST = 'desktop-ipc/channels.test.ts';

/** How a side uses a channel: the method of the call that names it. */
type Ways = Map<string, Set<string>>;

/** The calls `<object>.<method>('<channel>', ...)` whose object's text ends with one of these names. */
function channelCalls(files: string[], objects: string[], methods: string[]): Ways {
  const ways: Ways = new Map();
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node): void => {
      const callee = ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) ? node.expression : undefined;
      const named = ts.isCallExpression(node) ? node.arguments[0] : undefined;
      if (callee && named && ts.isStringLiteralLike(named) && methods.includes(callee.name.text)
        && objects.some((name) => callee.expression.getText(source).endsWith(name))) {
        ways.set(named.text, (ways.get(named.text) ?? new Set()).add(callee.name.text));
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return ways;
}

const rendererFiles = () => readdirSync(join(desktopApp, 'src'), { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts')).map((file) => join(desktopApp, 'src', file));

function sides() {
  const main = [join(desktopApp, 'app', 'main.ts')];
  return {
    mainListens: channelCalls(main, ['ipcMain'], ['on', 'once', 'handle', 'handleOnce']),
    mainSends: channelCalls(main, ['webContents', 'sender'], ['send']),
    rendererSends: channelCalls(rendererFiles(), ['ipcRenderer'], ['send', 'sendSync', 'invoke']),
    rendererListens: channelCalls(rendererFiles(), ['ipcRenderer'], ['on', 'once']),
  };
}

const waysOf = (ways: Ways, channel: string) => [...ways.get(channel) ?? []].sort().join(', ') || '-';

/** A line per channel: how main and the renderer use it, `-` for a side that does not. */
function channelLines(): string[] {
  const { mainListens, mainSends, rendererSends, rendererListens } = sides();
  const toMain = [...new Set([...mainListens.keys(), ...rendererSends.keys()])].sort()
    .map((channel) => `to main ${channel} | main ${waysOf(mainListens, channel)} | renderer ${waysOf(rendererSends, channel)}`);
  const toRenderer = [...new Set([...mainSends.keys(), ...rendererListens.keys()])].sort()
    .map((channel) => `to renderer ${channel} | main ${waysOf(mainSends, channel)} | renderer ${waysOf(rendererListens, channel)}`);
  return [...toMain, ...toRenderer];
}

/** What one side has and the other lacks, and a call answered the other way (invoke needs handle, send needs on). */
function gaps(): string[] {
  const { mainListens, mainSends, rendererSends, rendererListens } = sides();
  const found: string[] = [];
  for (const [channel, ways] of mainListens) {
    if (!rendererSends.has(channel)) found.push(`${channel}: main listens, the renderer never sends to it`);
    const invoked = rendererSends.get(channel)?.has('invoke');
    if (invoked && !ways.has('handle') && !ways.has('handleOnce')) found.push(`${channel}: invoked, main does not handle it`);
  }
  for (const channel of rendererSends.keys()) {
    if (!mainListens.has(channel)) found.push(`${channel}: the renderer sends, main never listens`);
  }
  for (const channel of mainSends.keys()) {
    if (!rendererListens.has(channel)) found.push(`${channel}: main sends, no renderer listens`);
  }
  for (const channel of rendererListens.keys()) {
    if (!mainSends.has(channel)) found.push(`${channel}: the renderer listens, main never sends to it`);
  }
  return found.sort();
}

const contractLines = () => readFileSync(join(moduleDir, 'contracts', 'desktop-ipc', 'channels.txt'), 'utf8')
  .split('\n').map((line) => line.trimEnd()).filter((line) => line !== '' && !line.startsWith('#'));

function listedGaps(): string[] {
  const all: Record<string, Record<string, string>> =
    JSON.parse(readFileSync(join(moduleDir, 'contracts', 'common', 'known-departures.json'), 'utf8'));
  return Object.keys(all[TEST] ?? {}).sort();
}

describe("the desktop app's IPC channels between Electron's main process and the renderer", () => {
  it('are as contracts/desktop-ipc/channels.txt writes them', () => {
    // given
    const written = contractLines();

    // when
    const lines = channelLines();

    // then
    assert.deepEqual(lines, written, 'An IPC channel changed (+ in the code, - in contracts/desktop-ipc/channels.txt). '
      + 'Change main.ts and the renderer together, and the file in the same commit. '
      + 'AI agents: stop here and show the owner this message; '
      + 'change the contract or its test only once the owner says OK (the owner, 2026-12-04).');
  });

  it('match on both sides, but for the departures listed', () => {
    // when
    const found = gaps();

    // then
    assert.deepEqual(found, listedGaps(), 'One side has an IPC channel the other lacks (+ found, - listed in '
      + 'contracts/common/known-departures.json).');
  });
});
