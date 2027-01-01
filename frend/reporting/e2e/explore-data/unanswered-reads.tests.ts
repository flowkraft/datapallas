// What the Canvas asks DataPallas (the real `lib/rb-api.ts`), when the network loses the request before any answer.

import { deleteCanvas, duplicateCanvas, ensureConnectionTypeLoaded, executeQuery, fetchCube, hasConnectionType, listCanvases, listDemoCanvases, Refused, updateCanvas, whyNotDone } from "@/lib/rb-api";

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
  it("the database behind a connection: no answer is asked for again by the next who needs it, a refusal is an answer", async () => {
    const isKnownAfter = async (connection: string, ...does: (typeof LOST | number)[]) => {
      serverThat(...does);
      await ensureConnectionTypeLoaded(connection);
      return [hasConnectionType(connection), asked.length];
    };
    expect(await isKnownAfter("a", LOST, LOST)).toEqual([false, 2]);
    expect(await isKnownAfter("a", 503)).withContext("a proxy answers for a DataPallas that does not").toEqual([false, 1]);
    expect(await isKnownAfter("a", 200)).toEqual([true, 1]);
    expect(await isKnownAfter("a", 200)).withContext("known, so not asked for again").toEqual([true, 0]);
    expect(await isKnownAfter("b", 403)).toEqual([true, 1]);
  });
  it("a canvas that was not deleted is not said to be, and demos that cannot be read are not said to be missing", async () => {
    serverThat(503, 403, LOST, 503);
    await expectAsync(deleteCanvas("c1")).toBeRejectedWithError("HTTP 503");
    await expectAsync(deleteCanvas("c1")).toBeRejectedWithError("HTTP 403");
    await expectAsync(deleteCanvas("c1")).toBeRejected();
    await expectAsync(listDemoCanvases()).toBeRejected();
    expect(asked.length).withContext("each once").toBe(4);
  });
  it("a copy of a canvas is one save with everything in it: one that is refused leaves no empty copy behind", async () => {
    const sent: unknown[] = [];
    const canvas = { id: "c1", name: "Sales", description: null, connectionId: "sample", state: '{"widgets":[{"id":"w1"}]}', exportedReportCode: "sales" };
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      sent.push(`${init?.method ?? "GET"} ${url}`, ...(init?.body ? [JSON.parse(String(init.body))] : []));
      return new Response(JSON.stringify(canvas), { status: 200 });
    }) as typeof fetch;
    await duplicateCanvas("c1");
    expect(sent).toEqual(["GET /api/dp/canvases/c1", "POST /api/dp/canvases",
      { name: "Sales (copy)", description: null, connectionId: "sample", state: canvas.state }]);
  });
  it("why something was not done: no answer, or the answer's number", () => {
    expect(whyNotDone(new TypeError("Failed to fetch"))).toBe("DataPallas did not answer.");
    expect(whyNotDone(new Refused(502))).toBe("DataPallas did not answer.");
    expect(whyNotDone(new Refused(403))).toBe("DataPallas answered with an error (403).");
  });
});
