import { NextRequest, NextResponse } from 'next/server';
import { allowedConnection, chat2dbHeaders } from '@/lib/chat2db-access';

const CHAT2DB_URL = process.env.CHAT2DB_URL || 'http://flowkraft-ai-hub-chat2db:8888';

/**
 * POST /api/chat2db/connect — Connect to a database.
 * Body: { connection_code: string }. Anything else in it is ignored: the name and the connection details Chat2DB
 * opens are the ones DataPallas returns for this caller and this code (lib/chat2db-access.ts).
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Required, and required to be real: the check below is about a named connection.
    const connectionCode = typeof body?.connection_code === 'string' ? body.connection_code.trim() : '';
    if (!connectionCode) {
      return NextResponse.json({ detail: 'Missing connection_code.' }, { status: 400 });
    }

    const allowed = await allowedConnection(request, connectionCode);
    if ('refusal' in allowed) return allowed.refusal;

    const res = await fetch(`${CHAT2DB_URL}/api/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...chat2dbHeaders() },
      body: JSON.stringify({
        connection_code: connectionCode,
        connection_name: allowed.connection.name,
        dbserver: allowed.connection.dbserver,
      }),
    });

    if (!res.ok) {
      const error = await res.json().catch(() => ({ detail: res.statusText }));
      return NextResponse.json(error, { status: res.status });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (e: any) {
    return NextResponse.json(
      { error: 'Chat2DB backend unreachable', detail: String(e?.message || e) },
      { status: 502 }
    );
  }
}
