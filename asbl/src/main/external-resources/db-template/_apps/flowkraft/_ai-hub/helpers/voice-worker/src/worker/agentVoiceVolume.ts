import { AudioFrame } from '@livekit/rtc-node';

/**
 * Why: a sound made over the agents may be the user, the agents' own echo or a noise, and only Whisper's verdict tells
 * which, seconds later. Pausing the agents until then cut every echo and noise into their sentences (seconds of silence and a lost half word
 * each time). So the agents go on, turned down, until the verdict: an echo or a noise costs a dip in volume, only the user's words stop them
 * (main.ts verdict). The volume slides over VOLUME_SLIDE_MS so the change makes no click; it applies to the frames sent from then on (the
 * room's own queue holds 200 ms more).
 */
const VOLUME_SLIDE_MS = 60;

export class AgentVoiceVolume {
  private readonly turnedDownVolume: number;
  private currentVolume = 1;
  private wantedVolume = 1;

  /** turnedDownVolume: 0..1 of the full volume */
  constructor(turnedDownVolume: number) { this.turnedDownVolume = turnedDownVolume; }

  turnDown() { this.wantedVolume = this.turnedDownVolume; }

  restoreFull() { this.wantedVolume = 1; }

  applyTo(frame: AudioFrame): AudioFrame {
    if (this.currentVolume === 1 && this.wantedVolume === 1) return frame;
    const volumeStepPerSample = 1000 / (VOLUME_SLIDE_MS * frame.sampleRate);
    const samples = new Int16Array(frame.data.length);
    for (let i = 0; i < frame.samplesPerChannel; i++) {
      if (this.currentVolume < this.wantedVolume) this.currentVolume = Math.min(this.wantedVolume, this.currentVolume + volumeStepPerSample);
      else if (this.currentVolume > this.wantedVolume) this.currentVolume = Math.max(this.wantedVolume, this.currentVolume - volumeStepPerSample);
      for (let c = 0; c < frame.channels; c++) samples[i * frame.channels + c] = Math.round(frame.data[i * frame.channels + c] * this.currentVolume);
    }
    return new AudioFrame(samples, frame.sampleRate, frame.channels, frame.samplesPerChannel);
  }
}

/** Installed after the echo gate's tap (main.ts): the gate then compares the microphone with the voice that really left, turned down or not. */
export function sendAgentVoiceThrough(session: unknown, volume: AgentVoiceVolume): boolean {
  const agentAudioSource = (session as { _roomIO?: { participantAudioOutput?: { audioSource?: { captureFrame: (f: AudioFrame) => Promise<void> } } } })._roomIO?.participantAudioOutput?.audioSource;
  if (!agentAudioSource) return false;
  const sendToRoom = agentAudioSource.captureFrame.bind(agentAudioSource);
  agentAudioSource.captureFrame = (frame: AudioFrame) => sendToRoom(volume.applyTo(frame));
  return true;
}
