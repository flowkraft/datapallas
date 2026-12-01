import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { SystemService } from './system.service';
import { StateStoreService } from './state-store.service';
import { PollingHelper } from './polling.helper';

/** How long the line next to a Starting button says the current action has been going: "12 s", "1 m 40 s", "1 h 2 m". */
export function elapsedText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} m ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} m`;
}

/** One start being followed: the backend's last text for it, and how old that text was when fetched. */
interface FollowedStart {
  progressId: string;
  text: string;
  ageMs: number;
  fetchedAt: number;
  askedAt: number;
  done: boolean;
}

/**
 * Shared Docker lifecycle service — single source of truth for Docker container
 * start/stop commands issued from the UI. Used by both AppsManagerService and
 * StarterPacksComponent (apps and starter packs go through the same backend path).
 *
 * Owns:
 * - In-flight command tracking (so polling can preserve transitional states)
 * - The execute endpoint wrapper
 * - The status-resolution guard logic (preserve 'starting'/'stopping' until Docker
 *   truly reflects the new state — protects long-startup containers like Oracle
 *   from flipping back to 'stopped' mid-transition)
 * - Docker daemon status sync (isDockerInstalled/isDockerDaemonRunning/version)
 * - The one-line progress next to a Starting button (what Docker is doing now, refreshed every few seconds)
 */
@Injectable({ providedIn: 'root' })
export class DockerLifecycleService {
  private commandsInFlight = new Set<string>();

  private followedStarts = new Map<string, FollowedStart>();
  private followTimer: ReturnType<typeof setInterval> | null = null;
  private followTicks = 0;
  private followPolling = false;
  // Moves once a second, so a line stays the same within one change-detection pass
  private followNow = Date.now();

  constructor(
    private apiService: ApiService,
    private systemService: SystemService,
    private stateStore: StateStoreService,
  ) {}

  /**
   * Fetch authoritative Docker status from the backend and update the shared
   * stateStore. Only overwrites values when the backend returns valid booleans —
   * guards against transient API failures clearing a known-good state.
   */
  async refreshSystemInfo(): Promise<void> {
    try {
      const backendSystemInfo = await this.systemService.getSystemInfo();
      if (!backendSystemInfo) return;

      const dockerSetup = this.stateStore.configSys.sysInfo.setup.docker;

      if (typeof backendSystemInfo.isDockerInstalled === 'boolean') {
        dockerSetup.isDockerInstalled = backendSystemInfo.isDockerInstalled;
      }
      if (typeof backendSystemInfo.isDockerDaemonRunning === 'boolean') {
        dockerSetup.isDockerDaemonRunning = backendSystemInfo.isDockerDaemonRunning;
      }
      dockerSetup.isDockerOk = dockerSetup.isDockerInstalled && dockerSetup.isDockerDaemonRunning;

      if (backendSystemInfo.dockerVersion && backendSystemInfo.dockerVersion !== 'DOCKER_NOT_INSTALLED') {
        dockerSetup.version = backendSystemInfo.dockerVersion;
      }
    } catch (e) {
      // On API failure, keep existing Docker status (don't set isDockerOk = false)
      console.warn('[DockerLifecycle] Failed to fetch backend system info, keeping existing Docker status', e);
    }
  }

  // --- In-flight tracking ---

  markCommandStart(id: string): void {
    this.commandsInFlight.add(id);
  }

  markCommandEnd(id: string): void {
    this.commandsInFlight.delete(id);
  }

  isCommandInFlight(id: string): boolean {
    return this.commandsInFlight.has(id);
  }

  /** Clear all in-flight markers — call when polling reaches max iterations. */
  clearAllInFlight(): void {
    this.commandsInFlight.clear();
  }

  // --- Execute ---

  /**
   * Execute a Docker lifecycle command (start/stop/reprovision).
   * Both apps and starter packs go through /starter-packs/execute on the backend.
   */
  executeCommand(command: string): Promise<any> {
    return this.apiService.post('/system/services/execute', { command });
  }

  // --- The line next to a Starting button ---

  /**
   * Follow what Docker is doing for a start. id: the same id as markCommandStart; progressId: from the
   * execute answer (only a start has one). Without a progressId there is nothing to follow.
   */
  followStart(id: string, progressId: string | null | undefined): void {
    if (!progressId) return;
    this.followNow = Date.now();
    this.followedStarts.set(id, {
      progressId,
      text: '',
      ageMs: 0,
      fetchedAt: this.followNow,
      askedAt: this.followNow,
      done: false,
    });
    if (!this.followTimer) {
      this.followTimer = setInterval(() => this.followTick(), 1000);
    }
    this.pollFollowedStarts();
  }

  /**
   * One short line for a card while it is starting, e.g.
   * "Building chat2db: step 2 of 7, installing system packages · 1 m 40 s"; '' while nothing is known.
   * Asking for it is what keeps a start followed: one nobody shows for a minute is dropped.
   */
  startLine(id: string): string {
    const start = this.followedStarts.get(id);
    if (!start) return '';
    start.askedAt = this.followNow;
    if (!start.text) return '';
    return `${start.text} · ${elapsedText(start.ageMs + (this.followNow - start.fetchedAt))}`;
  }

  private followTick(): void {
    this.followNow = Date.now();
    for (const [id, start] of this.followedStarts) {
      if (this.followNow - start.askedAt > 60_000) this.followedStarts.delete(id);
    }
    if (this.followedStarts.size === 0) {
      clearInterval(this.followTimer!);
      this.followTimer = null;
      return;
    }
    this.followTicks++;
    if (this.followTicks % Math.round(PollingHelper.POLLING_INTERVAL_MS / 1000) === 0) {
      this.pollFollowedStarts();
    }
  }

  /** Asks the backend for the starts some card is showing now; a failed ask keeps the last line. */
  private async pollFollowedStarts(): Promise<void> {
    if (this.followPolling) return;
    const shown = [...this.followedStarts.values()].filter(
      (start) => !start.done && this.followNow - start.askedAt <= 10_000,
    );
    if (shown.length === 0) return;
    this.followPolling = true;
    try {
      const answer = await this.apiService.get('/system/services/progress', {
        ids: shown.map((start) => start.progressId).join(','),
      });
      const fetchedAt = Date.now();
      for (const start of shown) {
        const progress = answer?.[start.progressId];
        if (!progress) {
          // The backend no longer knows this start (restarted): keep what is shown, stop asking
          start.done = true;
          continue;
        }
        if (progress.text) start.text = progress.text;
        start.ageMs = typeof progress.ageMs === 'number' ? progress.ageMs : 0;
        start.fetchedAt = fetchedAt;
        start.done = !!progress.done;
      }
    } catch (e) {
      // Keep the last line; the next tick asks again
    } finally {
      this.followPolling = false;
    }
  }

  // --- Status guard ---

  /**
   * Decide what status to apply given the current UI status and the newly-observed
   * Docker status. Preserves transitional states while a command is in-flight so
   * long-startup containers don't flicker back to 'stopped' / 'running' before
   * Docker actually reflects the new state.
   *
   * @param id              item id (to look up in-flight state)
   * @param currentStatus   current UI status
   * @param dockerStatus    newly-mapped Docker status, or null if no matching container was found
   * @returns status to apply + whether the caller should clear the in-flight marker
   */
  resolveNextStatus(
    id: string,
    currentStatus: string | undefined,
    dockerStatus: string | null,
  ): { status: string; clearInFlight: boolean } {
    const inFlight = this.commandsInFlight.has(id);

    if (dockerStatus === null) {
      // No container in docker ps
      if (inFlight && currentStatus === 'stopping') {
        // Container gone mid-stop → stop completed
        return { status: 'stopped', clearInFlight: true };
      }
      if (inFlight && currentStatus === 'starting') {
        // Start still in-flight (image downloading, container not yet created) — preserve
        return { status: 'starting', clearInFlight: false };
      }
      // No container + no command → truly stopped
      return { status: 'stopped', clearInFlight: true };
    }

    if (inFlight) {
      // docker compose down still running → container reports 'running' but we're mid-stop
      if (currentStatus === 'stopping' && dockerStatus === 'running') {
        return { status: 'stopping', clearInFlight: false };
      }
      // Long startup (Oracle, etc.) → container not yet healthy → preserve 'starting'
      if (currentStatus === 'starting' && dockerStatus === 'stopped') {
        return { status: 'starting', clearInFlight: false };
      }
    }

    const isStable = dockerStatus !== 'starting' && dockerStatus !== 'stopping';
    return { status: dockerStatus, clearInFlight: isStable };
  }
}
