import { monitorEventLoopDelay } from 'node:perf_hooks';
import { redact } from '../config.ts';

/**
 * Diagnostics of one call's job process (one process per call). 2026-10-13 a job process sat 26 s on the CPU (the framework's stall
 * sampler saw only promiseRejectHandler), missed the supervisor's pings and shut itself down as orphaned; the logs could not say why:
 * the worker logged warnings only and the framework logs unhandled rejections at debug level. So, at info/warn level:
 *   - `call stats` once a minute: memory, event loop delay, unhandled rejections, and what the call did in that minute;
 *   - every unhandled promise rejection with its stack (the first ones of each minute, then a count);
 *   - a stall of the event loop (over STALL_MS) with the last things the call did before it;
 *   - the process ending, with the same.
 */
type Logger = { info: (o: object, msg: string) => void; warn: (o: object, msg: string) => void };

const MINUTE_MS = 60_000, STALL_MS = 2_000, RING = 30, REJECTIONS_LOGGED_PER_MINUTE = 5;
const mb = (n: number) => Math.round(n / 1048576);

export class CallDiagnostics {
  private counts: Record<string, number> = {};
  private ring: string[] = [];
  private rejections = 0;
  private rejectionsLogged = 0;
  private readonly t0 = Date.now();
  private readonly loop = monitorEventLoopDelay({ resolution: 20 });
  private timers: ReturnType<typeof setInterval>[] = [];
  /** The framework's SessionHost (it mirrors every session event to the room as a byte stream): its sends and the ones still pending. */
  private host: { tasks?: Set<unknown> } | undefined;
  private hostSends = 0;
  private hostFails = 0;
  private readonly logger: Logger;
  private readonly where: { room: string; agent: string };

  // no parameter properties: Node runs this file by stripping the types, and it refuses them
  constructor(logger: Logger, where: { room: string; agent: string }) { this.logger = logger; this.where = where; }

  /** One thing the call did: counted for the minute line and kept (with its time) for a stall or the end. */
  note(kind: string, detail = '') {
    this.counts[kind] = (this.counts[kind] ?? 0) + 1;
    this.ring.push(`${new Date().toISOString().slice(11, 23)} ${kind}${detail ? ' ' + detail : ''}`);
    if (this.ring.length > RING) this.ring.shift();
  }

  start() {
    this.loop.enable();
    // the framework already listens (at debug level), so this listener changes nothing in how a rejection is handled
    process.on('unhandledRejection', (reason) => {
      this.rejections++;
      if (this.rejectionsLogged >= REJECTIONS_LOGGED_PER_MINUTE) return;
      this.rejectionsLogged++;
      const e = reason instanceof Error ? reason : undefined;
      this.logger.warn({ ...this.where, reason: redact(String(e?.message ?? reason)).slice(0, 500), stack: redact(e?.stack ?? '').slice(0, 2000), last: this.ring.slice(-5) }, 'unhandled promise rejection');
    });
    process.on('uncaughtExceptionMonitor', (err) => { this.logger.warn({ ...this.where, error: redact(String(err?.message ?? err)).slice(0, 500), stack: redact(err?.stack ?? '').slice(0, 2000), last: this.ring.slice(-10) }, 'uncaught exception'); });
    process.on('exit', (code) => { this.logger.warn({ ...this.where, code, ...this.memory(), minutes: this.minutes(), last: this.ring.slice(-15) }, 'job process exiting'); });

    let tick = Date.now();
    this.timers.push(setInterval(() => {
      const now = Date.now(), late = now - tick - 1000;
      tick = now;
      if (late > STALL_MS) this.logger.warn({ ...this.where, stallMs: late, ...this.memory(), last: this.ring.slice(-15) }, 'event loop stalled');
    }, 1000));
    this.timers.push(setInterval(() => this.minute(), MINUTE_MS));
    for (const t of this.timers) t.unref?.();
  }

  /** Counts what the framework's SessionHost sends (2026-10-13: suspected of piling up sends and of the rejection burst behind the freezes). */
  watchSessionHost(host: unknown) {
    const h = host as { tasks?: Set<unknown>; transport?: { sendMessage?: (m: unknown) => Promise<void> } } | undefined;
    if (!h?.transport?.sendMessage) return;
    this.host = h;
    const send = h.transport.sendMessage.bind(h.transport);
    h.transport.sendMessage = (m: unknown) => { this.hostSends++; return send(m).catch((e: unknown) => { this.hostFails++; throw e; }); };
  }

  stop() { for (const t of this.timers) clearInterval(t); this.timers = []; this.loop.disable(); }

  private minutes() { return Math.round((Date.now() - this.t0) / 6000) / 10; }
  private memory() {
    const m = process.memoryUsage();
    return { rssMb: mb(m.rss), heapUsedMb: mb(m.heapUsed), heapTotalMb: mb(m.heapTotal), externalMb: mb(m.external), arrayBuffersMb: mb(m.arrayBuffers) };
  }

  private minute() {
    const ms = (ns: number) => Math.round(ns / 1e6);
    this.logger.info({
      ...this.where, minutes: this.minutes(), ...this.memory(),
      loopP99Ms: ms(this.loop.percentile(99)), loopMaxMs: ms(this.loop.max),
      rejections: this.rejections, did: { ...this.counts },
      ...(this.host ? { hostSends: this.hostSends, hostFails: this.hostFails, hostPending: this.host.tasks?.size ?? -1 } : {}),
    }, 'call stats');
    this.loop.reset();
    this.counts = {};
    this.rejections = 0;
    this.rejectionsLogged = 0;
    this.hostSends = 0;
    this.hostFails = 0;
  }
}
