import { COMMON_SKILLS, DEFAULT_MODEL, type AgentDef } from "../common";

// Apollo: Next.js apps (the next-playground blueprint).
export const apollo: AgentDef = {
  key: "apollo",
  displayName: "Apollo",
  role: "UI Apps - Next.js",
  description: "Next.js apps: self-service portals and dashboards on Next.js, React, TypeScript, Tailwind and daisyUI.",
  model: DEFAULT_MODEL,
  tags: ["web-apps", "admin-panels", "self-service-document-portals", "analytics-dashboards", "stack:nextjs-with-tailwind"],
  workdir: "/agents-hq/office-apollo",
  permissionMode: "unrestricted",
  sharedMemory: ["team.md", "office.md", "kanban-board.md", "agents-kanban-boards.md", "meetings.md", "spelling.md", "working-with-the-user.md", "feedback.md"],
  memoryDir: "memory",
  skills: [...COMMON_SKILLS, "building-custom-apps", "building-ai-agents-in-custom-apps", "olap-data-warehouse-analytics", "rendering-diagrams-charts-mockups-in-chat", "plan-writing", "kanban-board", "my-prompts"],
  voice: { vocabulary: ["Apollo", "DataPallas", "Next.js", "React", "TypeScript", "Tailwind", "daisyUI", "shadcn", "Drizzle"] },
};
