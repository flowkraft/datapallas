/*
 * The tabs of the Agora window, in their order (N shows the next one; after the last, the first): an agent tab shows its agent's Kanban board
 * as slides and its chat box; the Grails / Next.js tab has a switch for whose (Hermes for Grails, Apollo for Next.js); Plans shows the plans.
 * Athena's tab is the first and the one P opens. Athena's and the builders' tabs have the Code Server inner tab: on the builder's project,
 * on Athena's office (she has no project).
 */
export type HubTabKey = "athena" | "hephaestus" | "builders" | "plans";
export type HubTab = { key: HubTabKey; title: string; icon: string; agents: string[]; what: string; code?: boolean };

export const HUB_TABS: HubTab[] = [
  { key: "athena", title: "DataPallas & Data Modelling", icon: "📊", agents: ["athena"], what: "DataPallas and data modelling", code: true },
  { key: "hephaestus", title: "Backend Apps/Jobs", icon: "⚙️", agents: ["hephaestus"], what: "the backend apps and jobs", code: true },
  { key: "builders", title: "Grails / Next.js UI Apps", icon: "🖥️", agents: ["hermes", "apollo"], what: "the UI apps", code: true },
  { key: "plans", title: "Plans", icon: "🗂️", agents: [], what: "the plans" },
];
export const FIRST_TAB: HubTabKey = "athena";
export const BUILDER_LABEL: Record<string, string> = { hermes: "Grails", apollo: "Next.js" };

export const tabOf = (key: HubTabKey) => HUB_TABS.find((t) => t.key === key) ?? HUB_TABS[0];
export const nextTab = (key: HubTabKey): HubTabKey => HUB_TABS[(HUB_TABS.findIndex((t) => t.key === key) + 1) % HUB_TABS.length].key;
/** The tab of an agent (Hermes and Apollo share theirs), undefined for an agent without one (Mnemosyne, Pythia). */
export const tabOfAgent = (agent: string): HubTabKey | undefined => HUB_TABS.find((t) => t.agents.includes(agent))?.key;
/** The tab's agent: on the Grails / Next.js tab the one its switch picks. */
export const agentOfTab = (key: HubTabKey, builder: string): string | undefined => (key === "builders" ? (tabOf(key).agents.includes(builder) ? builder : "hermes") : tabOf(key).agents[0]);

/** The installation's folders as the Code Server opens them (it has the installation at /datapallas). */
export const CODE_SERVER_HQ = "/datapallas/_apps/flowkraft/agora/agents-headquarter";
/** The project each builder works in (its role.md names it): what the Code Server inner tab opens. */
export const PROJECTS: Record<string, string> = {
  hephaestus: "/datapallas/_apps/flowkraft/bkend-boot-groovy-playground",
  hermes: "/datapallas/_apps/flowkraft/grails-playground",
  apollo: "/datapallas/_apps/flowkraft/next-playground",
};
/** The Code Server on one folder, written for this machine (lib/app-url.ts turns it into the viewer's address). */
export const codeServerOn = (folder: string) => `http://localhost:8442/?folder=${encodeURIComponent(folder)}`;
/**
 * The Code Server on a workspace file (it has ../__devcontainer/workspaces at /workspaces): its folder, in its colours.
 * With `openFile` (a path in the Code Server: /datapallas/...), that file opened in an editor too (VS Code's payload
 * openFile).
 */
export const codeServerWorkspace = (file: string, openFile?: string) =>
  `http://localhost:8442/?workspace=${encodeURIComponent(file)}` +
  (openFile ? `&payload=${encodeURIComponent(JSON.stringify([["openFile", `vscode-remote://${openFile}`]]))}` : "");
/**
 * Whether this browser opened the Code Server on a workspace before (a tab of the Workspaces page, by its key): the first
 * time it opens a file of its own as well; after that the Code Server reopens what the user had open. `store` is the
 * browser's localStorage, null where there is none (then: never opened).
 */
const openedKey = (tab: string) => `agora-code-server-opened-${tab}`;
export const codeServerOpenedBefore = (tab: string, store: Pick<Storage, "getItem"> | null): boolean => {
  try { return !!store?.getItem(openedKey(tab)); } catch { return false; }
};
export const rememberCodeServerOpened = (tab: string, store: Pick<Storage, "setItem"> | null): void => {
  try { store?.setItem(openedKey(tab), new Date().toISOString()); } catch { /* no storage */ }
};
/**
 * How the Agora opens a Code Server address, in a tab or in a frame: through /code-server, which waits while the Code Server
 * is not ready yet (it is set up in the background after the Agora starts) and then opens it (lib/code-server-state.ts).
 */
export const whenCodeServerReady = (url: string) => `/code-server?to=${encodeURIComponent(url)}`;
export const officeFolder = (agent: string) => `${CODE_SERVER_HQ}/office-${agent}`;
/** The folder the Code Server inner tab opens for an agent: a builder's project, Athena's office; none for the others. */
export const codeFolderOf = (agent: string): string | undefined => PROJECTS[agent] ?? (agent === "athena" ? officeFolder(agent) : undefined);

/** A link of the 🔗 Links window: whose (before it), where it goes (a new tab), its words, and a note after it. */
export type HubLink = { url: string; label: string; note?: string };

/** The links of a tab ("🔗 Links"). `app` turns an address of this machine into the viewer's (lib/app-url.ts appUrl). */
export function linksOf(key: HubTabKey, agent: string | undefined, name: (k: string) => string, app: (u: string) => string = (u) => u): HubLink[] {
  const code = (folder: string, label: string): HubLink => ({ url: app(whenCodeServerReady(codeServerOn(folder))), label, note: "Code Server" });
  if (key === "plans") return [code(CODE_SERVER_HQ, "The agents' headquarters")];
  if (!agent) return [];
  return [code(officeFolder(agent), `${name(agent)}'s office`), ...(PROJECTS[agent] ? [code(PROJECTS[agent], `${name(agent)}'s project`)] : [])];
}
