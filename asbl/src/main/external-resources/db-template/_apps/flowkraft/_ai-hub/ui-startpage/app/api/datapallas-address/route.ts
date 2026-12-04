/**
 * Where a page outside this app reaches DataPallas: the address the share dialog writes share links and the embed
 * code with (lib/explore-data/share-api.ts, dataPallasAddress).
 *
 * `url` is the DP_PUBLIC_URL setting, when an administrator set it (a reverse proxy, another host name). Without it the
 * browser uses its own host with `port`, the port of the DataPallas address this app is configured with (DP_API_URL),
 * which is right whenever DataPallas and this app are opened on the same machine name.
 */
export function GET() {
  const publicUrl = (process.env.DP_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  const target = new URL(process.env.DP_API_URL || 'http://localhost:9090/api');
  return Response.json(
    { url: publicUrl || null, port: target.port },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
