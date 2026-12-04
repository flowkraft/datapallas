import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/*
 * The scripted AI provider of the Agora specs (scripted-ai-provider/server.js): started in its own container on the
 * `datapallas` network, which the Agora's containers share, so the hub and Letta Code reach it by name and no host port is
 * published. A spec starts it after the Agora is up, connects BASE_URL with API_KEY as the Other account (AI Providers),
 * and stops it at the end:
 *
 *   await ScriptedAiProvider.start(book);    // or the path of a .json scripts file next to the spec
 *   ...                                      // the journeys; ScriptedAiProvider.useScripts(other) swaps the scripts
 *   ScriptedAiProvider.log();                // what the agents asked and which turn answered
 *   ScriptedAiProvider.stop();
 */

/** A turn of a script (server.js says what each field does). */
export type ScriptedTurn = {
  text?: string | string[];
  thinking?: string;
  /** A { shell } call: the command, run with the shell tool the request offers (Bash for most models). */
  tools?: ({ name: string; arguments?: Record<string, unknown> | string } | { shell: string; description?: string })[];
  error?: { status?: number; message?: string };
  pieces?: number;
  delayMs?: number;
  waitMs?: number;
};
export type ScriptedScript = { name?: string; when: string | string[]; system?: string; turns: ScriptedTurn[] };
export type ScriptBook = { scripts: ScriptedScript[]; default?: ScriptedTurn; models?: string[]; rejectKeys?: string[] };
/** One request, as the provider logged it. */
export type ScriptedRequest = {
  n: number;
  at: string;
  model?: string;
  stream: boolean;
  user: string;
  script: string | null;
  turn: number | null;
  why: string | null;
  /** The tools its turn called. */
  tools: string[];
  error: number | null;
  /** The tools the request offered (the agent's toolset). */
  offered: string[];
};

export class ScriptedAiProvider {
  static readonly CONTAINER = 'datapallas-e2e-scripted-ai';
  static readonly NETWORK = 'datapallas';
  static readonly IMAGE = 'node:22-alpine';
  static readonly PORT = 8080;
  /** The Other account's address, as the spec types it on AI Providers. */
  static readonly BASE_URL = `http://${ScriptedAiProvider.CONTAINER}:${ScriptedAiProvider.PORT}/v1`;
  /** Any key works; this one is a placeholder. */
  static readonly API_KEY = 'scripted-placeholder-key';

  /** Starts it (a container left by an earlier run goes first) with these scripts, and waits until it answers. */
  static async start(book: ScriptBook | string): Promise<void> {
    const c = ScriptedAiProvider.CONTAINER;
    ScriptedAiProvider.docker(['rm', '-f', c], 60_000, true);
    if (ScriptedAiProvider.docker(['network', 'inspect', ScriptedAiProvider.NETWORK], 30_000, true).status !== 0) {
      throw new Error(`No '${ScriptedAiProvider.NETWORK}' Docker network: start the Agora first, then the scripted AI provider.`);
    }
    ScriptedAiProvider.docker(
      ['create', '--name', c, '--network', ScriptedAiProvider.NETWORK, '--label', 'datapallas-e2e=scripted-ai-provider',
        '-e', `PORT=${ScriptedAiProvider.PORT}`, '-e', 'SCRIPTS=/srv/scripts.json', ScriptedAiProvider.IMAGE, 'node', '/srv/server.js'],
      300_000,
    );
    ScriptedAiProvider.docker(['cp', path.join(__dirname, 'scripted-ai-provider', 'server.js'), `${c}:/srv/server.js`], 60_000);
    ScriptedAiProvider.useScripts(book);
    ScriptedAiProvider.docker(['start', c], 60_000);
    const until = Date.now() + 30_000;
    while (Date.now() < until) {
      if (ScriptedAiProvider.ask('/health', true) !== null) return;
      await new Promise((r) => setTimeout(r, 500));
    }
    const logs = ScriptedAiProvider.docker(['logs', '--tail', '30', c], 30_000, true);
    throw new Error(`The scripted AI provider did not answer in 30 s:\n${logs.stdout}${logs.stderr}`);
  }

  /** Gives it other scripts (read from the next request on). */
  static useScripts(book: ScriptBook | string): void {
    const json = typeof book === 'string' ? fs.readFileSync(book, 'utf-8') : JSON.stringify(book, null, 2);
    JSON.parse(json); // a broken file fails here, not at the agent's first turn
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scripted-ai-'));
    const file = path.join(dir, 'scripts.json');
    try {
      fs.writeFileSync(file, json);
      ScriptedAiProvider.docker(['cp', file, `${ScriptedAiProvider.CONTAINER}:/srv/scripts.json`], 60_000);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  /** What it was asked, oldest first. */
  static log(): ScriptedRequest[] {
    return JSON.parse(ScriptedAiProvider.ask('/_scripted/log') ?? '[]');
  }

  static stop(): void {
    ScriptedAiProvider.docker(['rm', '-f', ScriptedAiProvider.CONTAINER], 60_000, true);
  }

  /** Whether its container runs and it answers (/health). */
  static answers(): boolean {
    return ScriptedAiProvider.ask('/health', true) !== null;
  }

  /** GETs a path of it from inside its container (no host port); null when it does not answer and `quiet`. */
  private static ask(urlPath: string, quiet = false): string | null {
    const r = ScriptedAiProvider.docker(
      ['exec', ScriptedAiProvider.CONTAINER, 'wget', '-qO-', `http://127.0.0.1:${ScriptedAiProvider.PORT}${urlPath}`], 30_000, quiet);
    return r.status === 0 ? r.stdout : null;
  }

  private static docker(args: string[], timeout: number, quiet = false) {
    const r = spawnSync('docker', args, { encoding: 'utf-8', timeout });
    if (!quiet && (r.error || r.status !== 0)) {
      throw new Error(`docker ${args.slice(0, 2).join(' ')} failed: ${r.error?.message ?? ''}${r.stderr ?? ''}`);
    }
    return r;
  }
}
