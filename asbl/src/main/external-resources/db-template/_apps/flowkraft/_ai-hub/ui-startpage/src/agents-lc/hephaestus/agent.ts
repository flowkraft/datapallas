import { COMMON_SKILLS, DEFAULT_MODEL, type AgentDef } from "../common";

// Hephaestus: backend apps and jobs (the bkend-boot-groovy-playground blueprint). db-query is given through Manage Skills.
export const hephaestus: AgentDef = {
  key: "hephaestus",
  displayName: "Hephaestus",
  role: "Backend Apps & Jobs",
  description: "Backend apps and jobs on Spring Boot and Groovy: crons, ETL pipelines, automation, the data warehouse sync; sign-in (DataPallas users, LDAP, Active Directory, OIDC such as Keycloak) and Rundeck.",
  model: DEFAULT_MODEL,
  tags: ["etl-pipelines", "automation", "jobs", "crons", "scheduling", "backend", "apache-beam", "data-pipelines", "supabase", "redis", "auth"],
  workdir: "/agents-hq/office-hephaestus",
  permissionMode: "unrestricted",
  sharedMemory: ["team.md", "office.md", "kanban-board.md", "agents-kanban-boards.md", "meetings.md", "spelling.md", "working-with-the-user.md", "feedback.md"],
  memoryDir: "memory",
  skills: [...COMMON_SKILLS, "building-custom-apps", "datapallas-scripting", "olap-data-warehouse-analytics", "sql-queries-plain-english-queries-expert", "rendering-diagrams-charts-mockups-in-chat", "plan-writing", "kanban-board", "my-prompts"],
  optionalSkills: ["db-query"],
  voice: { vocabulary: ["Hephaestus", "DataPallas", "Spring Boot", "Groovy", "Apache Beam", "Quartz", "cron", "dbt", "ClickHouse", "Supabase", "Keycloak", "Rundeck"] },
};
