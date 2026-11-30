"use client";

/**
 * Chat2Mnemo — inline chat with Mnemosyne, the standalone Data Learning Tutor (her practice loop
 * is the hands-on koans — you write the SQL). A thin wrapper over the shared ChatAgentPage;
 * Mnemosyne's config sets `showDbConnection: true` and `chat2db: false`: the DB connection bar, so
 * she is told about the database you connect, over the plain OpenAI adapter transport; you run the
 * SQL yourself in the SQL panel, she never does. See lib/chat/agents.tsx.
 */

import { ChatAgentPage } from "@/components/chat/ChatAgentPage";
import { CHAT_AGENTS } from "@/lib/chat/agents";

export default function Chat2MnemoPage() {
  return <ChatAgentPage config={CHAT_AGENTS.mnemosyne} />;
}
