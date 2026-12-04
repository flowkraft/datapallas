'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AgentCards, TeamChips, TeamViews, type CardView, type TeamView } from '@/components/agents-lc/AgentCards';
import { useBoards } from '@/components/agent-board/BoardsTab';
import { TeamKanban } from '@/components/agent-board/BoardCard';
import { SyncStatus, type SyncStatusView } from '@/components/agents-lc/SyncStatus';
import { PlansView } from '@/components/agents-lc/PlansView';
import { openTeamSettings } from '@/lib/team/teamSettings';
import { MeetingsPanel } from '@/components/agents-lc/MeetingsPanel';
import { openAgentChat } from '@/lib/hub-window/windowStore';
import { ActionsButton } from '@/components/agents-lc/ActionsModal';

/** The ⚡ Actions button (several agents, one send): hidden for now; its window and its API stay as they are. */
const SHOW_ACTIONS = false;

/**
 * The Agents page on Letta Code, two tabs. The Team: a chip per agent; Agents View, the cards with their Kanban boards; Plans, the plans of the
 * shared lobby and of the selected agents' offices, each opening on the Agora window's Plans tab; Kanban View, the selected agents' boards as
 * one. Meetings: a call with an agent (a card's Talk or /agents?talk=<agent> starts it), a meeting of several agents and the History of both
 * (/agents?meeting=<room> opens one). Above both, the state of the sync the hub runs by itself whenever Letta Code starts. The boards show while the
 * switch AGENTS_KANBAN_BOARDS is on. No Provision: the agents are created and refreshed without a button. Settings opens
 * the Team & AI Settings window on AI Providers (accounts and the agents' main model), as the navbar's gear does.
 */
export default function AgentsLcPage() {
  const [cards, setCards] = useState<CardView[]>([]);
  const [sync, setSync] = useState<SyncStatusView | null>(null);
  const [hasModel, setHasModel] = useState(true);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [kanban, setKanban] = useState(false);
  const [pad, setPad] = useState(false);
  const [openRoom, setOpenRoom] = useState<{ room: string; n: number } | null>(null);
  const [tab, setTab] = useState<'team' | 'meetings'>('team');
  const [view, setView] = useState<TeamView>('agents');
  const [talk, setTalk] = useState<{ agent: string; n: number } | null>(null);
  const talkTo = useCallback((agent: string) => { setTab('meetings'); setTalk({ agent, n: Date.now() }); }, []);
  const boards = useBoards(kanban);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/agents-lc', { cache: 'no-store' });
      const j = await r.json();
      setCards(j.cards ?? []);
      setSync(j.sync ?? null);
      setHasModel(j.hasMainModel !== false);
      setKanban(j.kanbanBoards === true);
      setPad(j.sensitivePad === true);
      setSelected((s) => s ?? new Set((j.cards ?? []).map((c: CardView) => c.key)));
    } catch { /* the next load tries again */ }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    // faster while the sync runs or waits, slower once all is set up
    const t = setInterval(load, sync && sync.phase === 'done' && sync.ready ? 30000 : 3000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load, sync?.phase, sync?.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // /agents?chat=<agent> (a card's Chat link, the builders' old chat pages): that agent's chat box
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
      setTab('meetings');
      setOpenRoom({ room, n: Date.now() });
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const shown = useMemo(() => cards.filter((c) => selected?.has(c.key)), [cards, selected]);
  const shownView: TeamView = view === 'kanban' && !kanban ? 'agents' : view;

  return (
    <div className="w-full py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto flex flex-col gap-6">
        <div className="flex items-end justify-between gap-4 border-b border-base-300">
          <div className="flex items-end gap-2">
            <div id="agents-page-heading" role="tablist" aria-label="The Team or Meetings" className="flex gap-2">
              {([['team', 'The Team'], ['meetings', 'Meetings']] as const).map(([k, label]) => (
                <button key={k} type="button" role="tab" id={`agents-tab-${k}`} aria-selected={tab === k} onClick={() => setTab(k)}
                  className={`px-4 pb-2 -mb-px border-b-2 text-2xl font-bold ${tab === k ? 'border-primary text-base-content' : 'border-transparent text-base-content/50 hover:text-base-content'}`}>
                  {label}
                </button>
              ))}
            </div>
            {/* Looks like a tab, but it is a link: the agents' offices (/workspaces) open in a new browser tab */}
            <Link id="agents-link-workspaces" href="/workspaces" target="_blank" rel="noopener noreferrer" title="The agents' offices, in a new tab"
              className="px-4 pb-2 -mb-px border-b-2 border-transparent text-2xl font-bold text-base-content/50 hover:text-base-content">
              Workspaces
            </Link>
          </div>
          {SHOW_ACTIONS && <ActionsButton />}
        </div>
        {tab === 'team' && (
          <p id="agents-team-intro" className="text-base-content/60 -mt-2">
            Athena leads: DataPallas and data modelling, and the plans&apos; goals. Hephaestus, Hermes and Apollo build the apps
            from the plans; Mnemosyne teaches.
          </p>
        )}

        {!hasModel && (
          <div id="agents-no-ai-account" className="flex flex-wrap items-center gap-3 rounded-lg border border-base-300 border-l-4 border-l-info bg-base-200/60 px-4 py-3 text-sm">
            <span>The agents need an AI account to answer: in AI Providers, save the API key of an AI account, then choose the agents&apos; model.</span>
            <button type="button" id="agents-configure-ai" className="btn btn-sm btn-outline" onClick={() => openTeamSettings('providers')}>Configure AI Provider(s)</button>
          </div>
        )}
        <SyncStatus sync={sync} />

        {tab === 'meetings' ? (
          <MeetingsPanel cards={cards} talk={talk} open={openRoom} pad={pad} />
        ) : (<>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TeamChips cards={cards} selected={selected ?? new Set()} onChange={setSelected} />
          <TeamViews view={shownView} onView={setView} kanban={kanban} />
        </div>
        {kanban && boards.error && <div id="agents-boards-error" className="alert alert-error text-sm" role="alert">Could not load the Kanban boards: {boards.error}</div>}
        {shownView === 'plans' ? (
          <PlansView agents={shown.map((c) => c.key)} />
        ) : shownView === 'kanban' ? (
          boards.data ? <TeamKanban boards={boards.data.boards} agents={shown.map((c) => c.key)} now={boards.at} /> : <div id="agents-boards-loading" className="py-6 text-center"><span className="loading loading-spinner" /></div>
        ) : (
          <AgentCards cards={shown} boards={kanban ? boards.data : undefined} now={boards.at} onTalk={talkTo} />
        )}
        </>)}
      </div>
    </div>
  );
}
