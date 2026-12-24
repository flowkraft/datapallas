import { COMMON_SKILLS, DEFAULT_MODEL, type AgentDef } from "../common";

// Hermes: Grails portals (the grails-playground blueprint).
export const hermes: AgentDef = {
  key: "hermes",
  displayName: "Hermes",
  role: "UI Apps - Grails",
  description: "Grails portals: self-service document portals and admin screens on Grails and Groovy.",
  model: DEFAULT_MODEL,
  tags: ["web-apps", "admin-panels", "self-service-document-portals", "analytics-dashboards", "stack:grails"],
  workdir: "/agents-hq/office-hermes",
  permissionMode: "unrestricted",
  sharedMemory: ["team.md", "office.md", "kanban-board.md", "agents-kanban-boards.md", "meetings.md", "spelling.md", "working-with-the-user.md", "feedback.md"],
  memoryDir: "memory",
  skills: [...COMMON_SKILLS, "building-custom-apps", "building-ai-agents-in-custom-apps", "rendering-diagrams-charts-mockups-in-chat", "plan-writing", "kanban-board", "my-prompts"],
  voice: { vocabulary: ["Hermes", "DataPallas", "Grails", "Groovy", "GSP", "GORM", "daisyUI", "Tailwind"] },
};
