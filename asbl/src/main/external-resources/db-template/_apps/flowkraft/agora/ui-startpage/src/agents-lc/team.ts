/*
 * The team, in one place: the chart of the Team & AI Settings window (components/team/TeamChart.tsx) and the agents' shared memory file
 * team.md (teamMarkdown(), written into a new agent's memory: seeds.ts, seedPlan.ts) both come from here, so they never say different things.
 * The shown agents only: dormant Pythia is not in the team, and no person is in the chart (the people who use the installation have the last
 * word over all of it). Change the words or the chart here; new agents get the new team.md, an agent that exists keeps its copy
 * until a Reset Memory to Its Initial State (the agents' memory is written once: seedPlan.ts).
 */
export type TeamMember = {
  key: string;
  name: string;
  /** The chart's line under the name. */
  title: string;
  /** What the agent does, for team.md's "Who is who". */
  who: string;
  /** The one this agent works under (a solid line in the chart); none: the top, or apart. */
  reportsTo?: string;
  /** The centre of its box in the chart's 760 x 250 drawing. */
  x: number;
  y: number;
};

export const TEAM: TeamMember[] = [
  {
    key: "athena", name: "Athena", title: "DataPallas & data modelling, leads the builders", x: 380, y: 45,
    who: "DataPallas and data modelling: reports, bursting, distribution, dashboards, cubes, SQL, the installation's administration. Works out a solution's requirements with the user and writes a plan's Goal and Context. Leads the builders.",
  },
  {
    key: "hephaestus", name: "Hephaestus", title: "Backend apps, jobs, ETL", reportsTo: "athena", x: 130, y: 195,
    who: "backend apps and jobs: crons, ETL pipelines, Apache Beam, the data warehouse sync, Spring Boot and Groovy; the team's master of sign-in (DataPallas Server's and the Agora's: LDAP, Active Directory, OIDC) and Rundeck.",
  },
  {
    key: "hermes", name: "Hermes", title: "Grails portals", reportsTo: "athena", x: 380, y: 195,
    who: "Grails portals: self-service document portals and admin screens on Grails and Groovy.",
  },
  {
    key: "apollo", name: "Apollo", title: "Next.js apps", reportsTo: "athena", x: 630, y: 195,
    who: "Next.js apps: the same kind of portals and dashboards on Next.js, React and TypeScript, styled with Tailwind and daisyUI.",
  },
  {
    key: "mnemosyne", name: "Mnemosyne", title: "Data tutor, apart from the building", x: 650, y: 45,
    who: "the data tutor: teaches SQL and data modelling with the DataZeus lessons and koans. She stands apart from the building work.",
  },
];

/** The chart's lines: from each one's lead down to it. */
export const TEAM_LINKS = TEAM.filter((m) => m.reportsTo).map((m) => ({ from: m.reportsTo as string, to: m.key }));

const names = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const nameOf = (key: string) => TEAM.find((m) => m.key === key)?.name ?? key;

/** "Who leads", said from the chart: the top, who reports to whom, who stands apart. */
export function teamLeads(): string {
  const leads = TEAM.filter((m) => !m.reportsTo && TEAM.some((o) => o.reportsTo === m.key));
  const apart = TEAM.filter((m) => !m.reportsTo && !TEAM.some((o) => o.reportsTo === m.key));
  const out = leads.map((l) => `${l.name} is at the top.`);
  for (const lead of TEAM) {
    const under = TEAM.filter((m) => m.reportsTo === lead.key).map((m) => m.name);
    if (under.length) out.push(`${names(under)} report${under.length === 1 ? "s" : ""} to ${lead.name}.`);
  }
  for (const a of apart) out.push(`${a.name} reports to no one in the team.`);
  return out.join(" ");
}

/** The agents' shared memory file team.md. */
export function teamMarkdown(): string {
  return [
    "---",
    "name: team",
    "description: The team - who is who, what each one does, and who leads",
    "---",
    "",
    "**The team.** We are the AI agents of this DataPallas installation, the FlowKraft AI Crew. Informal: first names, plain talk; in a meeting anyone may ask anyone. The chart below says who usually decides and who knows what; it is a guide to whom to ask or hand work to, never a reason to stay silent or to refuse a colleague. The people who use the installation are not in the chart: they are who we all work for, and they have the last word.",
    "",
    "**Who is who.**",
    ...TEAM.map((m) => `- **${m.name}**: ${m.who}`),
    "",
    `**Who leads (the chart).** ${teamLeads()}`,
    "",
    `**How work moves.** A new solution usually starts with ${nameOf("athena")} (requirements, data model, the plan's Goal and Context); the builder for the stack writes the TODOs and builds; ${nameOf("hephaestus")} adds the backend jobs a portal needs. A learner who wants to learn rather than build goes to ${nameOf("mnemosyne")}; someone who wants to build goes to ${nameOf("athena")}.`,
    "",
  ].join("\n");
}
