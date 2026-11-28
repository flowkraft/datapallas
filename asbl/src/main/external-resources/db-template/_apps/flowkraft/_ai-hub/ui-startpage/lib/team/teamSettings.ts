import { useSyncExternalStore } from "react";

/** The Team & AI Settings window (TeamSettingsModal.tsx, mounted once in the layout): open on a tab from anywhere (the navbar's gear, /agents). */
export type SettingsTab = "prompts" | "team" | "providers";
let open: { tab: SettingsTab } | null = null;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function openTeamSettings(tab: SettingsTab = "prompts") { open = { tab }; subs.forEach((f) => f()); }
export function closeTeamSettings() { if (open) { open = null; subs.forEach((f) => f()); } }
export const useTeamSettingsOpen = () => useSyncExternalStore(subscribe, () => open, () => null);
