#!/bin/sh
# Once, on an installation updated from a version before the offices (agents-headquarter/README.md): each agent's folder in
# agents-output-artifacts/ moves into its office. Nothing is overwritten: a file whose place in the office is taken stays where it
# is and is named here, as is anything that is not an agent's folder; the old folder goes when it is empty. Runs as root from
# start.sh before agent-perms.sh, which then opens the moved files to the agents' group. Nothing to move: prints nothing.
#   move-old-artifacts.sh [<old folder> <offices folder>]
set -u
OLD="${1:-/datapallas/_apps/flowkraft/_ai-hub/agents-output-artifacts}"
HQ="${2:-/agents-hq}"
AGENTS=" athena hephaestus hermes apollo pythia mnemosyne "
say() { echo "move-old-artifacts: $*"; }

[ -d "$OLD" ] || exit 0
[ -d "$HQ" ] || { say "$HQ is missing: $OLD left as it is"; exit 0; }
moved=0
kept=0
list=$(mktemp) || exit 0
for d in "$OLD"/* "$OLD"/.[!.]*; do
  [ -e "$d" ] || [ -L "$d" ] || continue
  name=$(basename "$d")
  case "$AGENTS" in *" $name "*) ;; *) say "kept $d (not an agent's folder)"; kept=$((kept + 1)); continue ;; esac
  if [ -L "$d" ] || [ ! -d "$d" ]; then say "kept $d (not a folder)"; kept=$((kept + 1)); continue; fi
  office="$HQ/office-$name"
  (cd "$d" && find . \( -type f -o -type l \) -print) > "$list"
  while IFS= read -r rel; do
    rel=${rel#./}
    if [ -e "$office/$rel" ] || [ -L "$office/$rel" ]; then
      say "kept $d/$rel (office-$name/$rel exists)"; kept=$((kept + 1))
    elif mkdir -p "$(dirname "$office/$rel")" 2>/dev/null && mv "$d/$rel" "$office/$rel" 2>/dev/null; then
      moved=$((moved + 1))
    else
      say "kept $d/$rel (could not move it)"; kept=$((kept + 1))
    fi
  done < "$list"
  find "$d" -depth -type d -empty -delete 2>/dev/null
done
rm -f "$list"
if rmdir "$OLD" 2>/dev/null; then
  say "$moved files moved into the offices; $OLD removed"
else
  say "$moved files moved into the offices; $kept left in $OLD (named above)"
fi
