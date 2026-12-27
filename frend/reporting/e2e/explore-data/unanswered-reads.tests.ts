// What the Canvas asks DataPallas (the real `lib/rb-api.ts`), when the network loses the request before any answer.

import { executeQuery, fetchCube, listCanvases, updateCanvas } from "@/lib/rb-api";

const LOST = "lost";

describe("READS — what got no answer at all is asked once more", () => {
  const realFetch = globalThis.fetch;
  let asked: string[] = [];
  const serverThat = (...does: (typeof LOST | number)[]) => {
    asked = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      asked.push(`${init?.method ?? "GET"} ${url}`);
      const next = does.shift() ?? 200;
      if (next === LOST) throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify([]), { status: next as number });
    }) as typeof fetch;
  };
  afterEach(() => { globalThis.fetch = realFetch; });

  it("the list of canvases comes with the second try, and there is no third", async () => {
    serverThat(LOST, 200);
    expect(await listCanvases()).toEqual([]);
    expect(asked).toEqual(["GET /api/dp/canvases", "GET /api/dp/canvases"]);
    serverThat(LOST, LOST, 200);
    await expectAsync(listCanvases()).toBeRejected();
    expect(asked.length).toBe(2);
  });
  it("an answer is an answer: a server that is down is not asked again, and is no empty list", async () => {
    serverThat(503);
    await expectAsync(listCanvases()).toBeRejected();
    expect(asked.length).toBe(1);
  });
  it("what may change something is sent once: a canvas that is saved, and a person's own SQL", async () => {
    serverThat(LOST);
    await expectAsync(updateCanvas("c1", { name: "Sales" })).toBeRejected();
    expect(asked).toEqual(["PUT /api/dp/canvases/c1"]);
    serverThat(LOST);
    await expectAsync(executeQuery("sample", "DELETE FROM orders")).toBeRejected();
    expect(asked).toEqual(["POST /api/dp/queries/run-sql"]);
  });
  it("the fields of a cube are asked for again, too", async () => {
    serverThat(LOST, 200);
    await fetchCube("sales");
    expect(asked.length).toBe(2);
  });
});
