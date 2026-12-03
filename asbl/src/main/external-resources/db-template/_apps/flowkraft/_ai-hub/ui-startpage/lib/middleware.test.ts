// The Agora's door (middleware.ts) when DataPallas cannot say who is asking: pages still load, this app's API answers 503;
// and an author is still kept off the AI. fetch (DataPallas's /auth/me) is stubbed. Run with
// `npx --yes tsx@4.21.0 --test lib/middleware.test.ts`.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";

const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; });

let asked = 0;
function dataPallas(answer: () => Response | Promise<Response>) {
  asked = 0;
  globalThis.fetch = (async () => { asked++; return answer(); }) as typeof fetch;
}
const get = (path: string) => middleware(new NextRequest(`http://agora.test${path}`, { headers: { cookie: "JSESSIONID=x" } }));
const passed = (res: Response) => res.headers.get("x-middleware-next") === "1";
const me = (capabilities: Record<string, boolean> | null, authenticated = true) =>
  () => Response.json({ authenticated, capabilities });
const AUTHOR = { editReports: true, useAi: false, dashboardsOnly: false };
const ADMIN = { editReports: true, useAi: true, dashboardsOnly: false };

for (const [name, answer] of [
  ["a 500", () => new Response("boom", { status: 500 })],
  ["an unreachable DataPallas", () => { throw new TypeError("fetch failed"); }],
  ["an identity that cannot be read", () => new Response("<html>", { status: 200 })],
  ["an identity without capabilities", me(null)],
] as const) {
  test(`${name}: this app's API answers 503`, async () => {
    dataPallas(answer);
    for (const path of ["/api/explorations/abc", "/api/config?key=gpu.llm.state", "/api/chat2db", "/api/dp/reports"]) {
      const res = await get(path);
      assert.equal(res.status, 503, path);
      assert.ok(!passed(res), path);
    }
  });
  test(`${name}: a page still loads`, async () => {
    dataPallas(answer);
    assert.ok(passed(await get("/explore-data")));
    assert.ok(passed(await get("/")));
  });
}

test("the always-public routes do not ask DataPallas", async () => {
  dataPallas(() => { throw new Error("not asked"); });
  assert.ok(passed(await get("/api/health")));
  assert.ok(passed(await get("/api/dp/auth/me")));
  assert.equal(asked, 0);
});

test("signed out: 401 on the API, the page renders its sign-in form", async () => {
  dataPallas(() => new Response(null, { status: 401 }));
  assert.equal((await get("/api/explorations")).status, 401);
  dataPallas(me({ editReports: false, useAi: false }, false));
  assert.equal((await get("/api/explorations")).status, 401);
  assert.ok(passed(await get("/explore-data")));
});

test("an author: own routes pass, the AI is refused", async () => {
  dataPallas(me(AUTHOR));
  assert.ok(passed(await get("/api/explorations")));
  assert.equal((await get("/api/chat2db")).status, 403);
  assert.equal((await get("/api/gpu-lc/state")).status, 403);
});

test("an administrator passes everywhere", async () => {
  dataPallas(me(ADMIN));
  assert.ok(passed(await get("/api/chat2db")));
  assert.ok(passed(await get("/api/config")));
});

test("a capability that is not sent is a no", async () => {
  dataPallas(me({ editReports: true }));
  assert.ok(passed(await get("/api/explorations")));
  assert.equal((await get("/api/chat2db")).status, 403);
});
