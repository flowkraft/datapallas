// The tables of the canvas' connection (`lib/explore-data/use-connection-schema.ts`): whichever connection a person picks, and however fast they
// change their mind, the list on the left is that connection's.

import { readTables } from "@/lib/explore-data/use-connection-schema";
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
