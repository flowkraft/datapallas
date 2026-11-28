'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AgentCards, TeamChips, TeamViews, type CardView, type TeamView } from '@/components/agents-lc/AgentCards';
import { useBoards } from '@/components/agent-board/BoardsTab';
import { TeamKanban } from '@/components/agent-board/BoardCard';
import { SyncStatus, type SyncStatusView } from '@/components/agents-lc/SyncStatus';
import { PlansView } from '@/components/agents-lc/PlansView';
import { openTeamSettings } from '@/lib/team/teamSettings';
import { MeetingsPanel } from '@/components/agents-lc/MeetingsPanel';
import { openAgentChat } from '@/lib/hub-window/windowStore';

/**
 * The Agents page on Letta Code: The Team (a chip per agent; Agents View, the cards with their Kanban boards; Plans, the plans of the shared
 * lobby and of the selected agents' offices, each opening on the AI Hub window's Plans tab; Kanban View, the selected
 * agents' boards as one; Meetings, a call with an agent, which a card's Talk or /agents?talk=<agent> starts, the meetings of several agents
 * and the History of both, /agents?meeting=<room> opening one) and, above it, the state of the sync the hub runs by itself whenever Letta Code starts. The boards show while the
 * switch AGENTS_KANBAN_BOARDS is on. No Provision: the agents are created and refreshed without a button. Settings opens
 * the Team & AI Settings window on AI Providers (accounts and the agents' main model), as the navbar's gear does.
 */
export default function AgentsLcPage() {
  const [cards, setCards] = useState<CardView[]>([]);
  const [sync, setSync] = useState<SyncStatusView | null>(null);
  const [reachable, setReachable] = useState(true);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [kanban, setKanban] = useState(false);
  const [pad, setPad] = useState(false);
  const [openRoom, setOpenRoom] = useState<{ room: string; n: number } | null>(null);
  const [view, setView] = useState<TeamView>('agents');
  const [talk, setTalk] = useState<{ agent: string; n: number } | null>(null);
  const talkTo = useCallback((agent: string) => { setView('meetings'); setTalk({ agent, n: Date.now() }); }, []);
  const boards = useBoards(kanban);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/agents-lc', { cache: 'no-store' });
      const j = await r.json();
      setCards(j.cards ?? []);
      setSync(j.sync ?? null);
      setReachable(j.reachable !== false);
      setKanban(j.kanbanBoards === true);
      setPad(j.sensitivePad === true);
      setSelected((s) => s ?? new Set((j.cards ?? []).map((c: CardView) => c.key)));
    } catch { setReachable(false); }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    // faster while the sync runs or waits, slower once all is set up
    const t = setInterval(load, sync && sync.phase === 'done' && sync.ready ? 30000 : 3000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load, sync?.phase, sync?.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // /agents?chat=<agent> (a card's Chat link, the builders' old chat pages): the AI Hub window on that agent's tab, with its chat box
  useEffect(() => {
    const u = new URL(window.location.href);
    if (!openAgentChat(u.searchParams.get('chat'))) return;
    u.searchParams.delete('chat');
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
  }, []);
  // /agents?talk=<agent> (a card's Talk opened in a new tab, a link): the Meetings tab, the call with that agent started
  useEffect(() => {
    const t = setTimeout(() => {
      const u = new URL(window.location.href), agent = u.searchParams.get('talk');
      if (!agent || !/^[a-z0-9-]{1,40}$/.test(agent)) return;
      u.searchParams.delete('talk');
      window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
      talkTo(agent);
    }, 0);
    return () => clearTimeout(t);
  }, [talkTo]);
  // /agents?meeting=<room> (a link, a call that became a meeting: "on"): the Meetings tab, that call or meeting open
  useEffect(() => {
    const t = setTimeout(() => {
      const u = new URL(window.location.href), room = u.searchParams.get('meeting');
      if (!room || !/^(on|voice-\d{10,}-[0-9a-f]{8})$/.test(room)) return;
      u.searchParams.delete('meeting');
      window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
      setView('meetings');
      setOpenRoom({ room, n: Date.now() });
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const shown = useMemo(() => cards.filter((c) => selected?.has(c.key)), [cards, selected]);
  const shownView: TeamView = view === 'kanban' && !kanban ? 'agents' : view;

  return (
    <div className="w-full py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto flex flex-col gap-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 id="agents-page-heading" className="text-3xl font-bold text-base-content mb-2">The Team</h1>
            <p className="text-base-content/60">
              Athena leads: DataPallas and data modelling, and the plans&apos; goals. Hephaestus, Hermes and Apollo build the apps
              from the plans; Mnemosyne teaches.
            </p>
          </div>
          <button id="agents-settings-button" type="button" className="btn btn-sm" onClick={() => openTeamSettings('providers')}>Settings</button>
        </div>

        <SyncStatus sync={sync} />
        {!reachable && (
          <div className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">Letta Code is not reachable yet.</div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <TeamChips cards={cards} selected={selected ?? new Set()} onChange={setSelected} />
          <TeamViews view={shownView} onView={setView} kanban={kanban} />
        </div>
        {kanban && boards.error && <div className="alert alert-error text-sm" role="alert">Could not load the Kanban boards: {boards.error}</div>}
        {shownView === 'meetings' ? (
          <MeetingsPanel cards={cards} shown={shown} talk={talk} open={openRoom} pad={pad} />
        ) : shownView === 'plans' ? (
          <PlansView agents={shown.map((c) => c.key)} />
        ) : shownView === 'kanban' ? (
          boards.data ? <TeamKanban boards={boards.data.boards} agents={shown.map((c) => c.key)} now={boards.at} /> : <div className="py-6 text-center"><span className="loading loading-spinner" /></div>
        ) : (
          <AgentCards cards={shown} boards={kanban ? boards.data : undefined} now={boards.at} onTalk={talkTo} />
        )}
      </div>
    </div>
  );
}
