// The skills of every AI Hub agent on Letta Code, as the agents' definitions give them (src/agents-lc).
//
// Letta Code lists an agent's skills from each SKILL.md's frontmatter (name and description), so a skill named in a
// definition without that folder or that frontmatter reaches the agent as nothing. This spec checks every agent's list
// against the shared .skills/ folder.
//
// The second group holds Athena's dashboard-patterns skill to its wiring: in her list and only hers, described,
// with its SKILL.md and the references that file names on disk, and pointed at from her role.

import * as fs from "fs";
import * as path from "path";

import { listAgentDefs, getAgentDef } from "@/src/agents-lc/registry";
import type { AgentDef } from "@/src/agents-lc/common";

const HUB_DIR = path.resolve(
  __dirname,
  "../../../../asbl/src/main/external-resources/db-template/_apps/flowkraft/_ai-hub",
);
const SKILLS_DIR = path.join(HUB_DIR, ".skills");
const AGENTS_DIR = path.join(HUB_DIR, "ui-startpage/src/agents-lc");
const PATTERNS = "datapallas-dashboard-patterns";

/** A SKILL.md's frontmatter (between the first two `---` lines), or null. */
function frontmatterOf(skill: string): string | null {
  const file = path.join(SKILLS_DIR, skill, "SKILL.md");
  if (!fs.existsSync(file)) return null;
  const m = fs.readFileSync(file, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return m ? m[1] : null;
}

function athena(): AgentDef {
  const found = getAgentDef("athena");
  expect(found).withContext("the registry holds Athena").toBeDefined();
  return found as AgentDef;
}

describe("SKILLS — every agent's skills are real skills Letta Code can list", () => {
  for (const agent of listAgentDefs()) {
    it(`${agent.key}: each skill (and optional skill) has a SKILL.md with its name and a description`, () => {
      const all = [...agent.skills, ...(agent.optionalSkills ?? [])];
      expect(all.length).withContext(`${agent.key} has skills`).toBeGreaterThan(0);
      expect(new Set(all).size).withContext(`${agent.key}: no skill listed twice`).toBe(all.length);
      for (const skill of all) {
        const fm = frontmatterOf(skill);
        expect(fm).withContext(`${skill}/SKILL.md with frontmatter`).not.toBeNull();
        expect(fm ?? "").withContext(`${skill}: name`).toMatch(new RegExp(`^name:\\s*${skill}\\s*$`, "m"));
        expect(fm ?? "").withContext(`${skill}: description`).toMatch(/^description:/m);
      }
    });
  }
});

describe("SKILLS — Athena's dashboard-patterns skill is wired end to end", () => {
  it("is in Athena's skills once, right after datapallas-dashboards", () => {
    const skills = athena().skills;
    expect(skills.filter((s) => s === PATTERNS).length).withContext("listed once").toBe(1);
    expect(skills.indexOf(PATTERNS))
      .withContext("right after datapallas-dashboards")
      .toBe(skills.indexOf("datapallas-dashboards") + 1);
  });

  it("has a real description about dashboards", () => {
    const fm = frontmatterOf(PATTERNS) ?? "";
    const description = fm.slice(fm.search(/^description:/m));
    expect(description.length).toBeGreaterThan(40);
    expect(description).toContain("dashboards");
  });

  it("has a SKILL.md on disk that names every reference it keeps, and each one exists", () => {
    const skillMd = path.join(SKILLS_DIR, PATTERNS, "SKILL.md");
    expect(fs.existsSync(skillMd)).withContext(skillMd).toBeTrue();
    const text = fs.readFileSync(skillMd, "utf8");
    const named = [...text.matchAll(/`((?:[a-z0-9-]+)\.md)`/g)].map((m) => m[1]);
    const expected = [
      "column-roles.md",
      "data-kinds.md",
      "layout-and-widgets.md",
      "sql-shapes.md",
      "live-demos.md",
      "worked-example-northwind.md",
    ];
    for (const file of expected) {
      expect(named).withContext(`SKILL.md names ${file}`).toContain(file);
      const onDisk = path.join(SKILLS_DIR, PATTERNS, "references", file);
      expect(fs.existsSync(onDisk)).withContext(onDisk).toBeTrue();
      expect(fs.statSync(onDisk).size).withContext(`${file} is not empty`).toBeGreaterThan(500);
    }
  });

  it("is Athena's alone", () => {
    for (const agent of listAgentDefs().filter((a) => a.key !== "athena")) {
      expect([...agent.skills, ...(agent.optionalSkills ?? [])])
        .withContext(`${agent.key} does not list ${PATTERNS}`)
        .not.toContain(PATTERNS);
    }
  });

  it("is pointed at from Athena's role", () => {
    const role = path.join(AGENTS_DIR, "athena", athena().memoryDir, "role.md");
    expect(fs.existsSync(role)).withContext(role).toBeTrue();
    expect(fs.readFileSync(role, "utf8")).toContain(PATTERNS);
  });
});
