// The filters of every sample dashboard, read from the files it ships: what `sample-filters.generated.json` has to say.
//
// The page of all states shows them, and no call of the server reads the filters of a sample without making a canvas of it. So the list is a
// file in the sources: `write-sample-filters.ts` writes it, and `sample-filters.tests.ts` goes red when it is not what is shipped any more.

import * as fs from "fs";
import * as path from "path";

import { entriesOf } from "@/lib/explore-data/filter-kinds";
import { widgetsReading } from "@/lib/explore-data/filter-uses";
import type { SampleDashboard } from "@/lib/explore-data/widget-contracts";
import type { CanvasState, Widget, WidgetType } from "@/lib/stores/canvas-store";

const TEMPLATE = path.resolve(__dirname, "../../../../asbl/src/main/external-resources/db-template");
const SAMPLES = path.join(TEMPLATE, "config/samples");
export const GENERATED_FILE = path.join(TEMPLATE, "_apps/flowkraft/agora/ui-startpage/lib/explore-data/widget-contracts/sample-filters.generated.json");

/** The widgets that show best what a filter does, first. */
const EASY_TO_READ: WidgetType[] = ["tabulator", "pivot", "chart", "value", "trend", "progress", "gauge", "detail", "map", "sankey"];

/** The dashboards without a canvas: what one of their own widgets asks, and where. */
const WITHOUT_A_CANVAS: Record<string, (read: (file: string) => string) => Pick<SampleDashboard, "connectionId" | "widgets">> = {
  "g-dashboard": (read) => {
    const script = /\ncomponent\('topCustomers'\) \{\n([\s\S]*?)\n\}\n/.exec(read("-script.groovy").replace(/\r/g, ""))![1];
    return { connectionId: "rbt-sample-northwind-sqlite-4f2", widgets: [{ type: "tabulator", h: 6, dataSource: { mode: "script", script }, displayConfig: { widgetTitle: "Top customers" } }] };
  },
  "g-cube-stories": (read) => {
    const { cubeId, connectionId, initial } = (JSON.parse(read("-cube-widgets.json")) as Record<string, { cubeId: string; connectionId: string; initial: { dimensions: string[]; measures: string[] } }>)["customer-statement"];
    const cubeSelection = { segments: [], filters: [], granularities: {}, order: [], limit: null, ...initial };
    return {
      connectionId,
      widgets: [{
        type: "tabulator", h: 6, displayConfig: { widgetTitle: "Customer statement" },
        dataSource: { mode: "visual", visualQuery: { kind: "cube", cubeId, table: "", filters: [], summarize: [], groupBy: [], sort: [], cubeSelection } },
      }],
    };
  },
};

/** For each filter a widget that asks with it; one that asks with several stands for all of them. */
function widgetsOf({ widgets, parametersConfig }: Pick<CanvasState, "widgets" | "parametersConfig">): SampleDashboard["widgets"] {
  const inOrder = [...widgets].sort((a, b) => EASY_TO_READ.indexOf(a.type) - EASY_TO_READ.indexOf(b.type));
  const picked = entriesOf(parametersConfig!.parameters).reduce<Widget[]>((all, { param }) => {
    const reading = widgetsReading([param.id], inOrder);
    return reading.some((w) => all.includes(w)) || !reading[0] ? all : [...all, reading[0]];
  }, []);
  return picked.map(({ type, gridPosition, dataSource, displayConfig }) => ({ type, h: gridPosition.h, dataSource: dataSource!, displayConfig }));
}

export function sampleFilters(): SampleDashboard[] {
  return fs.readdirSync(SAMPLES).sort().flatMap((id): SampleDashboard[] => {
    const at = (file: string) => path.join(SAMPLES, id, `${id}${file}`);
    const read = (file: string) => fs.readFileSync(at(file), "utf8");
    // A report with parameters has another template, or none.
    if (!fs.existsSync(at("-report-parameters-spec.groovy")) || !(fs.existsSync(at(".canvas.json")) || fs.existsSync(at("-template.html")))) return [];
    const code = read("-report-parameters-spec.groovy").replace(/\r/g, "");
    if (!fs.existsSync(at(".canvas.json"))) {
      const make = WITHOUT_A_CANVAS[id];
      if (!make) throw new Error(`${id} has filters and no canvas: say in WITHOUT_A_CANVAS which of its widgets asks with them`);
      return [{ id, name: /<h1 [^>]*>([^<]+)<\/h1>/.exec(read("-template.html"))![1], code, ...make(read) }];
    }
    const { name, connection_id, state } = JSON.parse(read(".canvas.json")) as { name: string; connection_id: string; state: Pick<CanvasState, "widgets" | "parametersConfig" | "dashboardSettings"> };
    return [{ id, name, connectionId: connection_id, code, parametersConfig: state.parametersConfig!, dashboardSettings: state.dashboardSettings, widgets: widgetsOf(state) }];
  });
}

export const asText = (samples: SampleDashboard[]): string => `${JSON.stringify(samples, null, 1)}\n`;
