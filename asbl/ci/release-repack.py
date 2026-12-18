"""The two readings of a links-only repack (asbl/ci/release-repack.sh, which calls it): whether a change is links only,
and whether the built files carry the new addresses and none of the old ones. Read-only: it reads git and files, writes
nothing.

  python3 -I asbl/ci/release-repack.py links <repository> <kept commit> <commit> <path>...
      Each path (a shipped file the two commits differ in, as asbl/ci/release-repack.sh check places it) must differ only
      in datapallas.com/docs addresses: its two versions, every such address replaced by one mark, are the same bytes, and
      its mode is the same. One line per path, "LINKS <path>: <old> -> <new>, ..." or "NOT_LINKS <path>: <why>, line
      <n>: <the first line that differs>". Then the addresses the change removed and added, one "REMOVED <address>" and
      "ADDED <address>" line each (an address is written from datapallas.com/docs on: the scheme and a www. are not part
      of it). Exit 0 when every path is links only, 1 otherwise, 2 when git cannot read a path.

  python3 -I asbl/ci/release-repack.py addresses <repository> <kept commit> <commit> <kept folder> <folder> <paths> <file>...
      <paths> is a file naming the shipped files the two commits differ in, one a line (asbl/ci/release-repack.sh writes
      it): the addresses removed and added are read from their changes only. Each file (a channel's kept file: a zip, a docker save of the image, the Agora's images) is read in the kept folder
      (the kept run of <kept commit>) and in the folder (the repack of <commit>), every entry and every archive inside
      one (zips, jars, image layers with their whiteouts: a file a later layer replaces or deletes does not count),
      and the addresses <kept commit>..<commit> removed and added are counted in each. A file passes when the repack's
      holds no removed address and its added ones grew by exactly the removed ones the kept file held (each old address
      replaced by its new one, nothing lost). One line per file with the four counts and PASS or FAIL, where an old
      address was found (the entry, the address), then ADDRESSES PASS or ADDRESSES FAIL. Exit 0 or 1; 2 when a file or
      a commit cannot be read.

The addresses are read with ADDRESS below: datapallas.com/docs, then the characters a URL path, query and anchor may hold,
never ending in a full stop (the end of a sentence). A "\\/" (an escaped slash in JSON or minified JavaScript) counts as a
slash.
"""
import collections, io, json, os, re, subprocess, sys, tarfile, zipfile

ADDRESS = re.compile(rb'(?:https?://)?(?:www\.)?(datapallas\.com/docs(?:[A-Za-z0-9._~/#%?=&+:@!$*-]*[A-Za-z0-9_~/#%?=&+:@!$*-])?)')
MARK = b'\x00DATAPALLAS-DOCS-ADDRESS\x00'
ARCHIVE = re.compile(r'\.(jar|zip|war)$', re.I)


def git(repo, *args):
    return subprocess.run(['git', '-C', repo] + list(args), capture_output=True, check=False)


def blob(repo, commit, path):
    r = git(repo, 'show', f'{commit}:{path}')
    if r.returncode != 0:
        raise LookupError(f'git cannot read {path} at {commit[:8]}')
    return r.stdout


def modes(repo, kept, commit, path):
    r = git(repo, 'diff', '--raw', '--no-renames', kept, commit, '--', path)
    line = r.stdout.decode('utf-8', 'replace').strip().splitlines()
    if r.returncode != 0 or not line:
        raise LookupError(f'git diff --raw cannot read {path}')
    head = line[0].split('\t')[0].split()
    return head[0].lstrip(':'), head[1], head[4]   # old mode, new mode, status letter


def addresses(data):
    return [m.group(1).decode('ascii') for m in ADDRESS.finditer(data.replace(b'\\/', b'/'))]


def links(repo, kept, commit, paths):
    removed, added, bad = set(), set(), 0
    for p in paths:
        try:
            old_mode, new_mode, status = modes(repo, kept, commit, p)
            if status != 'M':
                print(f'NOT_LINKS {p}: {"added" if status == "A" else "deleted" if status == "D" else "status " + status}, not a changed address')
                bad += 1
                continue
            if old_mode != new_mode:
                print(f'NOT_LINKS {p}: its mode changed ({old_mode} -> {new_mode})')
                bad += 1
                continue
            old, new = blob(repo, kept, p), blob(repo, commit, p)
        except LookupError as e:
            print(f'UNREADABLE {p}: {e}')
            return 2
        old_l, new_l = ADDRESS.sub(MARK, old).split(b'\n'), ADDRESS.sub(MARK, new).split(b'\n')
        if old_l != new_l:
            n = next((i for i, (a, b) in enumerate(zip(old_l, new_l)) if a != b), min(len(old_l), len(new_l)))
            shown = (new_l[n] if n < len(new_l) else b'(the file ends)').replace(MARK, b'<address>')
            why = 'its lines differ by more than an address' if len(old_l) == len(new_l) else \
                f'{abs(len(new_l) - len(old_l))} line(s) {"added" if len(new_l) > len(old_l) else "removed"}'
            print(f'NOT_LINKS {p}: {why}, line {n + 1}: {shown.decode("utf-8", "replace").strip()[:160]}')
            bad += 1
            continue
        a_old, a_new = addresses(old), addresses(new)
        pairs = [f'{a} -> {b}' for a, b in zip(a_old, a_new) if a != b]
        removed |= set(a_old) - set(a_new)
        added |= set(a_new) - set(a_old)
        print(f'LINKS {p}: ' + ('; '.join(pairs) if pairs else 'no address changed'))
    for a in sorted(removed):
        print(f'REMOVED {a}')
    for a in sorted(added):
        print(f'ADDED {a}')
    return 1 if bad else 0


class Counts:
    """The removed and added addresses found, and where each removed one was found (the first few)."""
    def __init__(self, removed, added):
        self.removed, self.added = removed, added
        self.old, self.new, self.where = 0, 0, []

    def scan(self, data, where):
        if b'datapallas.com' not in data:
            return
        for a in addresses(data):
            if a in self.removed:
                self.old += 1
                if len(self.where) < 8:
                    self.where.append(f'{where}: {a}')
            elif a in self.added:
                self.new += 1


def scan_member(counts, name, data, depth=0):
    if ARCHIVE.search(name) and depth < 4:
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                scan_zip(counts, z, name, depth + 1)
                return
        except zipfile.BadZipFile:
            pass
    counts.scan(data, name)


def scan_zip(counts, z, prefix, depth=0):
    for i in z.infolist():
        if not i.is_dir():
            scan_member(counts, f'{prefix}!{i.filename}', z.read(i), depth)


def layer_files(tf, member):
    """The files of one image layer: {path: bytes or None (a whiteout)}, opaque folders as {folder/: 'opaque'}."""
    out = {}
    f = tf.extractfile(member)
    with tarfile.open(fileobj=f, mode='r|*') as layer:
        for m in layer:
            path = (m.name[2:] if m.name.startswith('./') else m.name).lstrip('/')   # never a leading dot: .wh.<name>
            base, leaf = os.path.split(path)
            if leaf == '.wh..wh..opq':
                out[base + '/'] = 'opaque'
            elif leaf.startswith('.wh.'):
                out[os.path.join(base, leaf[4:])] = None
            elif m.isfile():
                data = layer.extractfile(m).read()
                # only what can hold an address is kept: the rest is never read again
                out[path] = data if (b'datapallas.com' in data or ARCHIVE.search(path)) else b''
    return out


def scan_image_tar(counts, path):
    """A docker save file: each image of manifest.json, its layers from the top down, the topmost version of a path only."""
    with tarfile.open(path, 'r:') as tf:
        manifest = json.load(tf.extractfile('manifest.json'))
        cache = {}
        for image in manifest:
            seen, opaque = set(), []
            for lname in reversed(image['Layers']):
                if lname not in cache:
                    cache[lname] = layer_files(tf, tf.getmember(lname))
                files = cache[lname]
                for p, data in files.items():
                    if data == 'opaque':
                        continue
                    if p in seen or any(p.startswith(o) for o in opaque):
                        continue
                    seen.add(p)
                    if data:
                        scan_member(counts, f'{(image.get("RepoTags") or ["image"])[0]}:/{p}', data)
                opaque += [p for p, d in files.items() if d == 'opaque']


def scan_file(counts, path):
    if path.endswith('.tar'):
        scan_image_tar(counts, path)
    else:
        with zipfile.ZipFile(path) as z:
            scan_zip(counts, z, os.path.basename(path))


def changed_addresses(repo, kept, commit, paths):
    """The addresses removed and added between the two commits in the paths named, read from git's diff."""
    if not paths:
        return set(), set()
    r = git(repo, 'diff', '--no-renames', '-U0', kept, commit, '--', *[':(literal)' + p for p in paths])
    if r.returncode != 0:
        raise LookupError(f'git diff {kept[:8]} {commit[:8]} failed')
    minus, plus = set(), set()
    for line in r.stdout.split(b'\n'):
        if line.startswith(b'-') and not line.startswith(b'---'):
            minus |= set(addresses(line))
        elif line.startswith(b'+') and not line.startswith(b'+++'):
            plus |= set(addresses(line))
    return minus - plus, plus - minus


def addresses_check(repo, kept, commit, kept_dir, folder, paths_file, files):
    try:
        with open(paths_file) as f:
            paths = [line.rstrip('\n') for line in f if line.strip()]
        removed, added = changed_addresses(repo, kept, commit, paths)
    except (LookupError, OSError) as e:
        print(f'UNREADABLE {e}')
        return 2
    print(f'the addresses {kept[:8]}..{commit[:8]} changed in {len(paths)} shipped file(s): removed {len(removed)} ({", ".join(sorted(removed))}), '
          f'added {len(added)} ({", ".join(sorted(added))})')
    if not removed:
        print('ADDRESSES FAIL: the change removed no datapallas.com/docs address: nothing for a repack to carry')
        return 1
    fails = 0
    for name in files:
        k, r = Counts(removed, added), Counts(removed, added)
        try:
            scan_file(k, os.path.join(kept_dir, name))
            scan_file(r, os.path.join(folder, name))
        except (OSError, KeyError, tarfile.TarError, zipfile.BadZipFile, ValueError) as e:
            print(f'UNREADABLE {name}: {e}')
            return 2
        ok = r.old == 0 and r.new - k.new == k.old
        print(f'{"PASS" if ok else "FAIL"}  {name}: the kept file {k.old} old address(es), {k.new} new; '
              f'the repack {r.old} old, {r.new} new')
        for w in r.where:
            print(f'      an old address in the repack: {w}')
        if r.old == 0 and r.new - k.new != k.old:
            print(f'      the new addresses grew by {r.new - k.new}, not by the {k.old} old one(s) the kept file held')
        fails += 0 if ok else 1
    print('ADDRESSES PASS: the repack carries the new addresses where the kept files had the old ones, and none of the old'
          if fails == 0 else f'ADDRESSES FAIL: {fails} file(s) above')
    return 1 if fails else 0


def main(argv):
    if len(argv) >= 5 and argv[1] == 'links':
        return links(argv[2], argv[3], argv[4], argv[5:])
    if len(argv) >= 9 and argv[1] == 'addresses':
        return addresses_check(argv[2], argv[3], argv[4], argv[5], argv[6], argv[7], argv[8:])
    print(__doc__.split('\n\n')[1])
    print(__doc__.split('\n\n')[2])
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv))
