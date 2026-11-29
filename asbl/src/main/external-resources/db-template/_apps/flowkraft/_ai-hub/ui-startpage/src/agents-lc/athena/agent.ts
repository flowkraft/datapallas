import { COMMON_SKILLS, DEFAULT_MODEL, type AgentDef } from "../common";

// Athena: DataPallas and data modelling; reports and admin work, never DataPallas's own code (decision 11). db-query is given through Manage Skills.
export const athena: AgentDef = {
  key: "athena",
  displayName: "Athena",
  description: "DataPallas guru and data modelling / business analysis expert: reports, bursting, distribution, dashboards, cubes, SQL and the installation's administration.",
  model: DEFAULT_MODEL,
  tags: ["DataPallas", "reporting", "sql", "data-modeling", "analytics", "data-warehousing", "olap", "business-analysis"],
  workdir: "/agents-hq/office-athena",
  permissionMode: "unrestricted",
  sharedMemory: ["team.md", "office.md", "kanban-board.md", "agents-kanban-boards.md", "meetings.md", "spelling.md", "working-with-the-user.md"],
  memoryDir: "memory",
  skills: [...COMMON_SKILLS, "datapallas-quickstart-setup-installation", "datapallas-configuration", "datapallas-report-bursting", "datapallas-report-distribution", "datapallas-variables", "datapallas-quality-assurance", "datapallas-database-connections", "datapallas-semantic-layer-cubes", "datapallas-data-exploration", "datapallas-report-generation", "datapallas-dashboards", "datapallas-dashboard-patterns", "explore-data-canvases", "datapallas-scripting", "datapallas-self-service-document-web-portal", "datapallas-server", "troubleshooting-datapallas", "datapallas-ui-and-docs-navigation", "datapallas-cookbook", "data-modelling", "business-analysis", "sql-queries-plain-english-queries-expert", "chat2db-jupyter-interface", "olap-data-warehouse-analytics", "troubleshoot-cloudbeaver", "rendering-diagrams-charts-mockups-in-chat", "plan-writing", "kanban-board", "my-prompts"],
  optionalSkills: ["db-query"],
  voice: { vocabulary: ["Athena", "DataPallas", "bursting", "Chat2DB", "CloudBeaver", "DuckDB", "ClickHouse", "OLAP", "Groovy", "Northwind"] },
};
