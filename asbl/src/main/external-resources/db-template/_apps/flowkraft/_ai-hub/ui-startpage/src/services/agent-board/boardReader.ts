import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { BOARD_AGENTS, boardPath, parseBoard, type BoardInfo, type Boards } from "../../../lib/agent-board/boardFormat";

/*
 * The agents' Kanban boards as the hub reads them (the format: lib/agent-board/boardFormat.ts), read only, nothing cached: each worker's
 * office-<agent>/org-mode/kanban/board-<agent>.org in agents-headquarter, which the hub has mounted for the Workspaces page.
 * The switch AGENTS_KANBAN_BOARDS (the hub server's setting, `on` in the shipped compose; `off` in the AI Hub's .env, from the next start)
 * shows or hides the screens only: off, /api/agent-boards answers 404 and no screen shows a board. The agents keep their boards either way
 * (their skill kanban-board and memory blocks never depend on it).
 */
export const kanbanBoardsOn = () => !/^(off|false|0|no)$/i.test((process.env.AGENTS_KANBAN_BOARDS ?? "on").trim());

/** agents-headquarter as the hub has it (mounted at /app/workspace/agents-headquarter; in local dev, _ai-hub/agents-headquarter). */
export function agentsHqDir(): string | null {
  if (process.env.AGENTS_HQ_DIR) return process.env.AGENTS_HQ_DIR;
  if (existsSync("/app/workspace/agents-headquarter")) return "/app/workspace/agents-headquarter";
  const dev = resolve(process.cwd(), "..", "agents-headquarter");
  return existsSync(dev) ? dev : null;
}
/** The agents' own path of a file below agents-headquarter (what they read and the plan links name). */
export const AGENTS_HQ = "/agents-hq";

/** Every Kanban board that exists; `missing` names the agents whose file is not there (not made yet). Never throws. */
export function readBoards(): Boards {
  const boards: Record<string, BoardInfo> = {};
  const missing: string[] = [];
  const hq = agentsHqDir();
  for (const agent of BOARD_AGENTS) {
    const file = hq ? boardPath(hq, agent) : "";
    try {
      boards[agent] = { agent, ...parseBoard(readFileSync(file, "utf8")), updatedAt: statSync(file).mtimeMs };
    } catch { missing.push(agent); }
  }
  return { boards, missing };
}
