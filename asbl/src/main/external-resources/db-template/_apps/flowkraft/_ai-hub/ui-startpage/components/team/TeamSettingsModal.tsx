"use client";

import { HubModal } from "@/components/shared/HubModal";
import { AIProviders } from "@/components/agents-lc/AIProviders";
import { PromptsTab } from "@/components/prompts/PromptsTab";
import { closeTeamSettings, openTeamSettings, useTeamSettingsOpen, type SettingsTab } from "@/lib/team/teamSettings";
import { TeamTab } from "./TeamTab";
import { SttTab, VoicesTab } from "./SpeechTabs";

/*
 * The Team & AI Settings window, opened from the navbar's gear menu and from /agents (Settings): AI Providers first (what runs where, the
 * accounts, the own GPUs: the agents answer only once an account is connected), Prompts (every agent's and everyone's, the AI Copilot's
 * read-only), The Team (the chart), Speech to Text and Voices. For administrators only, as the AI is.
 */
const TABS: { key: SettingsTab; label: string }[] = [
  { key: "providers", label: "AI Providers" },
  { key: "prompts", label: "Prompts" },
  { key: "team", label: "The Team" },
  { key: "stt", label: "Speech to Text" },
  { key: "voices", label: "Voices" },
];

export function TeamSettingsModal({ enabled }: { enabled: boolean }) {
  const open = useTeamSettingsOpen();
  if (!open || !enabled) return null;
  return (
    <HubModal title="Team & AI Settings" onClose={closeTeamSettings} testId="team-settings-modal">
      <div role="tablist" className="tabs tabs-bordered mb-3" data-testid="team-settings-tabs">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={open.tab === t.key} className={`tab ${open.tab === t.key ? "tab-active" : ""}`}
            data-testid={`team-settings-tab-${t.key}`} onClick={() => openTeamSettings(t.key)}>{t.label}</button>
        ))}
      </div>
      {/* display: contents: the panel's name for the specs, the layout as without it */}
      <div className="contents" data-testid={`team-settings-panel-${open.tab}`}>
        {open.tab === "prompts" && <PromptsTab />}
        {open.tab === "team" && <TeamTab />}
        {open.tab === "providers" && <AIProviders />}
        {open.tab === "stt" && <SttTab />}
        {open.tab === "voices" && <VoicesTab />}
      </div>
    </HubModal>
  );
}
