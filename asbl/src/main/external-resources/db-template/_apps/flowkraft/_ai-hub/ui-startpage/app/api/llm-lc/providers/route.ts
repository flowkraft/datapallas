import { forgetAccount, providersView, saveAccount, setMainModel } from '../../../../src/services/letta-code/aiProviders';

/**
 * AI Providers (accounts and the agents' main model).
 *   GET  -> the accounts (connected or not; never a key) and the main model
 *   POST { action: "save", id, key?, baseUrl? } | { action: "forget", id } | { action: "main", account, model }
 * A key goes into the key-proxy's file and is never sent back.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try { return Response.json(providersView()); }
  catch (e) { return Response.json({ error: (e as Error)?.message || String(e) }, { status: 500 }); }
}

export async function POST(request: Request) {
  let body: Record<string, unknown> | null;
  try { body = await request.json(); } catch { return Response.json({ error: 'The request body is not JSON.' }, { status: 400 }); }
  try {
    if (body?.action === 'save') return Response.json(saveAccount(String(body.id || ''), { key: typeof body.key === 'string' ? body.key : undefined, baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined }));
    if (body?.action === 'forget') return Response.json(forgetAccount(String(body.id || '')));
    if (body?.action === 'main') {
      const r = await setMainModel(String(body.account || ''), String(body.model || ''));
      return Response.json({ ...providersView(), applied: r });
    }
    return Response.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error)?.message || String(e) }, { status: 400 });
  }
}
