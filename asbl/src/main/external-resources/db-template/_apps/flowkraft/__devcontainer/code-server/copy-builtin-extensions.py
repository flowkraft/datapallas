#!/usr/bin/env python3
# code-server's built-in extensions, installed at the image's build into its own folder (BUILTIN_EXTENSIONS_DIR), copied
# at each start, before code-server runs, into code-server's extensions folder (CODE_SERVER_EXTENSIONS_DIR), which the
# Agora keeps on a volume (datapallas-agora-cs-extensions) so that a user's own extensions survive a recreate. A built-in
# one is copied when that folder has no copy of it, or only an older version (a new release's); a same or newer version
# there (the user updated it) is kept. Everything else there stays: the user's own extensions, Claude Code's. The folder
# of a replaced older version is removed. Both folders list their extensions in extensions.json, code-server's own list;
# an extension uninstalled there leaves its folder named in .obsolete (code-server removes it later), so a built-in one
# copied in again is copied afresh and taken off that list.
# Prints what it copied; exit 1 when it could not (code-server starts anyway).
import json
import os
import re
import shutil
import sys

SRC = os.environ.get("BUILTIN_EXTENSIONS_DIR", "/opt/code-server/builtin-extensions")
DST = os.environ.get("CODE_SERVER_EXTENSIONS_DIR", "/root/.local/share/code-server/extensions")
LIST = "extensions.json"
OBSOLETE = ".obsolete"


def read_json(folder, name, empty):
    path = os.path.join(folder, name)
    if not os.path.exists(path):
        return empty
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(folder, name, value):
    path = os.path.join(folder, name)
    with open(path + ".new", "w", encoding="utf-8") as f:
        json.dump(value, f)
    os.replace(path + ".new", path)


def ident(entry):
    return entry["identifier"]["id"].lower()


def folder_of(entry):
    return entry.get("relativeLocation") or os.path.basename(entry["location"]["path"])


def version_key(version):
    return tuple(int(n) for n in re.findall(r"\d+", version.split("-")[0]))


def main():
    builtin, there = read_json(SRC, LIST, []), read_json(DST, LIST, [])
    obsolete = read_json(DST, OBSOLETE, {})
    os.makedirs(DST, exist_ok=True)
    copied = []
    for entry in builtin:
        same = [e for e in there if ident(e) == ident(entry)]
        if any(version_key(e["version"]) >= version_key(entry["version"]) and os.path.isdir(os.path.join(DST, folder_of(e)))
               for e in same):
            continue
        name = folder_of(entry)
        target = os.path.join(DST, name)
        if obsolete.pop(name, None) is not None:
            shutil.rmtree(target, ignore_errors=True)
            write_json(DST, OBSOLETE, obsolete)
        if not os.path.isdir(target):
            partial = target + ".copying"
            shutil.rmtree(partial, ignore_errors=True)
            shutil.copytree(os.path.join(SRC, name), partial, symlinks=True)
            os.rename(partial, target)
        new = json.loads(json.dumps(entry))
        new["location"]["path"] = target
        if "fsPath" in new["location"]:
            new["location"]["fsPath"] = target
        if "external" in new["location"]:
            new["location"]["external"] = "file://" + target
        there = [e for e in there if ident(e) != ident(entry)] + [new]
        for old in same:
            if folder_of(old) != name:
                shutil.rmtree(os.path.join(DST, folder_of(old)), ignore_errors=True)
        copied.append("%s %s" % (ident(entry), entry["version"]))
    if copied:
        write_json(DST, LIST, there)
        print("copy-builtin-extensions: copied in " + ", ".join(copied))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # code-server starts anyway, with what its folder has
        print("copy-builtin-extensions: could not copy the built-in extensions: %s" % e, file=sys.stderr)
        sys.exit(1)
