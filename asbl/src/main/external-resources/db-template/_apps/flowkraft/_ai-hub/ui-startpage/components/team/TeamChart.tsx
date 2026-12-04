"use client";

import { CHAT_AGENTS } from "@/lib/chat/agents";
import { TEAM, TEAM_LINKS } from "@/src/agents-lc/team";

/*
 * The team's chart (the one source: src/agents-lc/team.ts, which the agents' team.md is made from too): a box per agent, with its avatar,
 * and a line from each lead down to the ones who report to it. Mnemosyne stands apart, with no line. No person is in it, nor dormant Pythia.
 * The lines are one SVG in the 760 x 250 drawing; the boxes sit over it at the same places (in per cent), so the avatars are the app's own.
 */
const W = 760, H = 250, BOX_W = 200, BOX_H = 64;

export function TeamChart() {
  const at = (k: string) => TEAM.find((m) => m.key === k)!;
  return (
    <div className="relative w-full" style={{ aspectRatio: `${W} / ${H}` }} role="img" aria-label="The team's chart" data-testid="team-chart">
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 w-full h-full" aria-hidden="true">
        {TEAM_LINKS.map((l) => {
          const a = at(l.from), b = at(l.to);
          return <path key={`${l.from}-${l.to}`} d={`M${a.x} ${a.y + BOX_H / 2} V${(a.y + b.y) / 2} H${b.x} V${b.y - BOX_H / 2}`} fill="none" stroke="currentColor" strokeOpacity={0.45} strokeWidth={2} />;
        })}
      </svg>
      {TEAM.map((m) => {
        const Avatar = CHAT_AGENTS[m.key]?.Avatar;
        return (
          <div key={m.key} className="absolute flex items-center gap-2 rounded-lg border-2 border-base-300 bg-base-100 px-2 shadow-sm overflow-hidden"
            style={{ left: `${((m.x - BOX_W / 2) / W) * 100}%`, top: `${((m.y - BOX_H / 2) / H) * 100}%`, width: `${(BOX_W / W) * 100}%`, height: `${(BOX_H / H) * 100}%` }}
            data-testid="team-chart-node" data-agent={m.key} data-reports-to={m.reportsTo ?? ""}>
            {Avatar && <Avatar size={36} />}
            <div className="min-w-0 leading-tight">
              <div className="font-bold text-sm truncate" data-testid="team-chart-name">{m.name}</div>
              <div className="text-[11px] opacity-70 line-clamp-2" data-testid="team-chart-title">{m.title}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
