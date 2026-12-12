# The voice worker (the Agora's calls)

A LiveKit agent (`@livekit/agents`, pinned) that hears and speaks for the Agora in a call: the user's microphone goes through an
echo gate and a voice activity detector (Silero), each utterance to speech to text, its words to the Agora; the hub gives them to
the agent in a turn on its own queue and sends back the sentences to say, which the worker speaks in the agent's voice. The
agents' turns are the hub's: the worker never calls a model of its own.

- **Speech to text:** the key-proxy's `stt` service (an OpenAI-compatible `/audio/transcriptions`, OpenRouter by default), with
  the model the hub names (`deepgram/nova-3` by default, chosen in the Speech to Text tab) and the agents' names and words as
  hints, sent only to the models that take them. While the own GPU Whisper (AI Providers, Own GPUs) is ready, the hub names it
  too and it is tried first; when it fails or is stopped, the account's model answers. The hub writes the worker's key-proxy
  token when an OpenRouter account is connected (AI Providers).
- **Voices:** Piper (the default; local, its voices downloaded into the `datapallas-agora-vw-piper` volume on first use), espeak or the cloud
  (the key-proxy's `tts` service, `/audio/speech`). The engine and each agent's voice come from the hub's voice settings at each
  call's start.
- **Read it aloud:** `POST /say { agent, text }` on port 8082 (inside the stack only, with the key the hub and the worker make from
  the LiveKit secret) returns a WAV in the agent's voice: R in the Agora window.

It reads the LiveKit keys from the `datapallas-agora-lk-keys` volume (`start.sh` waits for them) and everything else from the environment the
compose gives it (`src/config.ts`).

Tests: `npm install && sh tests/run-unit-tests.sh` (fast, no network but a local stub, no model).
