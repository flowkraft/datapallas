// The Agora's agents on Letta Code. Parallel to src/agents (the old Letta): nothing here imports from there.

export type PermissionMode = "standard" | "acceptEdits" | "unrestricted" | "strict";

export type AgentDef = {
  /** Registry key. It is also the agent's name on the App Server (its Linux user maps from it) and the agent in the endpoint URL. */
  key: string;
  displayName: string;
  /** The agent's role, after its name on its card of the Agents page: "Athena (Data Lead)". */
  role?: string;
  /** Other names a user may call the agent by (meetings and speech-recognition hints); the display name stays the official one. */
  aliases?: string[];
  description: string;
  /** Model handle on the App Server, for example "openai-compatible/<model-id>". */
  model: string;
  tags?: string[];
  /** Working directory of its sessions on the App Server: its office (the shell and the project skills start here). */
  workdir: string;
  /** What its tool calls may do without asking. Nobody can answer an approval in a chat or voice turn, so every agent is "unrestricted". */
  permissionMode: PermissionMode;
  /** Context window of the model in tokens; applied to the agent when set. */
  contextWindowLimit?: number;
  /** Files of src/agents-lc/_shared/memory/ (by file name) seeded into this agent's memory too (team.md is made from team.ts); its own file of the same name wins. */
  sharedMemory?: string[];
  /** Folder (relative to src/agents-lc/<key>/) whose files seed the agent's memory. */
  memoryDir: string;
  /** Skills it has: folder names under the hub's .skills/ folder, the one source of the skills. */
  skills: string[];
  /** Skills the Manage Skills grid can give it; not given by default (db-query: no data reaches the model unless the user wants it). */
  optionalSkills?: string[];
  /** A dormant agent exists (definition, memory, user, office, sync) but no list, screen, meeting or team memory shows it. */
  dormant?: boolean;
  /** Voice calls. Read by the voice worker; never synced into the agent. */
  voice?: {
    /** The agent's text-to-speech voice id; unset until it is picked in the Voices tab. */
    voiceId?: string;
    /** Names and terms the speech recognizer tends to get wrong; the transcript repair uses them. */
    vocabulary?: string[];
  };
};

/** The model every agent uses unless its page overrides it (Details or Debug tab). */
export const DEFAULT_MODEL = `${process.env.LETTA_LLM_PROVIDER || "openai-compatible"}/${process.env.LETTA_LLM_MODEL || "unset"}`;

/** Skills every agent has: the browser (decision 46), web search, what the block in front of each message says (the user's screen), and messages to a colleague. */
export const COMMON_SKILLS = ["agent-browser", "better-web-search", "what-the-user-sees", "agent2agent-communication"];
