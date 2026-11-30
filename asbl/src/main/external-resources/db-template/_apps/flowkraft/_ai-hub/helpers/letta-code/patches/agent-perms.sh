#!/bin/sh
# Owners, modes and ACLs that keep each agent's memory and Letta Code's data private (see README.md). Runs as root.
#   agent-perms.sh                           at every start, before `letta server` (start.sh)
#   agent-perms.sh --agent <id> <user> <uid> before each command of an agent (agent-run.sh): its own folders, when not yet its own
# Rules:
# - /root 711 and Letta Code's data folders (/root/.letta, lc-local-backend, its memfs, transcripts, projects): 711 (pass through, no
#   listing), new entries root-only (default ACL), every entry in them closed to group and others;
# - per agent: memfs/<id>, transcripts/<id> and projects/agents-hq_office-<user> (its memory, its reflection payloads, its truncated
#   tool output) owned by the agent, 700, with a default ACL so what root (Letta Code) creates there later stays the agent's;
# - /run/agent-git 711, one folder per user (700, the user's), for agent-git.sh's index files;
# - the hub's user (HUB_UID, 1001; it mounts the data volume for Agents Events & Debug): reads and writes the conversations, the agent
#   records, every agent's memory repository and transcripts (ACL plus default ACL), and nothing else of Letta Code's data;
# - the installation (/datapallas, and /agents-hq when it is mounted on its own): group agents reads and writes everything, existing
#   and new (ACL plus default ACL), so every agent works on the whole installation (decision 4). Set once; at each start after,
#   only what came in since without the group's write gets it (a file copied in with its own mode, 644, narrows its ACL mask: an
#   update, the testground's copy). On a file system without ACLs (a Windows bind mount) it prints a note and goes on: there every
#   agent can write the installation anyway;
# - the offices and the lobby (/agents-hq): the hub's user reads and writes them too (ACL plus default ACL, set once), to save a plan
#   edited on the Plans tab, the pictures sent from the AI Hub window and the Workspaces page's moves.
# Exits 1 on an error in Letta Code's data or the users (start.sh then stops); owners, modes and ACLs only, never contents.
set -eu
HERE=$(dirname "$0")
CONF="${AGENT_USERS_CONF:-$HERE/agent-users.conf}"
DATA="${LETTA_DATA:-/root/.letta}"
LB="$DATA/lc-local-backend"
HUB_UID="${HUB_UID:-1001}"
fail() { echo "agent-perms: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "must run as root"

own_tree() {  # <dir> <uid>: the agent's, 700, root's later files there stay the agent's
  [ -d "$1" ] || return 0
  [ "$(stat -c %u -- "$1")" = "$2" ] && return 0
  chown -R -h "$2:$2" "$1" && chmod 700 "$1" &&
    find "$1" -type d -exec setfacl -m "d:u::rwx,d:u:$2:rwx,d:g::---,d:o::---" {} + || fail "own $1"
  hub_access "$1"
}
hub_access() {  # <dir>...: the hub's user reads and writes it, and what is made there later (again after a chmod, which narrows the mask)
  for d in "$@"; do
    [ -d "$d" ] || continue
    setfacl -R -m "u:$HUB_UID:rwX" "$d" && find "$d" -type d -exec setfacl -m "d:u:$HUB_UID:rwX" {} + || fail "hub access $d"
  done
}
own_agent() {  # <agent id> <user> <uid>
  case "$1" in agent-local-*) ;; *) fail "bad agent id" ;; esac
  case "$1" in *[!A-Za-z0-9-]*) fail "bad agent id" ;; esac
  own_tree "$LB/memfs/$1" "$3"
  own_tree "$DATA/transcripts/$1" "$3"
  own_tree "$DATA/projects/agents-hq_office-$2" "$3"
}

if [ "${1:-}" = --agent ]; then
  [ "$#" -eq 4 ] || fail "usage: agent-perms.sh --agent <id> <user> <uid>"
  # Letta Code narrows its data folder to 700 again whenever it writes its cron store there (setSecureDirMode): the way to the
  # agent's own folders is opened again before each of its commands, as below at the start
  chmod 711 /root "$DATA" "$LB" "$LB/memfs" "$DATA/transcripts" "$DATA/projects" || fail "reopen the way to its folders"
  own_agent "$2" "$3" "$4"
  exit 0
fi

chmod 711 /root || fail "chmod /root"
for d in "$DATA" "$LB" "$LB/memfs" "$DATA/transcripts" "$DATA/projects"; do
  mkdir -p "$d" && chmod 711 "$d" && setfacl -d -m u::rwx,g::---,o::--- "$d" || fail "pass-through $d"
  find "$d" -mindepth 1 -maxdepth 1 ! -type l -exec chmod go-rwx {} + || fail "close $d"
done
# the folders Letta Code passes through to reach an agent's own ones stay open for passing
chmod 711 "$LB" "$LB/memfs" "$DATA/transcripts" "$DATA/projects" || fail "reopen"
# the hub (Agents Events & Debug): the conversations and the agent records; the memory and transcripts follow per agent (own_tree)
mkdir -p "$LB/conversations" "$LB/agents" || fail "hub folders"
hub_access "$LB/conversations" "$LB/agents"

mkdir -p /run/agent-git && chown root:root /run/agent-git && chmod 711 /run/agent-git || fail "/run/agent-git"
n=0
while read -r name uid rest; do
  case "$name" in ''|'#'*) continue ;; esac
  mkdir -p "/run/agent-git/$name" && chown "$uid:$uid" "/run/agent-git/$name" && chmod 700 "/run/agent-git/$name" ||
    fail "/run/agent-git/$name"
  n=$((n + 1))
done < "$CONF"
[ "$n" -gt 0 ] || fail "no users in $CONF"

# the agents already created: their own folders (agents created later get them at their first command, agent-run.sh)
for rec in "$LB"/agents/*.json; do
  [ -f "$rec" ] || continue
  # named after the id in base64url (Letta Code's encodePathSegment): the id is the record's own
  id=$(jq -r '.id // empty' "$rec" 2>/dev/null)
  case "$id" in agent-local-*[!A-Za-z0-9-]*) continue ;; agent-local-?*) ;; *) continue ;; esac
  name=$(jq -r '.name // empty' "$rec" 2>/dev/null | tr 'A-Z' 'a-z')
  [ -n "$name" ] && [ "$name" != agent-none ] || continue
  uid=$(awk -v n="$name" '$1 !~ /^#/ && $1 == n { print $2; exit }' "$CONF")
  if [ -n "$uid" ]; then
    own_agent "$id" "$name" "$uid"
    # the hub's access again: the closing above narrowed the mask of the folders it touched
    hub_access "$LB/memfs/$id" "$DATA/transcripts/$id" "$DATA/projects/agents-hq_office-$name"
  fi
done

for d in /datapallas /agents-hq; do
  [ -d "$d" ] || continue
  if getfacl -p "$d" 2>/dev/null | grep -qx 'default:group:agents:rwx'; then
    n=$(find "$d" -xdev ! -type l ! -perm -g+w -print -exec setfacl -m g:agents:rwX {} + 2>/dev/null | wc -l)
    [ "$n" = 0 ] || echo "agent-perms: group agents writes $n more in $d (they had come in read-only)"
    continue
  fi
  if setfacl -R -m g:agents:rwX,d:g:agents:rwX "$d" 2>/dev/null; then
    echo "agent-perms: group agents reads and writes $d"
  else
    echo "agent-perms: no ACLs on $d (a Windows bind mount?): left as it is"
  fi
done
# The hub's user (HUB_UID) reads and writes the offices and the shared lobby too: a plan edited on the AI Hub window's Plans tab, the
# pictures the user sends an agent from the window, a file moved on the Workspaces page. Set once, as above.
if [ -d /agents-hq ] && ! getfacl -p /agents-hq 2>/dev/null | grep -qx "default:user:$HUB_UID:rwx"; then
  if setfacl -R -m "u:$HUB_UID:rwX,d:u:$HUB_UID:rwX" /agents-hq 2>/dev/null; then
    echo "agent-perms: the hub's user reads and writes /agents-hq"
  else
    echo "agent-perms: no ACLs on /agents-hq (a Windows bind mount?): left as it is"
  fi
fi
echo "agent-perms: Letta Code's data private, $n users"
