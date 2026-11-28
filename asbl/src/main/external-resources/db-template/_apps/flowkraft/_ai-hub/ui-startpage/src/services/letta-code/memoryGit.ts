import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { agentTranscriptsDir, historyBackupsDir, memoryRepoDir, writeAtomic } from "./lettaData";

/*
 * "Wipe the git history too" (Reset Memory to Its Initial State): the memory repository of this agent becomes one single
 * commit with its files as they are now; every older commit and object is deleted, and so are its saved transcripts (its
 * reflection learns from them) and the hub's backup copies of its histories and of its helpers' conversations. The
 * repository's own config, hooks and info (installed by Letta Code) stay. There is no way back.
 * The commit is written by hand (loose objects: zlib-deflated "<type> <size>\0<body>", named by their SHA-1), so no git
 * library is needed: a blob per file, a tree per folder, one commit, refs/heads/main and HEAD, and the index (version 2) that
 * matches it, so the next commit Letta Code makes with git adds to these files instead of starting from an empty index.
 */
function writeObject(gitdir: string, type: "blob" | "tree" | "commit", body: Buffer): string {
  const raw = Buffer.concat([Buffer.from(`${type} ${body.length}\0`), body]);
  const sha = createHash("sha1").update(raw).digest("hex");
  const dir = join(gitdir, "objects", sha.slice(0, 2));
  mkdirSync(dir, { recursive: true });
  const file = join(dir, sha.slice(2));
  if (!existsSync(file)) writeFileSync(file, deflateSync(raw));
  return sha;
}

/** Git sorts a tree's entries by name, a folder's name as if it ended with "/". */
const treeOrder = (a: { name: string; dir: boolean }, b: { name: string; dir: boolean }) => {
  const x = a.dir ? `${a.name}/` : a.name, y = b.dir ? `${b.name}/` : b.name;
  return x < y ? -1 : x > y ? 1 : 0;
};

type IndexEntry = { path: string; sha: string; file: string };

function writeTree(gitdir: string, dir: string, index: IndexEntry[], prefix = ""): string | null {
  const entries: { name: string; dir: boolean; sha: string; mode: string }[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === ".git") continue;
    if (e.isDirectory()) { const sha = writeTree(gitdir, join(dir, e.name), index, `${prefix}${e.name}/`); if (sha) entries.push({ name: e.name, dir: true, sha, mode: "40000" }); }
    else if (e.isFile()) {
      const sha = writeObject(gitdir, "blob", readFileSync(join(dir, e.name)));
      entries.push({ name: e.name, dir: false, sha, mode: "100644" });
      index.push({ path: `${prefix}${e.name}`, sha, file: join(dir, e.name) });
    }
  }
  if (!entries.length) return null; // git keeps no empty folder
  entries.sort(treeOrder);
  return writeObject(gitdir, "tree", Buffer.concat(entries.map((e) => Buffer.concat([Buffer.from(`${e.mode} ${e.name}\0`), Buffer.from(e.sha, "hex")]))));
}

/** The index git keeps of the commit's files (version 2: a header, one entry per file sorted by path, the SHA-1 of it all). */
function writeIndex(gitdir: string, entries: IndexEntry[]): void {
  const sorted = [...entries].sort((a, b) => Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)));
  const parts: Buffer[] = [];
  const head = Buffer.alloc(12);
  head.write("DIRC", 0); head.writeUInt32BE(2, 4); head.writeUInt32BE(sorted.length, 8);
  parts.push(head);
  for (const e of sorted) {
    const st = statSync(e.file);
    const name = Buffer.from(e.path);
    const fixed = Buffer.alloc(62);
    const u32 = (v: number, at: number) => fixed.writeUInt32BE(v % 0x100000000, at);
    const secs = (ms: number) => Math.floor(ms / 1000), nanos = (ms: number) => Math.floor((ms % 1000) * 1e6);
    u32(secs(st.ctimeMs), 0); u32(nanos(st.ctimeMs), 4);
    u32(secs(st.mtimeMs), 8); u32(nanos(st.mtimeMs), 12);
    u32(st.dev, 16); u32(st.ino, 20); u32(0o100644, 24); u32(st.uid, 28); u32(st.gid, 32); u32(st.size, 36);
    Buffer.from(e.sha, "hex").copy(fixed, 40);
    fixed.writeUInt16BE(Math.min(name.length, 0xfff), 60);
    const pad = 8 - ((62 + name.length) % 8); // 1 to 8 NULs: the name ends with at least one
    parts.push(fixed, name, Buffer.alloc(pad));
  }
  const body = Buffer.concat(parts);
  const tmp = join(gitdir, `index.${process.pid}.tmp`);
  writeFileSync(tmp, Buffer.concat([body, createHash("sha1").update(body).digest()]));
  renameSync(tmp, join(gitdir, "index"));
}

/** One commit holding the files as they are now; every older commit, object, ref and log is gone. Returns the commit's id. */
export function squashMemoryRepo(dir: string, who: { name: string; email: string }, message: string, now = Date.now()): string {
  const gitdir = join(dir, ".git");
  if (!existsSync(gitdir)) throw new Error("The memory repository of this agent was not found.");
  for (const name of ["packed-refs", "ORIG_HEAD", "COMMIT_EDITMSG", "index", "FETCH_HEAD"]) rmSync(join(gitdir, name), { force: true });
  for (const name of ["logs", "refs", "objects", "worktrees"]) rmSync(join(gitdir, name), { recursive: true, force: true });
  for (const sub of ["refs/heads", "refs/tags", "objects/info", "objects/pack"]) mkdirSync(join(gitdir, sub), { recursive: true });
  const index: IndexEntry[] = [];
  const tree = writeTree(gitdir, dir, index) ?? writeObject(gitdir, "tree", Buffer.alloc(0));
  const when = `${Math.floor(now / 1000)} +0000`;
  const commit = writeObject(gitdir, "commit", Buffer.from(`tree ${tree}\nauthor ${who.name} <${who.email}> ${when}\ncommitter ${who.name} <${who.email}> ${when}\n\n${message}\n`));
  writeAtomic(join(gitdir, "refs", "heads", "main"), `${commit}\n`);
  writeAtomic(join(gitdir, "HEAD"), "ref: refs/heads/main\n");
  writeIndex(gitdir, index);
  return commit;
}

/** The wipe of one agent: its memory repository squashed, its transcripts and the hub's backups of it deleted. */
export function wipeHistory(agentId: string, key: string): string {
  const dir = memoryRepoDir(agentId);
  let email = `${key}@agents.local`;
  try { email = /email\s*=\s*(\S+)/.exec(readFileSync(join(dir, ".git", "config"), "utf8"))?.[1] ?? email; } catch { /* the default */ }
  const commit = squashMemoryRepo(dir, { name: key, email }, "initial state from the agent definition (history wiped)");
  const transcripts = agentTranscriptsDir(agentId);
  if (existsSync(transcripts)) for (const f of readdirSync(transcripts)) rmSync(join(transcripts, f), { recursive: true, force: true });
  rmSync(historyBackupsDir(agentId), { recursive: true, force: true });
  return commit;
}
