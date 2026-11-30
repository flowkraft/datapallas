import { COMMON_SKILLS, DEFAULT_MODEL, type AgentDef } from "../common";

// Mnemosyne: the data tutor; her page /chat2mnemo. No team memory: she stands apart. db-query is given through Manage Skills.
export const mnemosyne: AgentDef = {
  key: "mnemosyne",
  displayName: "Mnemosyne",
  role: "Learning Tutor",
  description: "The data tutor: teaches SQL and data modelling by doing, with the DataZeus koans on the Northwind data. Not part of the building team.",
  model: DEFAULT_MODEL,
  tags: ["tutor", "learning", "DataZeus", "sql", "data-modeling", "koans", "education", "hands-on"],
  workdir: "/agents-hq/office-mnemosyne",
  permissionMode: "unrestricted",
  sharedMemory: ["office.md", "meetings.md", "spelling.md", "working-with-the-user.md", "feedback.md"],
  memoryDir: "memory",
  skills: [...COMMON_SKILLS, "datazeus-tutor", "data-modelling", "rendering-diagrams-charts-mockups-in-chat", "my-prompts"],
  optionalSkills: ["db-query"],
  voice: { vocabulary: ["Mnemosyne", "DataZeus", "koan", "Northwind", "DuckDB", "PostgreSQL", "CloudBeaver", "SQL"] },
};
