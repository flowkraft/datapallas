// watch-tree: watch a folder tree for changed files, one fs.watch per FOLDER.
//
// Why not node's fs.watch(root, { recursive: true }): on Linux, node 20 builds that mode in JavaScript and watches
// every FILE by its inode. A save that writes a new file and renames it over the old one (sed -i, an editor's or an
// agent's safe save) gives the name a new inode; node keeps watching the old one, and every later change to that
// file goes unseen until the watcher restarts (dp-dev, 2026-12-15: a .java saved that way never rebuilt again). A
// folder's own watch reports its entries by NAME, whatever their inode. The same code on every OS: fs.watch on a
// folder works alike on Windows, macOS and Linux.
//
//   watchTree(root, onChange[, skipFolder])
//     onChange(fullPath)  a file under root written, created, renamed or deleted; for a folder that appears, each
//                         file already in it too (a git checkout makes the folder and its files at once)
//     skipFolder(name)    true for a folder name that is not watched, nor anything in it (node_modules, ...)
//   Returns the number of folders it watches.

const fs = require("fs");
const path = require("path");

function watchTree(root, onChange, skipFolder = () => false) {
  const watchers = new Map(); // folder -> its fs.watch

  // A folder that is gone, or made again under the same name: stop its watch and those under it.
  function forget(folder) {
    for (const [dir, w] of watchers) {
      if (dir === folder || dir.startsWith(folder + path.sep)) {
        w.close();
        watchers.delete(dir);
      }
    }
  }

  function reportFiles(folder) {
    let entries = [];
    try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(folder, e.name);
      if (e.isDirectory()) { if (!skipFolder(e.name)) reportFiles(full); } else onChange(full);
    }
  }

  function watchFolder(folder, isNew) {
    if (watchers.has(folder)) return;
    let watcher;
    try {
      watcher = fs.watch(folder, (_event, name) => {
        if (!name) return;
        const full = path.join(folder, name.toString());
        let stat = null;
        try { stat = fs.statSync(full); } catch { /* deleted or renamed away */ }
        if (!stat) { forget(full); onChange(full); return; }
        if (!stat.isDirectory()) { onChange(full); return; }
        // A folder made, or deleted and made again (its inode number may come back, so it is not compared): watch it
        // anew. Its parent hears of a folder only when it is made, removed, renamed or its rights change: rarely.
        if (skipFolder(name.toString())) return;
        forget(full);
        watchFolder(full, true);
      });
    } catch { return; }
    watcher.on("error", () => forget(folder));
    watchers.set(folder, watcher);
    let entries = [];
    try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(folder, e.name);
      if (e.isDirectory()) { if (!skipFolder(e.name)) watchFolder(full, isNew); } else if (isNew) onChange(full);
    }
  }

  watchFolder(root, false);
  return watchers.size;
}

module.exports = { watchTree };
