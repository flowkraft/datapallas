// Several memory files in one commit (see README.md). One change to the bundle letta.js of the pinned Letta Code:
// its App Server writes memory files one at a time (write_memory_file: one file, one commit), and the hub seeds a new agent
// with some thirty files, so a first start made some thirty commits per agent, over two connections per file. The change
// adds write_memory_files: { request_id, agent_id, files: [{ path, content }], commit_message? }. It checks every path as
// write_memory_file does (relative, inside the agent's memory root), writes them all, then commits them together with the
// same commitMemoryWrite write_memory_file uses, so the memory folder's hooks check that commit as they check the others.
// When the commit fails, the files written are put back as they were. The answer is write_memory_files_response
// { success, paths, committed, commit_sha } or { success: false, error }; memory_updated names every path.
// usage: node memory-files.mjs <letta.js>. Run at image build (the Dockerfile). Idempotent on a bundle it patched itself; exits 1 (the
// build stops) when an anchor is not found exactly once (e.g. after an upgrade: find the same code in the new letta.js and adjust
// that anchor here, or drop this patch when Letta Code offers the same).
import { readFileSync, writeFileSync } from "node:fs";
const file = process.argv[2];
if (!file) { console.error("memory-files: usage: node memory-files.mjs <letta.js>"); process.exit(1); }
let s = readFileSync(file, "utf8");
const count = (x) => s.split(x).length - 1;
const once = (x) => { const n = count(x); if (n !== 1) { console.error(`memory-files: expected 1 x, found ${n} x: ${x.slice(0, 80)}`); process.exit(1); } };
const swap = (from, to) => { once(from); s = s.split(from).join(to); };

const IS = `function isWriteMemoryFilesCommand(value) {
  if (!value || typeof value !== "object")
    return false;
  const c = value;
  return c.type === "write_memory_files" && typeof c.request_id === "string" && typeof c.agent_id === "string" && Array.isArray(c.files) && c.files.length > 0 && c.files.every((f) => f && typeof f.path === "string" && typeof f.content === "string") && (c.commit_message === undefined || typeof c.commit_message === "string");
}
`;
const HANDLER = `  if (isWriteMemoryFilesCommand(parsed)) {
    runDetachedListenerTask2("write_memory_files", async () => {
      const sendFailure = (error4) => {
        safeSocketSend(socket, {
          type: "write_memory_files_response",
          request_id: parsed.request_id,
          agent_id: parsed.agent_id,
          success: false,
          error: error4
        }, "listener_write_memory_files_send_failed", "listener_write_memory_files");
      };
      const { readFile: readFileMf, writeFile: writeFileMf, mkdir: mkdirMf, rm: rmMf } = await import("node:fs/promises");
      const { existsSync: existsSyncMf } = await import("node:fs");
      const { dirname: dirnameMf, isAbsolute: isAbsoluteMf, join: joinMf, normalize: normalizeMf, relative: relativeMf, sep: sepMf } = await import("node:path");
      const written = [];
      let settled = false;
      try {
        const {
          getScopedMemoryFilesystemRoot: getScopedMemoryFilesystemRoot2,
          ensureLocalMemfsCheckout: ensureLocalMemfsCheckout2,
          isMemfsEnabledOnServer: isMemfsEnabledOnServer2
        } = await Promise.resolve().then(() => (init_memory_filesystem2(), exports_memory_filesystem));
        const { commitMemoryWrite: commitMemoryWrite2 } = await Promise.resolve().then(() => (init_memory_git(), exports_memory_git));
        const memoryRoot = getScopedMemoryFilesystemRoot2(parsed.agent_id);
        const files = [];
        for (const f of parsed.files) {
          const absolutePath = normalizeMf(joinMf(memoryRoot, f.path));
          const rel = relativeMf(memoryRoot, absolutePath);
          if (isAbsoluteMf(f.path) || f.path.length === 0 || rel.startsWith("..") || rel === "" || isAbsoluteMf(rel) || rel.split(sepMf).includes("..")) {
            sendFailure(\`write_memory_files: \${f.path}: path must be a non-empty relative path inside the memory root\`);
            return;
          }
          files.push({ absolutePath, pathspec: rel.split(sepMf).join("/"), content: f.content });
        }
        if (!existsSyncMf(joinMf(memoryRoot, ".git"))) {
          const enabled = await isMemfsEnabledOnServer2(parsed.agent_id);
          if (!enabled) {
            sendFailure("write_memory_files: memfs is not enabled for this agent");
            return;
          }
          await ensureLocalMemfsCheckout2(parsed.agent_id);
          if (!existsSyncMf(joinMf(memoryRoot, ".git"))) {
            sendFailure("write_memory_files: failed to initialize local memory checkout");
            return;
          }
        }
        for (const f of files) {
          written.push({ absolutePath: f.absolutePath, before: existsSyncMf(f.absolutePath) ? await readFileMf(f.absolutePath) : null });
          await mkdirMf(dirnameMf(f.absolutePath), { recursive: true });
          await writeFileMf(f.absolutePath, Buffer.from(f.content, "utf-8"));
        }
        const { getBackend: getBackend2 } = await Promise.resolve().then(() => (init_backend2(), exports_backend));
        const backend3 = getBackend2();
        const memorySyncMode = backend3.capabilities.localMemfs && !backend3.capabilities.remoteMemfs ? "local" : undefined;
        let agentName = parsed.agent_id;
        try {
          const agent = await backend3.retrieveAgent(parsed.agent_id);
          if (agent.name && agent.name.trim().length > 0) {
            agentName = agent.name.trim();
          }
        } catch {}
        const pathspecs = [...new Set(files.map((f) => f.pathspec))];
        const reason = parsed.commit_message?.trim() || \`Update \${pathspecs.length} memory files\`;
        const commitResult = await commitMemoryWrite2({
          memoryDir: memoryRoot,
          pathspecs,
          reason,
          author: {
            agentId: parsed.agent_id,
            authorName: agentName,
            authorEmail: \`\${parsed.agent_id}@letta.com\`
          },
          ...memorySyncMode ? { syncMode: memorySyncMode } : {}
        });
        settled = true;
        if (commitResult.committed && !memorySyncMode) {
          await awaitMemoryPushBounded("write_memory_files", parsed.agent_id, memoryRoot);
        }
        if (commitResult.committed) {
          safeSocketSend(socket, {
            type: "memory_updated",
            affected_paths: pathspecs,
            timestamp: Date.now()
          }, "listener_write_memory_files_send_failed", "listener_write_memory_files");
        }
        safeSocketSend(socket, {
          type: "write_memory_files_response",
          request_id: parsed.request_id,
          agent_id: parsed.agent_id,
          paths: pathspecs,
          success: true,
          committed: commitResult.committed,
          ...commitResult.sha ? { commit_sha: commitResult.sha } : {}
        }, "listener_write_memory_files_send_failed", "listener_write_memory_files");
      } catch (err) {
        if (!settled) {
          for (const w of written.reverse()) {
            try {
              if (w.before === null) await rmMf(w.absolutePath, { force: true });
              else await writeFileMf(w.absolutePath, w.before);
            } catch {}
          }
        }
        trackListenerError4("listener_write_memory_files_failed", err, "listener_memory_write");
        warnMemoryCommand(\`[Listen] write_memory_files error: \${err instanceof Error ? err.message : "Unknown error"}\`);
        sendFailure(err instanceof Error ? err.message : "Failed to write memory files");
      }
    });
    return true;
  }
`;
const AT_IS = `\nfunction isDeleteMemoryFileCommand(value) {\n`;
const FROM_IN = `isWriteMemoryFileCommand(parsed) || isDeleteMemoryFileCommand(parsed)`;
const TO_IN = `isWriteMemoryFileCommand(parsed) || isWriteMemoryFilesCommand(parsed) || isDeleteMemoryFileCommand(parsed)`;
const AT_HANDLER = `  if (isWriteMemoryFileCommand(parsed)) {\n    runDetachedListenerTask2("write_memory_file", async () => {\n`;

if (count(IS) === 1 && count(TO_IN) === 1 && count(HANDLER) === 1) { console.log("memory-files: already patched"); process.exit(0); }
if (count("\nfunction isWriteMemoryFilesCommand(")) { console.error("memory-files: the bundle was patched by another memory-files.mjs: start from a fresh one"); process.exit(1); }
// the names the new branch takes from the bundle, as write_memory_file uses them in handleMemoryProtocolCommand
once("\nfunction handleMemoryProtocolCommand(parsed, context3) {\n  const { socket, safeSocketSend, runDetachedListenerTask: runDetachedListenerTask2 } = context3;\n");
once(AT_HANDLER);
const single = s.slice(s.indexOf(AT_HANDLER), s.indexOf("  if (isDeleteMemoryFileCommand(parsed)) {\n", s.indexOf(AT_HANDLER)));
for (const name of ["(init_memory_filesystem2(), exports_memory_filesystem)", "(init_memory_git(), exports_memory_git)", "(init_backend2(), exports_backend)",
  "awaitMemoryPushBounded(", "trackListenerError4(", "warnMemoryCommand(", "commitMemoryWrite: commitMemoryWrite2", "backend3.capabilities.localMemfs"]) {
  if (!single.includes(name)) { console.error(`memory-files: write_memory_file's handler no longer uses ${name}: adjust the new branch`); process.exit(1); }
}
swap(AT_IS, `\n// memory-files.mjs: several memory files in one commit (see /patches/memory-files.mjs)\n${IS}function isDeleteMemoryFileCommand(value) {\n`);
swap(FROM_IN, TO_IN);
swap(AT_HANDLER, `  // memory-files.mjs: write_memory_files, several memory files in one commit\n${HANDLER}${AT_HANDLER}`);
writeFileSync(file, s);
console.log("memory-files: patched (write_memory_files: several memory files in one commit)");
