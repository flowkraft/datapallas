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

/**
 * One start being followed: the backend's last text for it, and how old that text was when fetched. A start the
 * backend says failed keeps its text (the reason) for the card's Start button. downloadsOrBuildsImages: the start
 * first downloads or builds images (the first start, an upgrade, a rebuild), so it takes minutes.
 */
interface FollowedStart {
  progressId: string;
  text: string;
  ageMs: number;
  fetchedAt: number;
  askedAt: number;
  done: boolean;
  failed: boolean;
  failedAt: number;
  failureShown: boolean;
  downloadsOrBuildsImages: boolean;
}

/** How long a failure no card has shown yet is kept for one (the backend keeps an ended start as long). */
const KEEP_UNSHOWN_FAILURE_MS = 15 * 60_000;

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
 * - The one-line progress next to a Starting button (what Docker is doing now, refreshed every few seconds), and
 *   for a start that failed: the end of its wait, and the reason beside the Start button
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
    // A new command for this item: what an earlier start said (or why it failed) no longer applies
    this.followedStarts.delete(id);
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
      failed: false,
      failedAt: 0,
      failureShown: false,
      downloadsOrBuildsImages: false,
    });
    if (!this.followTimer) {
      this.followTimer = setInterval(() => this.followTick(), 1000);
    }
    this.pollFollowedStarts();
  }

  /**
   * One short line for a card while it is starting, e.g.
   * "Building chat2db: step 2 of 7, installing system packages · 1 m 40 s"; '' while nothing is known.
   * Asking for it is what keeps an ended start followed: one nobody shows for a minute is dropped.
   */
  startLine(id: string): string {
    const start = this.followedStarts.get(id);
    if (!start) return '';
    start.askedAt = this.followNow;
    if (!start.text) return '';
    return `${start.text} · ${elapsedText(start.ageMs + (this.followNow - start.fetchedAt))}`;
  }

  /**
   * Why the last start of an item failed, e.g. "Failed to start (exit code 1)", for its card once the wait has
   * ended; '' when it did not fail. Kept until the item gets a new command, or no card has shown it for a minute.
   */
  startFailure(id: string): string {
    const start = this.followedStarts.get(id);
    if (!start || !start.failed) return '';
    start.askedAt = this.followNow;
    start.failureShown = true;
    return start.text;
  }

  /** Whether the start of an item first builds or downloads images, so it takes minutes; false while nothing is known. */
  startDownloadsOrBuildsImages(id: string): boolean {
    const start = this.followedStarts.get(id);
    if (!start) return false;
    start.askedAt = this.followNow;
    return start.downloadsOrBuildsImages;
  }

  private followTick(): void {
    this.followNow = Date.now();
    for (const [id, start] of this.followedStarts) {
      if (this.forgotten(start)) this.followedStarts.delete(id);
    }
    if (this.followedStarts.size === 0) {
      clearInterval(this.followTimer!);
      this.followTimer = null;
      return;
    }
    this.followTicks++;
    const pollEvery = Math.round(PollingHelper.POLLING_INTERVAL_MS / 1000);
    if (this.followTicks % pollEvery === 0) {
      // Starts no card shows now are asked about too, less often: their failure must still end the wait
      this.pollFollowedStarts(this.followTicks % (pollEvery * 5) === 0);
    }
  }

  /**
   * A start still running stays followed, shown or not. An ended one goes once no card has shown it for a minute;
   * a failure no card has shown yet waits for one a while longer.
   */
  private forgotten(start: FollowedStart): boolean {
    if (!start.done) return false;
    if (start.failed && !start.failureShown) return this.followNow - start.failedAt > KEEP_UNSHOWN_FAILURE_MS;
    return this.followNow - start.askedAt > 60_000;
  }

  /**
   * Asks the backend for the running starts some card is showing now (all running ones with includeUnshown); a
   * failed ask keeps the last line. A start it says failed is no longer in flight: the next status poll shows what
   * Docker has (Stopped, or Running after all), and the card shows the reason.
   */
  private async pollFollowedStarts(includeUnshown = false): Promise<void> {
    if (this.followPolling) return;
    const asked = [...this.followedStarts].filter(
      ([, start]) => !start.done && (includeUnshown || this.followNow - start.askedAt <= 10_000),
    );
    if (asked.length === 0) return;
    this.followPolling = true;
    try {
      const answer = await this.apiService.get('/system/services/progress', {
        ids: asked.map(([, start]) => start.progressId).join(','),
      });
      const fetchedAt = Date.now();
      for (const [id, start] of asked) {
        // The item got a new command while this ask was out: the answer is about a start no longer followed
        if (this.followedStarts.get(id) !== start) continue;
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
        start.downloadsOrBuildsImages = !!progress.downloadsOrBuildsImages;
        if (progress.failed && !start.failed) {
          start.failed = true;
          start.failedAt = fetchedAt;
          this.markCommandEnd(id);
        }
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
      // A start is more than its containers: a database start loads the sample data after Docker
      // already reports the container running. The card says Running (and offers Stop) only once
      // the backend says the start command ended. A start that failed or that the backend no
      // longer knows is done, so this never holds a card on Starting.
      const start = this.followedStarts.get(id);
      if (currentStatus === 'starting' && start && !start.done && !start.failed) {
        return { status: 'starting', clearInFlight: false };
      }
      // docker compose stop still running → the container is still up. Docker may report it running or
      // starting (health: starting) on its way down; either way the card stays on Stopping. A stop that
      // turned into Starting here was held on Starting for good once the container was gone (the branch
      // above keeps an in-flight Starting while no container exists).
      if (currentStatus === 'stopping' && (dockerStatus === 'running' || dockerStatus === 'starting')) {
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
