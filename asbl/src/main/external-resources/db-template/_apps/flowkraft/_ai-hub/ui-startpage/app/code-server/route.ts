import { codeServerState, isCodeServerUrl, waitPage } from "@/lib/code-server-state";

export const dynamic = "force-dynamic";

/**
 * /code-server?to=<a Code Server address>: what every link and frame of the Agora that opens the Code Server opens. It
 * goes there when the Code Server is ready, else says why not (being set up, starting, or its setup failed) and, while
 * it may still come, asks again by itself (lib/code-server-state.ts waitPage).
 */
export async function GET(request: Request) {
  const to = new URL(request.url).searchParams.get("to");
  if (!isCodeServerUrl(to)) return new Response("Not a Code Server address", { status: 400 });
  return new Response(waitPage(to, await codeServerState()), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
