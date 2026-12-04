import { ScriptBook, ScriptedScript } from '../../helpers/scripted-ai-provider';

/**
 * The agents' scripted answers for apps-ai-hub-chat-box.spec.ts (the chat box, Alt+2), and Athena's dashboard turn, made
 * when the canvas exists: her tool call runs her real canvas script (her explore-data-canvases skill) in Letta Code.
 */

export const ASK = {
  athena: 'Athena, what can you build for me from this page?',
  hermes: 'Hermes, how do I add a page to the customer portal?',
  dashboard: 'Build me a small dashboard on this canvas: the freight by ship country.',
};

export const CHAT_BOX_SCRIPTS: ScriptBook = {
  scripts: [
    {
      name: 'athena-from-this-page',
      when: 'what can you build for me from this page',
      turns: [{ text: 'From here I can build a dashboard on a Data Canvas, write the SQL of a report, or draw how your tables connect.' }],
    },
    {
      name: 'hermes-portal-page',
      when: 'add a page to the customer portal',
      turns: [{ text: 'A controller action and its GSP view under `grails-app/views/portal`; then a link in the portal menu.' }],
    },
  ],
};

/** The canvas's one widget: the freight summed per ship country, as a chart (picked: the page keeps the type). */
export const FREIGHT_WIDGET_ID = 'w-e2e-freight-by-country';
const canvasChange = (connectionId: string) => ({
  connectionId,
  state: {
    widgets: [{
      id: FREIGHT_WIDGET_ID,
      type: 'chart',
      gridPosition: { x: 0, y: 0, w: 6, h: 4 },
      dataSource: {
        mode: 'visual',
        visualQuery: {
          table: 'Orders', filters: [], summarize: [{ aggregation: 'SUM', field: 'Freight' }],
          groupBy: ['ShipCountry'], sort: [{ column: 'ShipCountry', direction: 'ASC' }], limit: 100,
        },
      },
      displayConfig: { userPicked: true },
      columns: null,
      shape: null,
    }],
    parametersConfig: { parameters: [] },
    dashboardSettings: { autoRefreshMinutes: 15 },
  },
});

/** Her canvas script, where Letta Code sees the DataPallas installation. */
const CANVASES_PY = '/datapallas/_apps/flowkraft/_ai-hub/.skills/explore-data-canvases/scripts/canvases.py';

/**
 * Letta Code's shell tool for the model (its toolset decides: Bash for most models; the others named in its catalogue),
 * from the tools it offered the provider; and the call with this command.
 */
const SHELL_TOOLS = ['Bash', 'shell_command', 'ShellCommand', 'exec_command', 'shell', 'Shell'];
export function shellToolOf(offered: string[]): string {
  return SHELL_TOOLS.find((t) => offered.includes(t)) ?? 'Bash';
}
function shellCall(tool: string, command: string) {
  if (tool === 'exec_command') return { name: tool, arguments: { cmd: command } };
  if (tool === 'shell' || tool === 'Shell') return { name: tool, arguments: { command: ['bash', '-lc', command] } };
  if (tool === 'Bash') return { name: tool, arguments: { command, description: 'Put the chart on the canvas' } };
  return { name: tool, arguments: { command } };
}

/** Athena's dashboard turn on this canvas: her script writes the widget (turn 0), then she says so (turn 1). */
export function dashboardScript(canvasId: string, connectionId: string, shellTool: string): ScriptedScript {
  const file = `/tmp/e2e-canvas-${canvasId}.json`;
  const command = `cat > ${file} <<'CANVAS'\n${JSON.stringify(canvasChange(connectionId), null, 2)}\nCANVAS\npython3 ${CANVASES_PY} update ${canvasId} --from ${file}`;
  return {
    name: 'athena-dashboard',
    when: 'freight by ship country',
    turns: [
      { text: 'I put a chart of the freight by ship country on your canvas.', tools: [shellCall(shellTool, command)] },
      { text: 'Done: the canvas has a chart of the freight summed per ship country. Publish it when you like it.' },
    ],
  };
}
