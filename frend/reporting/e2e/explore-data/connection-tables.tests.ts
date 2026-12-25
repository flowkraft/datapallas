// The tables of the canvas' connection (`lib/explore-data/use-connection-schema.ts`): whichever connection a person picks, and however fast they
// change their mind, the list on the left is that connection's. And the links between these tables that a person told (`told-links.ts`): kept beside
// the connection, or in the canvas of who may not change it.

import type { ToldLink } from "@/lib/explore-data/linked-tables";
import { linkRulesOf, takeBack, tellLink } from "@/lib/explore-data/told-links";
import { readTables, readTablesAgain } from "@/lib/explore-data/use-connection-schema";
import { useCanvasStore } from "@/lib/stores/canvas-store";

describe("CONNECTION — the tables on the left are the ones of the connection that is picked", () => {
  const real = globalThis.fetch;
  /** What the server was asked, in order, each to be answered when the test says so. */
  let asked: Array<{ connection: string; answer: () => void; fail: () => void }>;
  const shown = () => { const { schema, connectionId } = useCanvasStore.getState(); return schema?.connectionId === connectionId ? schema?.info?.tables.map((t) => t.tableName) ?? null : undefined; };
  const settle = () => new Promise((done) => setTimeout(done, 0));
  const pick = (connection: string) => { useCanvasStore.getState().setConnectionId(connection); void readTables(connection); };

  beforeEach(() => {
    asked = [];
    useCanvasStore.setState({ connectionId: null, schema: null, widgets: [] });
    globalThis.fetch = ((url: string) => new Promise((resolve) => {
      if (url.includes("/metadata/")) return resolve({ ok: false } as Response); // nobody can say how they are linked: the tables are there all the same
      const connection = /connections\/(.+)\/schema/.exec(url)![1];
      const says = (ok: boolean) => () => resolve({ ok, json: async () => ({ tables: [{ tableName: `table of ${connection}`, columns: [] }] }) } as Response);
      asked.push({ connection, answer: says(true), fail: says(false) });
    })) as unknown as typeof fetch;
  });
  afterEach(() => { globalThis.fetch = real; });

  it("another connection, after the tables of the first are there", async () => {
    pick("sales");
    asked[0].answer(); await settle();
    expect(shown()).toEqual(["table of sales"]);
    pick("staff");
    expect(shown()).withContext("not the tables of the one before").toBeUndefined();
    asked[1].answer(); await settle();
    expect(shown()).toEqual(["table of staff"]);
  });

  it("another connection, before the tables of the first are there", async () => {
    pick("sales"); pick("staff");
    asked[1].answer(); await settle();
    asked[0].answer(); await settle();
    expect(shown()).toEqual(["table of staff"]);
  });

  it("back to the first one while it is still being read", async () => {
    pick("sales"); pick("staff"); pick("sales");
    expect(asked.map((a) => a.connection)).withContext("nothing is asked twice at once").toEqual(["sales", "staff"]);
    for (const a of asked) a.answer();
    await settle();
    expect(shown()).toEqual(["table of sales"]);
  });

  it("known tables are not asked for again, tables that could not be read are", async () => {
    pick("sales");
    asked[0].fail(); await settle();
    expect(shown()).withContext("the server could not say").toBeNull();
    void readTables("sales");
    asked[1].answer(); await settle();
    void readTables("sales");
    expect(asked).toHaveSize(2);
    expect(shown()).toEqual(["table of sales"]);
  });
});

describe("CONNECTION — a link that a person told is there for every canvas on it", () => {
  const real = globalThis.fetch;
  const SHIPPER: ToldLink = { table: "Orders", link: { from: ["ShipVia"], table: "Shippers", key: ["ShipperID"] } };
  const BOSS: ToldLink = { table: "Employees", link: { from: ["ReportsTo"], table: "Employees", key: ["EmployeeID"] } };
  /** What the server keeps, and whether this person may change it. */
  let kept: string, isAllowed: boolean, writes: number;
  const store = () => useCanvasStore.getState();
  const known = () => linkRulesOf(store(), "sqlite").told;

  beforeEach(async () => {
    kept = ""; isAllowed = true; writes = 0;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const says = (ok: boolean, body: unknown) => ({ ok, status: ok ? 200 : 403, json: async () => body, text: async () => "" }) as Response;
      if (url.endsWith("/schema")) return says(true, { tables: [] });
      expect(url).toMatch(/\/connections\/(sales|staff)\/metadata\/linked-tables$/);
      if (init?.method !== "PUT") return says(true, { exists: String(kept !== ""), content: kept });
      writes++;
      if (isAllowed) kept = (JSON.parse(String(init.body)) as { content: string }).content;
      return says(isAllowed, null);
    }) as unknown as typeof fetch;
    useCanvasStore.setState({ connectionId: "sales", schema: null, widgets: [], dashboardSettings: {} });
    await readTables("sales");
  });
  afterEach(() => { globalThis.fetch = real; });

  it("told once, and there for whoever opens the next canvas", async () => {
    expect(store().schema).withContext("nobody told one").toEqual({ connectionId: "sales", info: { tables: [] } as never });
    expect(await tellLink("sales", SHIPPER)).toBe("connection");
    expect([JSON.parse(kept), known(), store().dashboardSettings]).toEqual([[SHIPPER], [SHIPPER], {}]);
    useCanvasStore.setState({ schema: null });
    await readTables("sales");
    expect(known()).toEqual([SHIPPER]);
    await readTablesAgain("sales");
    expect(known()).withContext("the tables read anew keep them").toEqual([SHIPPER]);
    store().setSchema("sales", { tables: [], notes: "new" });
    expect(known()).toEqual([SHIPPER]);
    store().setSchema("staff", { tables: [], notes: null });
    expect(store().schema?.links).withContext("another connection has its own").toBeUndefined();
  });
  it("what somebody else told meanwhile stays", async () => {
    kept = JSON.stringify([BOSS]);
    await tellLink("sales", SHIPPER);
    expect(JSON.parse(kept)).toEqual([BOSS, SHIPPER]);
    expect(known()).toEqual([BOSS, SHIPPER]);
  });
  it("who may not change the connection has it in this canvas, and nothing is said to the others", async () => {
    isAllowed = false; kept = JSON.stringify([BOSS]);
    expect(await tellLink("sales", SHIPPER)).toBe("canvas");
    expect([JSON.parse(kept), store().dashboardSettings, known()]).toEqual([[BOSS], { links: [SHIPPER] }, [SHIPPER]]);
    // Told by somebody who may: the canvas needs it no more.
    isAllowed = true;
    expect(await tellLink("sales", SHIPPER)).toBe("connection");
    expect([JSON.parse(kept), store().dashboardSettings]).toEqual([[BOSS, SHIPPER], {}]);
  });
  it("what this canvas says comes before what the connection says", async () => {
    await tellLink("sales", SHIPPER);
    const here = { ...SHIPPER, link: { ...SHIPPER.link, table: "Suppliers", key: ["SupplierID"] } };
    isAllowed = false;
    await tellLink("sales", here);
    expect(known()).toEqual([here, SHIPPER]);
  });
  it("taken back where it is kept; the last one leaves nothing behind", async () => {
    await tellLink("sales", SHIPPER); await tellLink("sales", BOSS);
    expect(await takeBack("sales", SHIPPER)).toBeTrue();
    expect([JSON.parse(kept), known()]).toEqual([[BOSS], [BOSS]]);
    expect(await takeBack("sales", BOSS)).toBeTrue();
    expect([kept, known(), store().schema]).toEqual(["", [], { connectionId: "sales", info: { tables: [] } as never }]);
    isAllowed = false; await tellLink("sales", SHIPPER); writes = 0;
    expect(await takeBack("sales", SHIPPER)).toBeTrue();
    expect([store().dashboardSettings, writes]).withContext("of this canvas only").toEqual([{}, 0]);
  });
  it("who may not change the connection cannot take back what holds for all", async () => {
    await tellLink("sales", SHIPPER);
    isAllowed = false;
    expect(await takeBack("sales", SHIPPER)).toBeFalse();
    expect(known()).toEqual([SHIPPER]);
  });
});
