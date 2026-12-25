// What is said once for a whole dashboard (`lib/explore-data/dashboard-settings.ts`): every widget follows it at once, and the next
// dashboard starts with it. How a number then reads is tested where it is written (`frend/rb-webcomponents/src/shared/number-format.test.ts`).
import { useCanvasStore, type DashboardSettings, type Widget } from "@/lib/stores/canvas-store";
import { lastDashboard, withDashboard, writings } from "@/lib/explore-data/dashboard-settings";
import { writeCellText } from "@/lib/explore-data/cell-format";
import { answer } from "./helpers/data-of";

describe("DASHBOARD SETTINGS — said once, for every widget", () => {
  const { localStorage: storage } = globalThis as { localStorage?: Storage }, before = useCanvasStore.getState();
  let kept: Record<string, string>;
  beforeEach(() => {
    kept = {};
    (globalThis as any).localStorage = { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => { kept[k] = v; } };
  });
  afterEach(() => { (globalThis as any).localStorage = storage; useCanvasStore.setState(before, true); });
  const store = useCanvasStore.getState;
  const say = (change: DashboardSettings) => store().setDashboardSettings(withDashboard(store().dashboardSettings, change));

  it("keeps only what is not as it comes", () => {
    const said = withDashboard({ autoRefreshMinutes: 5 }, { currency: "EUR", decimals: 0, compact: true, palette: "warm" });
    expect(said).toEqual({ autoRefreshMinutes: 5, currency: "EUR", decimals: 0, compact: true, palette: "warm" });
    expect(withDashboard(said, { currency: "", decimals: undefined, compact: false, palette: "default" })).toEqual({ autoRefreshMinutes: 5 });
  });

  it("a large number takes the decimals of the dashboard, and has those that suit it again without them", () => {
    const amount = { id: "w", type: "value", gridPosition: { x: 0, y: 0, w: 3, h: 2 }, dataSource: { mode: "sql", sql: "SELECT 1", generatedSql: "SELECT 1" }, displayConfig: {} } as unknown as Widget;
    useCanvasStore.setState({ connectionId: "sample", widgets: [amount], dashboardSettings: {} });
    store().setWidgetQueryResult("w", answer([{ revenue: 58153.27 }]));
    const decimals = () => store().widgets[0].displayConfig.decimals;
    expect(decimals()).toBe(0);
    say({ decimals: 2 });
    expect(decimals()).toBeUndefined();
    say({ decimals: undefined });
    expect(decimals()).toBe(0);
  });

  it("the next dashboard starts with what a person said last, not with what a sample came with", () => {
    useCanvasStore.setState({ dashboardSettings: { currency: "EUR", palette: "warm" } });
    expect(lastDashboard()).withContext("a sample was opened").toEqual({});
    say({ autoRefreshMinutes: 10 });
    expect(lastDashboard()).withContext("how often it asks again is its own").toEqual({});
    say({ decimals: 0 });
    expect(lastDashboard()).withContext("the euros of the sample are nobody's choice").toEqual({ decimals: 0 });
    say({ currency: "CHF" });
    expect(lastDashboard()).toEqual({ currency: "CHF", decimals: 0 });
    say({ currency: "" });
    expect(lastDashboard()).toEqual({ decimals: 0 });
  });

  it("nothing kept, or something else, is a dashboard that says nothing", () => {
    kept["rb-last-dashboard"] = "no json";
    expect(lastDashboard()).toEqual({});
  });

  it("a language is offered as it writes, and all of the Canvas writes in it", () => {
    const german = writings(undefined).find((w) => w.value === "de-DE")!;
    expect(german.label).toContain("1.234,56 · 30. Sept. 2026 · German");
    expect(writings("tr-TR").map((w) => w.value)).withContext("one from the code").toContain("tr-TR");
    say({ locale: "de-DE" });
    expect(writeCellText(1234.5, { format: "number" })).toBe("1.234,5");
    say({ locale: undefined });
  });
});
