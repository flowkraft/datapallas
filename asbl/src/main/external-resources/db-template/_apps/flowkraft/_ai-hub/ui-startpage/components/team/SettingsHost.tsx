"use client";

import { useDpSession } from "@/components/layout/DpSession";
import { PromptsModal } from "@/components/prompts/PromptsModal";
import { TeamSettingsModal } from "./TeamSettingsModal";

/** The Team & AI Settings window and the Prompts window (Alt+P), on every page, for whoever may use the AI (as the AI Hub window). */
export function SettingsHost() {
  const { needsSignIn, canUseAi, dashboardsOnly } = useDpSession();
  const on = !!canUseAi && !needsSignIn && !dashboardsOnly;
  return (
    <>
      <TeamSettingsModal enabled={on} />
      <PromptsModal enabled={on} />
    </>
  );
}
