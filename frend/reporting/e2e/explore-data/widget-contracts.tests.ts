// The contracts of the Canvas' panel (`lib/explore-data/widget-contracts/`) and the two checks that read them.
//
// The page that shows every state and `canvas-human-interactions-feel-just-right-nomore-noless.spec.ts` both trust these
// checks, so each must go red for each way a panel or a widget can be wrong. And a contract is a promise in words: one
// without a reason, or about a control nobody has, is refused here.

import * as fs from "fs";
import * as path from "path";

import { DATA_TYPES } from "@/lib/explore-data/smart-defaults";
import { pageExtensionsOf } from "@/lib/page-extensions";
import {
  DATA_TABS, WIDGET_STATES, SETTINGS_CHAIN, stateById, controlDifferences, dataSourceOf, sameControl, settingDifferences, wordDifferences,
  type ContractControl, type PanelContract, type SeenControl, type WidgetSettings, type WidgetState,
} from "@/lib/explore-data/widget-contracts";

const UI = path.resolve(
  __dirname,
  "../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/agora/ui-startpage",
);

/** Every control id written in the Canvas' sources, an id with a changing part as `btnChartType-*`. */
function idsInTheSources(): string[] {
  const out = new Set<string>();
  const read = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, e.name);
      if (e.isDirectory()) read(file);
      else if (e.name.endsWith(".tsx")) {
        const src = fs.readFileSync(file, "utf8");
        const found: string[] = src.match(/\b(?:id|[a-z]+Id)=(?:"[^"]+"|\{`[^`]+`\}|\{"[^"]+"\})/g) ?? [];
        // One of two ids, by what the thing is: `id={isUsed ? `btnRemove-${f}` : `btnAdd-${f}`}`.
        for (const [, a, b] of Array.from(src.matchAll(/\bid=\{\w+ \? `([^`]+)` : `([^`]+)`\}/g))) found.push(`id={\`${a}\`}`, `id={\`${b}\`}`);
        for (const f of found) out.add(f.replace(/^\w+=\{?["`]/, "").replace(/["`]\}?$/, "").replace(/\$\{[^}]*\}/g, "*"));
        // These controls are several buttons, and `id` is how the id of each one starts (`config-panels/parts.tsx`).
        for (const m of Array.from(src.matchAll(/<(?:ButtonsSetting(?:<\w+>)?|SwatchesSetting|ChoiceGrid)\s+id=(?:"([^"]+)"|\{`([^`]+)`\})/g))) {
          out.add(`${(m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, "*")}-*`);
        }
        // One setting for how numbers are written, with its controls named after the widget (`NumberFormatSetting.tsx`).
        for (const [, name] of Array.from(src.matchAll(/: Numbers(?: \| undefined)? = [^;]*?\{\s*name: "(\w+)"/g))) {
          [`select${name}Format`, `select${name}Currency`, `input${name}Decimals`, `chk${name}Compact`].forEach((id) => out.add(id));
        }
        // One currency for all the money of a table, a record or a pivot.
        for (const [, name] of Array.from(src.matchAll(/moneyIn\("(\w+)"/g))) out.add(`select${name}Currency`);
        // The button of what is under "More options" is named after it (`MoreOptions` in `parts.tsx`).
        for (const [, id = "moreOptions"] of Array.from(src.matchAll(/<MoreOptions (?:id="(\w+)")?/g))) out.add(`btn${id[0].toUpperCase()}${id.slice(1)}`);
        for (const [, name] of Array.from(src.matchAll(/<AroundTheNumber name="(\w+)"/g))) {
          [`input${name}Prefix`, `input${name}Suffix`].forEach((id) => out.add(id));
        }
      }
    }
  };
  read(path.join(UI, "components/explore-data"));
  return Array.from(out);
}

const IDS = idsInTheSources();
/** Whether the sources write this id, or one it is an example of (`selectChartXAxis-0` of `selectChartXAxis-*`). */
const written = (id: string) => IDS.some((s) => s === id || (s.endsWith("*") && s !== "*" && id.startsWith(s.slice(0, -1))));

/** What is wrong with a contract as a text. Empty: nothing. */
function faultsOf(state: PanelContract & Partial<WidgetState>): string[] {
  const out: string[] = [];
  const said = (what: string, text: string) => { if (text.trim().length < 10) out.push(`${what} has no reason`); };
  const controls = [...state.visible, ...state.moreOptions];
  for (const c of controls) {
    said(`"${c.label || c.id}"`, c.why);
    if (!c.label.trim()) out.push(`${c.id} has no label`);
    if (controls.filter((o) => o.id === c.id).length > 1) out.push(`${c.id} is there twice`);
    if (!c.missingToday && !written(c.id)) out.push(`no control is called ${c.id}`);
    if (c.missingToday && written(c.id)) out.push(`${c.id} is there now, it is not missing any more`);
  }
  for (const l of state.leftOut ?? []) said(`"${l.what}", left out,`, l.why);
  if (state.traps.length < 1 || state.traps.length > 2) out.push(`${state.traps.length} traps, not one or two`);
  for (const t of state.traps) {
    said(`the trap "${t.what}"`, t.why);
    if (!t.control && !t.widgetNeverSays) out.push(`the trap "${t.what}" says nothing that can be checked`);
    if (t.control && !written(t.control)) out.push(`the trap "${t.what}" waits for ${t.control}, which no control is called`);
    if (t.control && controls.some((c) => sameControl(c.id, t.control!))) out.push(`${t.control} is a trap and in the panel`);
  }
  if (state.shows !== undefined && !state.shows.trim()) out.push("it does not say what the widget shows");
  return out;
}

const BAR = stateById("bar-one-category-one-number");
const changed = (change: (s: WidgetState) => void): WidgetState => {
  const copy = JSON.parse(JSON.stringify(BAR)) as WidgetState;
  change(copy);
  return copy;
};

describe("CONTRACTS — each says what a person finds in the panel, and why", () => {
  for (const state of WIDGET_STATES) {
    it(`${state.name}: every control exists and has its reason`, () => {
      expect(faultsOf(state)).toEqual([]);
    });
  }

  for (const [id, tab] of Object.entries(DATA_TABS)) {
    it(`${stateById(id).name}, its Data tab: every control exists and has its reason`, () => {
      expect(faultsOf(tab)).toEqual([]);
    });
  }

  it("each kind of widget that is asked by clicks has a list for its Data tab, a record that of a table, and a table one more for linked tables", () => {
    const asked = [...DATA_TYPES.filter((type) => type !== "detail"), "tabulator"];
    expect(Object.keys(DATA_TABS).map((id): string => stateById(id).widget).sort()).toEqual([...asked, "slicer", "html"].sort());
  });

  it("no two states share an id or a name", () => {
    expect(new Set(WIDGET_STATES.map((s) => s.id)).size).toBe(WIDGET_STATES.length);
    expect(new Set(WIDGET_STATES.map((s) => s.name)).size).toBe(WIDGET_STATES.length);
  });

  it("a contract without a reason, or about a control nobody has, is refused", () => {
    expect(faultsOf(changed((s) => { s.visible[0].why = " "; }))).toEqual(['"Chart type" has no reason']);
    expect(faultsOf(changed((s) => { s.traps[0].why = ""; }))).toEqual(['the trap "Stacked" has no reason']);
    expect(faultsOf(changed((s) => { s.leftOut[0].why = ""; }))).toEqual([`"${BAR.leftOut[0].what}", left out, has no reason`]);
    expect(faultsOf(changed((s) => { s.visible[1].id = "selectNoSuchThing"; }))).toEqual(["no control is called selectNoSuchThing"]);
    expect(faultsOf(changed((s) => { s.traps[0].control = "btnNoSuchThing-*"; }))[0]).toContain("which no control is called");
    expect(faultsOf(changed((s) => { s.traps[0].control = "inputWidgetTitle"; }))).toEqual(["inputWidgetTitle is a trap and in the panel"]);
    expect(faultsOf(changed((s) => { s.traps = []; }))).toEqual(["0 traps, not one or two"]);
  });

  it("the table of names speaks of the controls the contracts have, in the same words", () => {
    const all: ContractControl[] = [];
    WIDGET_STATES.forEach((s) => all.push(...s.visible, ...s.moreOptions));
    for (const names of SETTINGS_CHAIN) {
      const control = all.find((c) => c.id === names.control);
      expect(control?.label).withContext(names.control).toBe(names.label);
    }
  });
});

describe("CONTROLS — the check goes red for each way a panel can differ from its contract", () => {
  const screen = (): SeenControl[] => [
    ...BAR.visible.map((c) => ({ id: c.id.replace("*", "bar"), label: c.label, underMoreOptions: false })),
    ...BAR.moreOptions.map((c) => ({ id: c.id.replace("*", "on"), label: c.label, underMoreOptions: true })),
  ];
  const differencesAfter = (change: (s: SeenControl[]) => void): string[] => {
    const seen = screen();
    change(seen);
    return controlDifferences(BAR, seen);
  };
  const at = (s: SeenControl[], id: string) => s.findIndex((c) => c.id === id);

  it("just right: nothing to say", () => {
    expect(differencesAfter(() => undefined)).toEqual([]);
  });
  it("a row of buttons is one control, however many buttons it has", () => {
    expect(differencesAfter((s) => { s.splice(1, 0, { id: "btnChartType-pie", label: "Chart type", underMoreOptions: false }); })).toEqual([]);
  });
  it("one is missing", () => {
    expect(differencesAfter((s) => { s.splice(at(s, "inputWidgetTitle"), 1); })).toEqual(['"Title" is missing']);
  });
  it("one is too much", () => {
    expect(differencesAfter((s) => { s.push({ id: "selectChartLegend", label: "Legend", underMoreOptions: false }); }))
      .toEqual(['"Legend" is too much (selectChartLegend)']);
  });
  it("the trap is there", () => {
    expect(differencesAfter((s) => { s.push({ id: "btnChartStacked-on", label: "Stacked", underMoreOptions: false }); }))
      .toEqual(['the trap "Stacked" is there (btnChartStacked-on)']);
  });
  it("two changed places", () => {
    const out = differencesAfter((s) => {
      const [title] = s.splice(at(s, "inputWidgetTitle"), 1);
      s.splice(0, 0, title);
    });
    expect(out.length).toBe(1);
    expect(out[0]).toContain('"Title" stands too low');
  });
  it("one that belongs under More options is in sight, and the other way round", () => {
    expect(differencesAfter((s) => { s[at(s, "inputChartGoal")].underMoreOptions = false; }))
      .toEqual(['"Goal" is in sight, it belongs under More options']);
    expect(differencesAfter((s) => { s[at(s, "inputWidgetTitle")].underMoreOptions = true; }))
      .toEqual(['"Title" is under More options, it belongs in sight']);
  });
  it("one has other words, or none", () => {
    expect(differencesAfter((s) => { s[at(s, "inputWidgetTitle")].label = "Heading"; }))
      .toEqual(['"Title" is called "Heading" on the screen']);
    expect(differencesAfter((s) => { s[at(s, "inputWidgetTitle")].label = ""; }))
      .toEqual(['"Title" is called "" on the screen']);
  });
  it("an empty panel misses everything", () => {
    expect(controlDifferences(BAR, []).length).toBe(BAR.visible.length + BAR.moreOptions.length);
  });
});

describe("WORDS — the check reads what the widget says", () => {
  const state = changed((s) => {
    s.widgetSays = ["Total revenue"];
    s.traps = [{ what: "Prior what?", why: "Nobody knows which month is meant.", widgetNeverSays: "vs prior" }];
  });
  it("goes red when the words are not there, and when the trap's are", () => {
    expect(wordDifferences(state, "Total revenue 12 vs November")).toEqual([]);
    expect(wordDifferences(state, "12 vs November")).toEqual(['the widget does not say "Total revenue"']);
    expect(wordDifferences(state, "total revenue 12 vs prior")).toEqual(['the trap "Prior what?": the widget says "vs prior"']);
  });
});

describe("THE PAGE OF ALL STATES — a page for developers, not in the Agora we ship", () => {
  const dir = path.join(UI, "app/explore-data/feels-just-right");
  const pages = [dir, path.join(dir, "[stateId]")];
  it("is a page for next dev alone", () => {
    for (const p of pages) expect(fs.readdirSync(p).filter((f) => f.startsWith("page."))).toEqual(["page.dev.tsx"]);
    expect(pageExtensionsOf("development")).toContain("dev.tsx");
    for (const mode of ["production", "test", undefined]) expect(pageExtensionsOf(mode)).toEqual(["tsx", "ts", "jsx", "js"]);
  });
  it("and nothing else of the Agora uses its parts", () => {
    const users: string[] = [];
    const read = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
      const file = path.join(d, e.name);
      if (e.isDirectory()) read(file);
      else if (/\.tsx?$/.test(e.name) && fs.readFileSync(file, "utf8").includes("components/feels-just-right")) users.push(path.relative(UI, file));
    });
    ["app", "components", "lib"].forEach((d) => read(path.join(UI, d)));
    expect(users.sort()).toEqual(["app/explore-data/feels-just-right/[stateId]/page.dev.tsx", "app/explore-data/feels-just-right/page.dev.tsx"]);
  });
});

describe("SETTINGS — the check names each setting that differs, and only those", () => {
  const widget = (): WidgetSettings => JSON.parse(JSON.stringify({
    type: BAR.widget, dataSource: dataSourceOf(BAR.question), displayConfig: BAR.settings,
  })) as WidgetSettings;
  const differencesAfter = (change: (w: any) => void): string[] => {
    const w = widget();
    change(w);
    return settingDifferences(BAR, w);
  };

  it("the same: nothing to say", () => {
    expect(differencesAfter(() => undefined)).toEqual([]);
  });
  it("a setting picked from the data is a difference only where the contract says another one", () => {
    expect(differencesAfter((w) => { w.displayConfig.max = 150; w.displayConfig._auto_max = true; })).toEqual([]);
    expect(differencesAfter((w) => { w.displayConfig.max = 150; })).toEqual(["settings.max: nothing expected, it is 150"]);
  });
  it("another widget, another chart, another number", () => {
    expect(differencesAfter((w) => { w.type = "pivot"; })).toEqual(['widget type: "chart" expected, it is "pivot"']);
    expect(differencesAfter((w) => { w.displayConfig.dslConfig.type = "line"; }))
      .toEqual(['settings.dslConfig.type: "bar" expected, it is "line"']);
    expect(differencesAfter((w) => { w.dataSource.visualQuery.summarize[0].aggregation = "avg"; }))
      .toEqual(['data.visualQuery.summarize.0.aggregation: "SUM" expected, it is "avg"']);
  });
  it("one more setting, one less, and two at once", () => {
    expect(differencesAfter((w) => { w.displayConfig.dslConfig.palette = "warm"; }))
      .toEqual(['settings.dslConfig.palette: nothing expected, it is "warm"']);
    expect(differencesAfter((w) => { delete w.displayConfig.dslConfig.data.labelField; }))
      .toEqual(['settings.dslConfig.data.labelField: "channel" expected, it is nothing']);
    expect(differencesAfter((w) => { w.displayConfig.widgetTitle = "Sales"; w.displayConfig.dslConfig.type = "pie"; }).length).toBe(2);
  });
  it("what changes on every run is left out, by name", () => {
    expect(differencesAfter((w) => {
      w.dataSource.executeVersion = 7;
      w.dataSource.generatedSql = "SELECT 1";
      w.displayConfig._auto_type = true;
    })).toEqual([]);
  });
  it("a question written in SQL is compared as it is written", () => {
    const state = changed((s) => { s.question = { sql: "SELECT 1 AS n" }; });
    const w = { ...widget(), dataSource: { mode: "sql", sql: "SELECT 2 AS n", executeVersion: 3 } } as WidgetSettings;
    expect(settingDifferences(state, w)).toEqual(['data.sql: "SELECT 1 AS n" expected, it is "SELECT 2 AS n"']);
  });
});
