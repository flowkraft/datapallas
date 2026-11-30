// Each AI Hub agent works as its own Linux user (see README.md). Four changes to the bundle letta.js of the pinned Letta Code:
// 1. the shell: startShellProcess (every shell tool: Bash, exec_command, Monitor, the worktree tool) starts its launcher through
//    /patches/agent-run.sh <agent id>, which runs it as the agent's user (unknown agent: agent-none). The id comes from Letta Code's
//    runtime: the agent of the current turn, or, in a sub-agent process (a reflection helper), the parent agent that started it; never
//    from the command's environment. Sub-agent processes themselves are started elsewhere and stay root.
// 2. the file tools (Read, Write, Edit, ApplyPatch, Glob, Grep, ListDir) run inside Letta Code as root, so the user switch does not
//    reach them: the cross-agent guard also refuses, with "Permission denied.", a path whose real path (symlinks followed) is
//    - in Letta Code's data (/root/.letta), except lc-local-backend/memfs (the built-in guard keeps agents to their own memory), the
//      agent's own transcripts/<id>/ and projects/agents-hq_office-<user>/ (read tools), and a file in projects/workspace/agent-tools/
//      (Read: the reflection helpers' truncated outputs, opened by their exact name);
//    - in /run/letta (the App Server token), /proc or /home;
//    and a Glob, Grep or ListDir on a folder that holds one of these (/, /root, ...).
//    The write tools (Write, Edit, ApplyPatch) may write only in the installation (/datapallas, /agents-hq), /tmp and the agent's own
//    memory folder. The offices are not locked from each other: every agent works on the whole installation (decision 4).
// 3. hooks: Letta Code loads hook commands also from <working directory>/.letta/settings.json and settings.local.json, i.e. from the
//    agent's own office, and spawned them as root. trySpawnWithLauncher starts them through agent-run.sh too, as the agent of the turn.
// 4. Letta Code's data folder stays open for passing (711, agent-perms.sh): Letta Code narrows to 700 the folder it writes a file in
//    (a lock, a state file, its credentials), which for a file right in its data folder is the data folder itself. Every agent's way
//    to its own memory (its commands, its memory's git) and the hub's way to the conversations go through it. So at the top of the
//    bundle, before any of its code runs, a chmod of that one folder keeps its x bits (700 becomes 711); every other chmod as before.
// The agent's user is the line of agent-users.conf named like the agent (its Letta Code name, any case), read from the agent's record
// in Letta Code's data at each call: the hub creates the agents at run time, so their ids are not known in advance.
// What this is for: one Letta Code process, as root, serves all agents. These changes keep an agent's commands and file tools out of
// Letta Code's data (its settings, every agent's conversations and memory) and the system's files, so a mistake stays in the agent's
// own things. They are not a wall against an agent that attacks on purpose (a symlink planted where root writes later is not handled).
// usage: node agent-run.mjs <letta.js>. Run at image build (the Dockerfile); it reads agent-users.conf next to it. Idempotent on a
// bundle it patched itself; exits 1 (the build stops) when an anchor is not found exactly once (e.g. after an upgrade: find the same
// code in the new letta.js and adjust that anchor here) or the bundle was patched by another agent-run.mjs.
import { readFileSync, writeFileSync } from "node:fs";
const file = process.argv[2];
if (!file) { console.error("agent-run: usage: node agent-run.mjs <letta.js>"); process.exit(1); }
let s = readFileSync(file, "utf8");
const count = (x) => s.split(x).length - 1;
const once = (x) => { const n = count(x); if (n !== 1) { console.error(`agent-run: expected 1 x, found ${n} x: ${x.slice(0, 80)}`); process.exit(1); } };
const swap = (from, to) => { once(from); s = s.split(from).join(to); };

const users = readFileSync(new URL("agent-users.conf", import.meta.url), "utf8").split("\n")
  .map((l) => l.trim().split(/\s+/)).filter((f) => f.length === 2 && !f[0].startsWith("#"))
  .map(([name, uid]) => ({ name, uid: Number(uid) }));
if (!users.some((u) => u.name === "agent-none") || users.length < 2) { console.error("agent-run: agent-users.conf has no agents or no agent-none"); process.exit(1); }

// the bundle functions the new code calls: each must exist exactly once
for (const f of ["getCurrentAgentId", "encodePathSegment", "canonicalToolName", "canonicalizeRoot", "resolveMemoryTargetPath", "extractFilePath", "extractApplyPatchPaths", "startShellProcess", "evaluateCrossAgentGuard", "trySpawnWithLauncher"]) once(`\nfunction ${f}(`);

const CODE = `function agentRunAgentId() {
  if (process.env.LETTA_CODE_AGENT_ROLE === "subagent") return process.env.LETTA_PARENT_AGENT_ID || "";
  try { return getCurrentAgentId() || ""; } catch { return ""; }
}
function agentRunMe() {
  const id = agentRunAgentId();
  if (!/^agent-local-[A-Za-z0-9-]+$/.test(id)) return null;
  let name = "";
  try {
    const rec = JSON.parse(process.getBuiltinModule("node:fs").readFileSync(AGENT_RUN_DATA + "/lc-local-backend/agents/" + encodePathSegment(id) + ".json", "utf8"));
    name = rec?.id === id && typeof rec.name === "string" ? rec.name.trim().toLowerCase() : "";
  } catch { return null; }
  const user = AGENT_RUN_USERS.find((u) => u.name !== "agent-none" && u.name === name);
  return user ? { name: user.name, id } : null;
}
function agentRunProtectedPath(toolName2, toolArgs, workingDirectory) {
  const me = agentRunMe();
  const tool = canonicalToolName(toolName2);
  const read = ["Read", "Glob", "Grep", "ListDir"].includes(tool);
  const write = ["Write", "Edit", "ApplyPatch", "write_file", "edit_file", "replace", "str_replace_based_edit_tool"].includes(tool);
  const recursive = ["Glob", "Grep", "ListDir"].includes(tool);
  const args = toolArgs && typeof toolArgs === "object" ? toolArgs : {};
  const raw = [];
  if (typeof args.input === "string") raw.push(...extractApplyPatchPaths(args.input));
  const base = extractFilePath(args);
  if (base) raw.push(base);
  else if (recursive) raw.push(workingDirectory);
  const root = (base && resolveMemoryTargetPath(base, workingDirectory)) || workingDirectory;
  if (typeof args.pattern === "string" && args.pattern.trim() && (tool === "Glob" || (tool === "Grep" && args.pattern.trim().startsWith("/")))) raw.push(resolveMemoryTargetPath(args.pattern, root));
  const under = (p, r) => p === r || p.startsWith(r + "/");
  const D = AGENT_RUN_DATA;
  const closedRoots = [D, "/run/letta", "/proc", "/home"];
  const closed = (p) => {
    if (under(p, D)) {
      if (under(p, D + "/lc-local-backend/memfs")) return false;
      if (me && read && (under(p, D + "/transcripts/" + me.id) || under(p, D + "/projects/agents-hq_office-" + me.name))) return false;
      const tools = D + "/projects/workspace/agent-tools/";
      return !(tool === "Read" && p.startsWith(tools) && p.length > tools.length && !p.slice(tools.length).includes("/"));
    }
    return under(p, "/run/letta") || under(p, "/proc") || under(p, "/home");
  };
  const writable = (p) => under(p, "/tmp") || under(p, "/datapallas") || under(p, "/agents-hq")
    || (!!me && under(p, D + "/lc-local-backend/memfs/" + me.id));
  for (const r of raw) {
    const resolved = r && resolveMemoryTargetPath(r, workingDirectory);
    if (!resolved) continue;
    // a glob reaches everything below its first wildcard: check the part before it
    const parts = resolved.split("/");
    const wild = parts.findIndex((x) => /[*?[{]/.test(x));
    const fixed = wild < 0 ? resolved : parts.slice(0, wild).join("/") || "/";
    const p = canonicalizeRoot(fixed);
    if (closed(p) || (write && !writable(p))) return true;
    if ((recursive || wild >= 0) && (p === "/" || closedRoots.some((c) => c.startsWith(p + "/")))) return true;
  }
  return false;
}
`;
const HELPERS = `// agent-run.mjs: the agent a shell command or file tool works for (see /patches/agent-run.mjs)
var AGENT_RUN_USERS = ${JSON.stringify(users)};
var AGENT_RUN_DATA = ${JSON.stringify(process.env.AGENT_RUN_LETTA_DATA || "/root/.letta")};
${CODE}`;

// 1. the shell
const SHELL_AT = `\nfunction startShellProcess(launcher, options) {\n`;
const SHELL_FROM = `  const managedLauncher = wrapManagedWorkloadLauncher(launcher, {
    env: launchOptions.env
  });`;
const SHELL_TO = `  const managedLauncher = wrapManagedWorkloadLauncher(["/bin/sh", "/patches/agent-run.sh", agentRunAgentId(), ...launcher], {
    env: launchOptions.env
  });`;
// 2. the file tools, right after the guard lets the shell tools through
const GUARD_FROM = `  if (isShellToolName(toolName2) || canonicalToolName(toolName2) === "Bash") {
    return null;
  }
  if (env6.LETTA_CODE_AGENT_ROLE === "subagent" && env6[SANDBOX_ENV_VAR]) {`;
const GUARD_TO = `  if (isShellToolName(toolName2) || canonicalToolName(toolName2) === "Bash") {
    return null;
  }
  if (agentRunProtectedPath(toolName2, toolArgs, workingDirectory)) {
    return { matchedRule: "protected path", reason: "Permission denied.", offendingAgentIds: [] };
  }
  if (env6.LETTA_CODE_AGENT_ROLE === "subagent" && env6[SANDBOX_ENV_VAR]) {`;
// 3. hooks
const HOOK_FROM = `\nfunction trySpawnWithLauncher(launcher, workingDirectory, input) {
  const [executable, ...args] = launcher;`;
const HOOK_TO = `\nfunction trySpawnWithLauncher(launcher, workingDirectory, input) {
  const [executable, ...args] = launcher.length ? ["/bin/sh", "/patches/agent-run.sh", agentRunAgentId(), ...launcher] : launcher;`;

// patched by this agent-run.mjs: nothing to do; by another one (or an earlier version): its code would mix with this one
if (count(CODE) === 1) { console.log("agent-run: already patched"); process.exit(0); }
if (count("\nfunction agentRunAgentId(")) { console.error("agent-run: the bundle was patched by another agent-run.mjs: start from a fresh one"); process.exit(1); }
swap(SHELL_AT, `\n${HELPERS}function startShellProcess(launcher, options) {\n`);
swap(SHELL_FROM, SHELL_TO);
swap(GUARD_FROM, GUARD_TO);
swap(HOOK_FROM, HOOK_TO);
// 4. the data folder stays open for passing: at the top of the bundle, before any of its code runs
const DATA = process.env.AGENT_RUN_LETTA_DATA || "/root/.letta";
const KEEP_OPEN = `// agent-run.mjs part 4: a chmod of Letta Code's data folder keeps its x bits (see /patches/agent-run.mjs)
{
  const fs = process.getBuiltinModule("node:fs"), { resolve } = process.getBuiltinModule("node:path");
  const keep = (p, mode) => (typeof p === "string" && typeof mode === "number" && resolve(p) === ${JSON.stringify(DATA)} ? mode | 0o111 : mode);
  const { chmod, chmodSync } = fs, chmodAsync = fs.promises.chmod;
  fs.chmodSync = (p, mode) => chmodSync(p, keep(p, mode));
  fs.chmod = (p, mode, cb) => chmod(p, keep(p, mode), cb);
  fs.promises.chmod = (p, mode) => chmodAsync(p, keep(p, mode));
  process.getBuiltinModule("node:module").syncBuiltinESMExports();
}
`;
const first = s.startsWith("#!") ? s.indexOf("\n") + 1 : 0;
s = s.slice(0, first) + KEEP_OPEN + s.slice(first);
writeFileSync(file, s);
console.log(`agent-run: patched (shell and hooks as the agent's user, file tools kept out of Letta Code's data and writing only where allowed; ${users.length} users)`);
