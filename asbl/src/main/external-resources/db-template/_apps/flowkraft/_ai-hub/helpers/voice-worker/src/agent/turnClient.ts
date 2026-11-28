export type AgentInfo = { key: string; displayName: string; aliases?: string[]; description: string; voiceId: string | null; vocabulary: string[] };

/** The AI Hub's door for the voice worker (/api/voice/worker/*, with the key both make from the LiveKit secret): the agent list, the voice
 * settings, the hints, and the call's brain. The agents' turns are the hub's: the worker only tells it what was heard and played. */
export class AppClient {
  private base: string;
  private apiKey: string;
  constructor(base: string, apiKey: string) { this.base = base; this.apiKey = apiKey; }
  private headers() { return { 'content-type': 'application/json', 'x-api-key': this.apiKey }; }

  async agents(): Promise<AgentInfo[]> {
    const res = await fetch(`${this.base}/api/voice/worker/agents`, { headers: this.headers(), signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`agent list answered ${res.status}`);
    return ((await res.json()) as { agents: AgentInfo[] }).agents;
  }

  /**
   * The voice settings document (engine and voices), or undefined when the AI Hub does not answer: the worker then uses its defaults (espeak).
   * A hub that has just started may take seconds on its first request: three tries, and a warning when the defaults really are used.
   */
  async settings(): Promise<unknown> {
    for (let i = 1; i <= 3; i++) {
      const res = await fetch(`${this.base}/api/voice/worker/settings`, { headers: this.headers(), signal: AbortSignal.timeout(10000) }).catch(() => undefined);
      if (res?.ok) return ((await res.json().catch(() => ({}))) as { doc?: unknown }).doc;
      if (i < 3) await new Promise((r) => setTimeout(r, 1500));
    }
    console.warn('voice settings: the AI Hub did not answer after 3 tries; this call uses the espeak defaults');
    return undefined;
  }

  /**
   * The hint text and the speech to text model chosen in the AI Hub, what that model takes (the prompt, the verbose answer), the own GPU Whisper
   * while one is ready (its address, key, certificate and Opus bitrate; its server takes the prompt and the voice filter), and whether to report
   * each utterance's timing (`stats`); {} when it does not answer.
   */
  async hints(lang: string): Promise<{ prompt?: string; model?: string; takesPrompt?: boolean; verbose?: boolean; stats?: boolean; gpu?: { baseUrl: string; model: string; apiKey: string; ca: string; opusKbps?: number; vad: true } }> {
    const res = await fetch(`${this.base}/api/voice/worker/hints?lang=${lang === 'ro' ? 'ro' : lang === 'fr' ? 'fr' : 'en'}`, { headers: this.headers(), signal: AbortSignal.timeout(5000) }).catch(() => undefined);
    if (!res?.ok) return {};
    const j = (await res.json().catch(() => ({}))) as { prompt?: unknown; model?: unknown; enabled?: unknown; takesPrompt?: unknown; verbose?: unknown; stats?: unknown; gpu?: { baseUrl?: unknown; model?: unknown; apiKey?: unknown; ca?: unknown; opusKbps?: unknown } };
    // the own GPU Whisper, when the AI Hub says one is ready and allowed
    const kbps = Number(j.gpu?.opusKbps);
    const gpu = j.gpu && typeof j.gpu.baseUrl === 'string' && /^https:\/\//.test(j.gpu.baseUrl) && typeof j.gpu.model === 'string' && typeof j.gpu.apiKey === 'string' && typeof j.gpu.ca === 'string' && j.gpu.ca.includes('BEGIN CERTIFICATE')
      ? { baseUrl: j.gpu.baseUrl, model: j.gpu.model, apiKey: j.gpu.apiKey, ca: j.gpu.ca, ...(Number.isFinite(kbps) && (kbps === 0 || (kbps >= 8 && kbps <= 256)) ? { opusKbps: kbps } : {}), vad: true as const } : undefined;
    // hints switched off: an empty prompt (the model gets the audio only)
    return {
      prompt: j.enabled === false ? '' : typeof j.prompt === 'string' && j.prompt ? j.prompt : undefined, model: typeof j.model === 'string' && j.model ? j.model : undefined,
      takesPrompt: typeof j.takesPrompt === 'boolean' ? j.takesPrompt : undefined, verbose: typeof j.verbose === 'boolean' ? j.verbose : undefined, stats: j.stats === true, gpu,
    };
  }

  /** One utterance's timing (no text), for the Whisper GPU's words/second stats while the AI Hub gathers them. Never throws. */
  async sttStats(t: { onGpu: boolean; model: string; words: number; ms: number; seconds: number }): Promise<void> {
    await fetch(`${this.base}/api/voice/worker/stt-stats`, { method: 'POST', headers: this.headers(), body: JSON.stringify(t), signal: AbortSignal.timeout(5000) }).catch(() => {});
  }

  /** One message to the AI Hub's call brain (/api/voice/worker/room): an utterance, a played line, a barge-in. Never throws. */
  async tell(body: Record<string, unknown>): Promise<void> {
    await fetch(`${this.base}/api/voice/worker/room`, { method: 'POST', headers: this.headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(8000) }).catch(() => {});
  }
}
