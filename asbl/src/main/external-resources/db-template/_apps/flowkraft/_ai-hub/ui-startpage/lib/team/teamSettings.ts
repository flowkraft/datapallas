import { useSyncExternalStore } from "react";

/**
 * The Team & AI Settings window (TeamSettingsModal.tsx, mounted once in the layout): open on a tab from anywhere (the navbar's gear, /agents, the GPU
 * bar), optionally at one part of it (`focus`: the id of an element the tab scrolls to, e.g. "own-gpus").
 */
export type SettingsTab = "providers" | "prompts" | "team" | "stt" | "voices";
let open: { tab: SettingsTab; focus?: string } | null = null;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function openTeamSettings(tab: SettingsTab = "providers", focus?: string) { open = { tab, focus }; subs.forEach((f) => f()); }
export function closeTeamSettings() { if (open) { open = null; subs.forEach((f) => f()); } }
export const useTeamSettingsOpen = () => useSyncExternalStore(subscribe, () => open, () => null);
