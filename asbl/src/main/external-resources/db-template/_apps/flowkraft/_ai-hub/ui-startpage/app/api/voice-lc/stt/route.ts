import { voiceAccountAccess } from '../../../../src/services/letta-code/aiProviders';
import { addLearned, DEFAULT_STT_MODEL, removeLearned, setHintsEnabled, setSttModel, sttHints, type Lang } from '../../../../src/services/voice/hints';

/**
 * The Speech to Text tab (Team & AI Settings): the model, the hints and the words added by hand.
 *   GET ?lang=en|ro|fr -> { hints (the parts, the exact prompt, the model and what it takes), account: { connected, label }, defaultModel }
 *   PUT { model?, enabled?, add?, remove? } -> the same after it
 * The model applies from the next utterance on (the worker reads the hints before each one).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const langOf = (req: Request): Lang => { const l = new URL(req.url).searchParams.get('lang'); return l === 'ro' || l === 'fr' ? l : 'en'; };
function view(lang: Lang) {
  const a = voiceAccountAccess();
  return { hints: sttHints(lang), account: { connected: !!a, label: a?.label ?? 'OpenRouter' }, defaultModel: DEFAULT_STT_MODEL };
}

export async function GET(req: Request) {
  try { return Response.json(view(langOf(req)), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) { return Response.json({ error: (e as Error)?.message || String(e) }, { status: 500 }); }
}

export async function PUT(req: Request) {
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || typeof b !== 'object') return Response.json({ error: 'The request body is not JSON.' }, { status: 400 });
  try {
    if (b.model !== undefined && !setSttModel(String(b.model).trim())) return Response.json({ error: 'Not a model name.' }, { status: 400 });
    if (typeof b.enabled === 'boolean') setHintsEnabled(b.enabled);
    if (typeof b.add === 'string' && !addLearned(b.add)) return Response.json({ error: 'A word or short name, up to 40 characters.' }, { status: 400 });
    if (typeof b.remove === 'string') removeLearned(b.remove);
    return Response.json(view(langOf(req)));
  } catch (e) { return Response.json({ error: (e as Error)?.message || String(e) }, { status: 500 }); }
}
