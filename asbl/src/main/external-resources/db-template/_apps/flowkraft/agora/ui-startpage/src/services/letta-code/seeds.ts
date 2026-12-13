import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import type { AgentDef } from "../../agents-lc/common";
import { teamMarkdown } from "../../agents-lc/team";
import { RETIRED_SKILLS } from "./seedPlan";

/*
 * Where an agent's initial state comes from: its memory files (src/agents-lc/<key>/memory/ and the _shared/memory/ files it
 * lists; team.md is made from src/agents-lc/team.ts) and its skills (the hub's one .skills/ folder). The hub container sees both through its /agora mount; a developer
 * running the scripts from ui-startpage/ sees them next to the code.
 */
export type SeedFile = { path: string; content: string };

const firstExisting = (...dirs: string[]) => dirs.find((d) => existsSync(d)) ?? dirs[dirs.length - 1];

export const agentsLcDir = () => process.env.AGENTS_LC_DIR || firstExisting("/agora/ui-startpage/src/agents-lc", join(process.cwd(), "src", "agents-lc"));
export const skillsDir = () => process.env.AGORA_SKILLS_DIR || firstExisting("/agora/.skills", join(process.cwd(), "..", ".skills"));
/** The hub's own data folder (the datapallas-agora-fe-data volume): the Manage Skills choices live there, beside the hub's database. */
export const hubDataDir = () => process.env.AGORA_DATA_DIR || join(process.cwd(), "data");

/** Every non-empty file under `dir`, with paths relative to it ("/" separators) behind `prefix`; Python caches left out. */
export function loadSeedFiles(dir: string, prefix = ""): SeedFile[] {
  const out: SeedFile[] = [];
  if (!existsSync(dir)) return out;
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) { if (name !== "__pycache__") walk(full); continue; }
      const content = readFileSync(full, "utf8");
      if (content.length) out.push({ path: prefix + relative(dir, full).split("\\").join("/"), content });
    }
  };
  walk(dir);
  return out;
}

/*
 * Which skills an agent has: its definition's `skills`, with the user's changes from Manage Skills on top, kept in one small
 * file in the hub's data folder so a sync or a memory reset does not undo them:
 *   { "<agent key>": { "add": ["datapallas-dashboards"], "remove": ["olap-data-warehouse-analytics"] } }
 */
export type Overrides = Record<string, { add: string[]; remove: string[] }>;

export const overridesFile = () => join(hubDataDir(), "skills-overrides.json");

export function readOverrides(): Overrides {
  try {
    const j = JSON.parse(readFileSync(overridesFile(), "utf8"));
    const out: Overrides = {};
    for (const [k, v] of Object.entries<{ add?: unknown; remove?: unknown } | null>(j && typeof j === "object" ? j : {})) {
      out[k] = { add: Array.isArray(v?.add) ? v.add.map(String) : [], remove: Array.isArray(v?.remove) ? v.remove.map(String) : [] };
    }
    return out;
  } catch { return {}; }
}

function writeOverrides(o: Overrides) {
  const file = overridesFile();
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(o, null, 2) + "\n");
  renameSync(tmp, file);
}

const validName = (n: string) => /^[a-z0-9][a-z0-9-]*$/.test(n);
export const skillExists = (name: string) => validName(name) && existsSync(join(skillsDir(), name, "SKILL.md"));

/** Every skill of the .skills folder with the description from its SKILL.md frontmatter. */
export function skillCatalog(): { name: string; description: string }[] {
  const dir = skillsDir();
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => skillExists(n)).sort().map((name) => {
    const text = readFileSync(join(dir, name, "SKILL.md"), "utf8").replace(/\r\n/g, "\n");
    const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
    const m = /^description:[ \t]*(.*)$/m.exec(fm);
    let description = m?.[1]?.trim() ?? "";
    if (/^[|>][+-]?$/.test(description)) {
      const rest = fm.slice(fm.indexOf(m![0]) + m![0].length).split("\n").slice(1);
      description = rest.filter((l, i) => rest.slice(0, i + 1).every((x) => !x.trim() || /^\s/.test(x))).map((l) => l.trim()).filter(Boolean).join(" ");
    }
    return { name, description };
  });
}

/** The skills the agent should have now: its definition, minus what the user took away, plus what the user gave it (only skills that exist). */
export function skillNames(def: AgentDef, overrides: Overrides = readOverrides()): string[] {
  const o = overrides[def.key] ?? { add: [], remove: [] };
  const names = new Set(def.skills.filter((n) => !o.remove.includes(n)));
  for (const n of o.add) names.add(n);
  return Array.from(names).filter(skillExists).sort();
}

/** Forgets the Manage Skills choices about a skill DataPallas no longer ships (seedPlan.ts RETIRED_SKILLS); the file is written only when it held one. The keys of the agents whose choices changed. */
export function forgetRetiredSkillChoices(): string[] {
  const all = readOverrides();
  const changed: string[] = [];
  for (const [key, o] of Object.entries(all)) {
    const add = o.add.filter((n) => !RETIRED_SKILLS.includes(n));
    const remove = o.remove.filter((n) => !RETIRED_SKILLS.includes(n));
    if (add.length === o.add.length && remove.length === o.remove.length) continue;
    changed.push(key);
    if (add.length || remove.length) all[key] = { add, remove }; else delete all[key];
  }
  if (changed.length) writeOverrides(all);
  return changed;
}

/** Records the user's choice in Manage Skills: `wanted` true = the agent has the skill from now on. A choice equal to the definition leaves no trace. */
export function setSkillWanted(def: AgentDef, name: string, wanted: boolean): void {
  if (!skillExists(name)) throw new Error(`There is no skill "${name}".`);
  const all = readOverrides();
  const o = all[def.key] ?? { add: [], remove: [] };
  const inDefinition = def.skills.includes(name);
  o.add = o.add.filter((n) => n !== name);
  o.remove = o.remove.filter((n) => n !== name);
  if (wanted && !inDefinition) o.add.push(name);
  if (!wanted && inDefinition) o.remove.push(name);
  if (o.add.length || o.remove.length) all[def.key] = { add: o.add.sort(), remove: o.remove.sort() }; else delete all[def.key];
  writeOverrides(all);
}

/** The files of one skill as the agent's memory holds them (skills/<name>/...). */
export const skillFiles = (name: string): SeedFile[] => (skillExists(name) ? loadSeedFiles(join(skillsDir(), name), `skills/${name}/`) : []);

export const memoryFolder = (def: AgentDef) => join(agentsLcDir(), def.key, def.memoryDir);

/** The agent's own memory files, the shared ones it lists (its own file of the same name wins), and its skills. */
export function agentSeedFiles(def: AgentDef, overrides?: Overrides): SeedFile[] {
  const own = loadSeedFiles(memoryFolder(def));
  const shared = (def.sharedMemory ?? []).filter((n) => !own.some((f) => f.path === n)).map((n) => ({
    path: n,
    content: n === "team.md" ? teamMarkdown() : readFileSync(join(agentsLcDir(), "_shared", "memory", n), "utf8"), // team.md: from the one team source
  }));
  const skills = skillNames(def, overrides).flatMap((n) => skillFiles(n));
  return [...own, ...shared, ...skills];
}
