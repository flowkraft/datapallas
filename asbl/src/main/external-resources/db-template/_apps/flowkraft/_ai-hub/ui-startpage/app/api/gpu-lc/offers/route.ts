import type { NextRequest } from 'next/server';
import { offersPage } from '../../../../src/services/gpu/offers';

/**
 * GET /api/gpu-lc/offers?profile=<what the machine is for>&precision=&model=&page=&pageSize=&gpu=&europe=1&fresh=1&sort=download&fit=fast,good&used=0:
 * one page of the machines Vast.ai offers for it (the offers chooser of every own GPU; src/services/gpu/offers.ts).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  try {
    return Response.json(await offersPage({
      profile: q.get('profile') || '', precision: q.get('precision') || undefined, model: q.get('model') || undefined, page: Number(q.get('page')) || 1, pageSize: Number(q.get('pageSize')) || 10,
      gpu: q.get('gpu') || undefined, europe: q.get('europe') === '1', fresh: q.get('fresh') === '1', sort: q.get('sort') === 'download' ? 'download' : 'price',
      fit: q.has('fit') ? (q.get('fit') || '').split(',').filter(Boolean) : undefined, used: q.get('used') !== '0',
    }));
  } catch (e) {
    return Response.json({ error: (e as Error)?.message || String(e) }, { status: 502 });
  }
}
