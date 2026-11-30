#!/bin/sh
# agent-run.sh <Letta agent id> <command...>: runs one shell command of an agent as the agent's own Linux user (see README.md,
# "agent users"). The patched letta.js (agent-run.mjs) puts it in front of every shell launcher and hook command; the id comes from
# Letta Code's runtime, never from the command's environment.
# - the user is the line of agent-users.conf named like the agent (its Letta Code name, any case, read from its record in Letta Code's
#   data); an unknown, empty or unnamed id means agent-none;
# - the agent's own folders in Letta Code's data become its own first (agent-perms.sh --agent; a no-op once done);
# - the environment is rebuilt from nothing: the names in ALLOW (when set), plus HOME, USER, LOGNAME and SHELL. Everything else is
#   dropped;
# - setpriv switches to the user's uid/gid and groups with no capabilities; --no-new-privs makes setuid programs (su, mount) unable
#   to give any of it back;
# - exec, no subshell: stdin, stdout, stderr and the terminal stay the command's.
# On any error it exits 126 and the command does not run; it never runs the command as root.
HERE=$(dirname "$0")
CONF="$HERE/agent-users.conf"
LB="${LETTA_DATA:-/root/.letta}/lc-local-backend"
# TRANSCRIPT_PATH (reflection helpers), PAGER/GIT_PAGER/MANPAGER (no pager hangs) and NODE_PATH: Letta Code sets them for every command;
# LETTA_HOOK_EVENT for a hook (agent-run.mjs part 3); AGENT_BROWSER_EXECUTABLE_PATH: the browser of the image; DP_API_URL: the
# DataPallas backend the skills' scripts call (docker-compose.yml).
ALLOW="PATH LANG LC_ALL TERM TZ COLUMNS LINES AGENT_ID LETTA_AGENT_ID AGENT_NAME MEMORY_DIR LETTA_MEMORY_DIR CONVERSATION_ID
LETTA_CONVERSATION_ID LETTA_PARENT_AGENT_ID USER_CWD LETTA_WORKING_DIR TRANSCRIPT_PATH PAGER GIT_PAGER MANPAGER NODE_PATH LETTA_HOOK_EVENT
AGENT_BROWSER_EXECUTABLE_PATH DP_API_URL"
fail() { echo "agent-run: $*" >&2; exit 126; }
[ "$#" -ge 2 ] || fail "usage: agent-run.sh <agent id> <command...>"
aid="$1"; shift
[ -r "$CONF" ] || fail "cannot read the user list"
name=
case "$aid" in
  agent-local-*[!A-Za-z0-9-]*) ;;
  agent-local-?*)
    # Letta Code names the record after the id in base64url (encodePathSegment in its bundle); the record must be that id's
    rec="$LB/agents/$(printf %s "$aid" | base64 -w0 | tr '+/' '-_' | tr -d '=').json"
    [ -f "$rec" ] && name=$(jq -r --arg id "$aid" 'select(.id == $id) | .name // empty' "$rec" 2>/dev/null | tr 'A-Z' 'a-z') ;;
esac
user=
[ -n "$name" ] && [ "$name" != agent-none ] && user=$(awk -v n="$name" '$1 !~ /^#/ && NF == 2 && $1 == n { print $1; exit }' "$CONF")
[ -n "$user" ] || user=agent-none
uid=$(id -u "$user" 2>/dev/null) && gid=$(id -g "$user" 2>/dev/null) || fail "no such user"
[ "$uid" -ge 2001 ] && [ "$gid" -ge 2001 ] || fail "refusing uid $uid"
if [ "$user" != agent-none ]; then
  sh "$HERE/agent-perms.sh" --agent "$aid" "$user" "$uid" >&2 || fail "cannot give $user its own folders"
fi

set -- /usr/bin/setpriv --reuid="$uid" --regid="$gid" --init-groups --inh-caps=-all --bounding-set=-all --no-new-privs -- "$@"
set -- "HOME=/home/$user" "USER=$user" "LOGNAME=$user" "SHELL=/bin/bash" "$@"
for v in $ALLOW; do
  eval "[ -n \"\${$v+x}\" ]" && eval "set -- \"$v=\${$v}\" \"\$@\""
done
exec /usr/bin/env -i "$@"
