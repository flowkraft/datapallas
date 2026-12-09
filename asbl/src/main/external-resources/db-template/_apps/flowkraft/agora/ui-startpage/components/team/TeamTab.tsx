"use client";

import { TeamChart } from "./TeamChart";

/*
 * The Team tab of the Team & AI Settings window: the chart (who leads whom) and one line on what it means. The agents themselves (their
 * chat, their page) are on the Agents page.
 */
export function TeamTab() {
  return (
    <div className="flex flex-col gap-3" data-testid="team-tab">
      <TeamChart />
      <div className="text-xs opacity-60 truncate" data-testid="team-caption"
        title="A line: works under. Athena leads the builders; Mnemosyne stands apart. A guide, not a rulebook: every agent has the same in its memory (team.md).">
        A line: works under. A guide, not a rulebook (team.md).
      </div>
    </div>
  );
}
