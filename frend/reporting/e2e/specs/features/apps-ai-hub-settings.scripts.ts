import { ScriptBook } from '../../helpers/scripted-ai-provider';

/**
 * The scripted AI provider's answers for apps-ai-hub-settings.spec.ts. Its journeys ask no agent: the provider serves the
 * account's Test (its twelve models), the models window and a key it refuses.
 */
export const SETTINGS_SCRIPTS: ScriptBook = {
  scripts: [],
  rejectKeys: ['wrong-key-on-purpose'],
};

/** The hub's Speech to Text models list (/api/voice-lc/stt/models), as it answers from OpenRouter: faked in the browser. */
export const STT_MODELS = {
  models: [
    { id: 'openai/whisper-1', name: 'Whisper', description: 'OpenAI Whisper', price: '$0.36 per hour', perSecond: 0.0001, takesPrompt: true, verbose: true },
    { id: 'deepgram/nova-3', name: 'Nova 3', description: 'Deepgram Nova 3', price: '$0.26 per hour', perSecond: 0.000072, takesPrompt: false, verbose: true },
  ],
};

/** "Try them" (/api/voice-lc/stt/try), the hub's answer when both models heard the recording: faked in the browser. */
export const STT_TRY = {
  results: [
    { model: 'openai/whisper-1', text: 'Show me the sales by month.', ms: 900, cost: 0.0004, times: true },
    { model: 'deepgram/nova-3', text: 'Show me the sales by month.', ms: 600, cost: 0.0002, times: true },
  ],
};

/** Vast.ai's machines as the hub's offers list (/api/gpu-lc/offers) gives them, filtered by the card type asked: faked. */
const OFFERS = [
  { id: 101, dph: 0.42, geolocation: 'Germany', country: 'DE', europe: true, reliability: 0.99, down: 900, up: 500, storageCost: 0.1, durationDays: 30, gpuRamGb: 24, diskGb: 120, gpu: 'RTX 4090', fit: 'fast' },
  { id: 102, dph: 0.31, geolocation: 'France', country: 'FR', europe: true, reliability: 0.98, down: 700, up: 400, storageCost: 0.1, durationDays: 30, gpuRamGb: 24, diskGb: 120, gpu: 'RTX 3090', fit: 'fast' },
  { id: 103, dph: 0.18, geolocation: 'Poland', country: 'PL', europe: true, reliability: 0.97, down: 500, up: 300, storageCost: 0.1, durationDays: 30, gpuRamGb: 16, diskGb: 120, gpu: 'RTX 4080', fit: 'good' },
];
export const gpuOffers = (url: URL) => {
  const gpu = url.searchParams.get('gpu') || '';
  const offers = OFFERS.filter((o) => !gpu || o.gpu === gpu);
  const kinds = [...new Set(OFFERS.map((o) => o.gpu))].map((name) => {
    const of = OFFERS.filter((o) => o.gpu === name);
    return { name, count: of.length, from: Math.min(...of.map((o) => o.dph)), fit: of[0].fit };
  });
  return { offers, total: offers.length, page: 1, pages: 1, pageSize: 10, gpus: kinds, maxDph: 2, reserveGb: 20, at: Date.now() };
};
