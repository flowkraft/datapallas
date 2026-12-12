import { execFile, spawnSync } from 'child_process';

/*
 * Kilo Code in the Agora's Code Server (container datapallas-agora-cs), asked the way its chat panel asks: the panel runs
 * Kilo's own CLI, which the extension brings (kilocode.kilo-code-<version>-linux-x64/bin/kilo), so a spec runs that CLI in
 * the container, headless: `kilo run --agent <agent> --format json <message>`. Kilo's config and agent files are the
 * image's (__devcontainer/kilo, ~/.config/kilo): one provider, the hub's Kilo endpoint, an agent file per Agora agent.
 *
 *   const asked = await KiloCode.ask('athena', 'Who answers?');   // { answer, errors, log }
 *   KiloCode.outsideCalls(asked.log);                             // the lines of its log that name a call outside
 *   KiloCode.catalogueFetched();                                  // models.dev's catalogue, saved by a fetch
 */

/** One `kilo run`: its answer (the text parts), its error events, its log (--print-logs). */
export type KiloAsked = { answer: string; errors: string[]; log: string };

export class KiloCode {
  static readonly CONTAINER = 'datapallas-agora-cs';
  /** Where code-server keeps its extensions; the image's built-in ones are copied in at each start. */
  static readonly EXTENSIONS = '/root/.local/share/code-server/extensions';
  /** What Kilo saves after fetching models.dev's catalogue (the image turns that fetch off). */
  static readonly CATALOGUE = '/root/.cache/kilo/models.json';
  /**
   * Kilo's log lines of the calls it makes by itself, each switched off by its config or the image
   * (__devcontainer/kilo/kilo.jsonc, Dockerfile.code-server): the models.dev catalogue, its own gateway's model list
   * (provider kilo), its telemetry (PostHog), its cloud sessions and sharing.
   */
  static readonly OUTSIDE = /models\.dev|posthog|providerID=kilo\b|kilo\.ai|kilosessions|opncd\.ai/i;

  /** Kilo's CLI in the container, once the start has copied the extension in (up to 2 minutes). */
  static async cli(): Promise<string> {
    const until = Date.now() + 120_000;
    for (;;) {
      const r = spawnSync('docker', ['exec', KiloCode.CONTAINER, 'sh', '-c', `ls -d ${KiloCode.EXTENSIONS}/kilocode.kilo-code-*/bin/kilo`],
        { encoding: 'utf-8', timeout: 30_000 });
      const found = (r.stdout ?? '').trim().split('\n').filter(Boolean);
      if (r.status === 0 && found.length) return found[found.length - 1];
      if (Date.now() > until) {
        throw new Error(`No Kilo CLI in ${KiloCode.CONTAINER} under ${KiloCode.EXTENSIONS}: ${r.error?.message ?? ''}${r.stderr ?? ''}`);
      }
      await new Promise((ok) => setTimeout(ok, 2000));
    }
  }

  /** Asks this agent in Kilo; fails when Kilo exits with an error. */
  static async ask(agent: string, message: string, timeout = 300_000): Promise<KiloAsked> {
    const kilo = await KiloCode.cli();
    const args = ['exec', KiloCode.CONTAINER, kilo, 'run', '--agent', agent, '--format', 'json', '--print-logs', message];
    const { code, stdout, stderr } = await new Promise<{ code: number | string | null; stdout: string; stderr: string }>((done) => {
      execFile('docker', args, { encoding: 'utf-8', timeout, maxBuffer: 32 * 1024 * 1024 }, (e, out, err) =>
        done({ code: e ? ((e as { code?: number | string }).code ?? 'killed') : 0, stdout: out ?? '', stderr: err ?? '' }));
    });
    const log = stderr.replace(/\x1b\[[0-9;]*m/g, '');
    const events = stdout.split('\n').filter((l) => l.trim().startsWith('{')).map((l) => {
      try { return JSON.parse(l) as { type?: string; part?: { text?: string }; error?: unknown }; } catch { return {}; }
    });
    const answer = events.filter((e) => e.type === 'text').map((e) => e.part?.text ?? '').join('\n');
    const errors = events.filter((e) => e.type === 'error').map((e) => JSON.stringify(e.error ?? e));
    if (code !== 0) {
      throw new Error(`kilo run --agent ${agent} ended with ${code}${errors.length ? `: ${errors.join('; ')}` : ''}\n` +
        `its answer: ${answer || '(none)'}\nits log, the end:\n${log.split('\n').slice(-25).join('\n')}`);
    }
    return { answer, errors, log };
  }

  /** The lines of a run's log that name a call outside the Agora. */
  static outsideCalls(log: string): string[] {
    return log.split('\n').filter((l) => KiloCode.OUTSIDE.test(l)).map((l) => l.slice(0, 300));
  }

  /** Whether Kilo fetched models.dev's catalogue in this container (it saves it). */
  static catalogueFetched(): boolean {
    return spawnSync('docker', ['exec', KiloCode.CONTAINER, 'test', '-e', KiloCode.CATALOGUE], { timeout: 30_000 }).status === 0;
  }
}
