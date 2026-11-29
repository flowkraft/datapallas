import { COMMON_SKILLS, DEFAULT_MODEL, type AgentDef } from "../common";

// Pythia: dormant (decision 40). Only /chat2pythia, typed by the user, reaches her; every list filters her out.
export const pythia: AgentDef = {
  key: "pythia",
  displayName: "Pythia",
  description: "WordPress portals: WordPress, PHP, the Sage theme and PODS content types.",
  model: DEFAULT_MODEL,
  tags: ["web-apps", "admin-panels", "self-service-document-portals", "stack:wordpress-with-sage-pods"],
  workdir: "/agents-hq/office-pythia",
  permissionMode: "unrestricted",
  sharedMemory: ["team.md", "office.md", "working-with-the-user.md"],
  memoryDir: "memory",
  skills: [...COMMON_SKILLS, "frontend-design", "rendering-diagrams-charts-mockups-in-chat", "plan-writing"],
  dormant: true,
  voice: { vocabulary: ["Pythia", "DataPallas", "WordPress", "PODS", "Sage", "PHP"] },
};
