#!/bin/sh
# git in the AI Hub's letta-code container (see README.md): agent-users.sh installs it as /usr/local/bin/git,
# ahead of /usr/bin/git in PATH. Letta Code's own memory git (its commits, the reflection worktrees and merges, the memory audit) runs as root inside the agents'
# memory folders, which belong to the agents: as root, a hook or a git setting (core.fsmonitor, a filter, ...) that an agent put into its
# .git would run as root. So:
# - not root (an agent's own commands, the hooks git runs): /usr/bin/git, nothing else;
# - root, in a repository whose .git or top folder belongs to an agent's user (uid 2001-2099): /usr/bin/git runs as that user (setpriv,
#   no capabilities, no new privileges), with the same arguments and folder. The environment keeps the GIT_* names and a short allow-list,
#   with the agent's HOME, USER and LOGNAME; everything else (LETTA_LLM_API_KEY, ...) is dropped. A GIT_INDEX_FILE in a folder the agent
#   cannot write (the memory audit puts its index in a root-only temp folder) becomes /run/agent-git/<user>/<sha256 of its path>, the
#   same file for every call that names it; files there older than an hour are removed;
# - root anywhere else: /usr/bin/git.
# The repository is found as git finds it: the working folder, each -C, --git-dir or GIT_DIR, then up to the first .git. /etc/gitconfig
# has no safe.directory (agent-users.sh), so a root git that does not come through here, or a repository this misses, refuses an agent's
# repository ("dubious ownership") instead of obeying it. On any error it exits 126; it never runs git as root in an agent's repository.
REAL=/usr/bin/git
[ "$(id -u)" = 0 ] || exec "$REAL" "$@"
unset SUDO_UID # as root, git also trusts the repositories of SUDO_UID's user
fail() { echo "git (agent-git.sh): $*" >&2; exit 126; }
ALLOW="PATH LANG LC_ALL LC_CTYPE TZ TERM PAGER GIT_PAGER LETTA_MEMORY_CONSTRAINTS_UPDATE"

dir=. gitdir=${GIT_DIR:-} next=
for a in "$@"; do
  case "$next" in
    C) case "$a" in '') ;; /*) dir=$a ;; *) dir=$dir/$a ;; esac; next=; continue ;;
    G) gitdir=$a; next=; continue ;;
    skip) next=; continue ;;
  esac
  case "$a" in
    -C) next=C ;;
    --git-dir) next=G ;;
    --git-dir=*) gitdir=${a#--git-dir=} ;;
    -c|--work-tree|--namespace|--super-prefix|--config-env) next=skip ;;
    -*) ;;
    *) break ;;
  esac
done
# a folder that cannot be entered: git fails there by itself, and it is in no repository
dir=$(cd -P -- "$dir" 2>/dev/null && pwd -P) || exec "$REAL" "$@"

is_agent() { case "$1" in ''|*[!0-9]*) return 1 ;; esac; [ "$1" -ge 2001 ] && [ "$1" -le 2099 ]; }
owner=
if [ -n "$gitdir" ]; then
  case "$gitdir" in /*) ;; *) gitdir=$dir/$gitdir ;; esac
  owner=$(stat -L -c %u -- "$gitdir" 2>/dev/null)
else
  d=$dir
  while :; do
    if [ -e "$d/.git" ]; then
      owner=$(stat -L -c %u -- "$d/.git" 2>/dev/null)
      is_agent "$owner" || owner=$(stat -L -c %u -- "${d:-/}" 2>/dev/null)
      break
    fi
    if [ -f "$d/HEAD" ] && [ -d "$d/objects" ] && [ -d "$d/refs" ]; then owner=$(stat -L -c %u -- "${d:-/}" 2>/dev/null); break; fi
    [ -n "$d" ] || break
    d=${d%/*}
  done
fi
is_agent "$owner" || exec "$REAL" "$@"

user=$(id -nu "$owner" 2>/dev/null) && gid=$(id -g "$owner" 2>/dev/null) || fail "uid $owner has no user"
# Letta Code narrows its data folder to 700 again whenever it writes its cron store there: the way to the agents' memory folders is
# opened again before git runs as the agent, as agent-perms.sh does at the start and before each command of an agent
DATA="${LETTA_DATA:-/root/.letta}"
chmod 711 /root "$DATA" "$DATA/lc-local-backend" "$DATA/lc-local-backend/memfs" || fail "cannot open the way to the agents' folders"
as_agent() {
  /usr/bin/env -i PATH=/usr/bin:/bin /usr/bin/setpriv --reuid="$owner" --regid="$gid" --init-groups --inh-caps=-all --bounding-set=-all \
    --no-new-privs -- "$@"
}
case "${GIT_INDEX_FILE:-}" in
  /*)
    shadow=/run/agent-git/$user
    [ -d "$shadow" ] || fail "no $shadow"
    if ! as_agent /bin/sh -c 'find "$1" -mindepth 1 -maxdepth 1 -type f -mmin +60 -delete 2>/dev/null; test -w "$2"' sh "$shadow" \
      "${GIT_INDEX_FILE%/*}/"; then
      sum=$(printf '%s' "$GIT_INDEX_FILE" | sha256sum) || fail "sha256sum"
      GIT_INDEX_FILE=$shadow/${sum%% *}
    fi
    ;;
esac

set -- /usr/bin/setpriv --reuid="$owner" --regid="$gid" --init-groups --inh-caps=-all --bounding-set=-all --no-new-privs -- "$REAL" "$@"
set -- "HOME=/home/$user" "USER=$user" "LOGNAME=$user" "$@"
for name in $ALLOW $(env | sed -n 's/^\(GIT_[A-Za-z0-9_]*\)=.*/\1/p'); do
  eval "[ -n \"\${$name+x}\" ]" && eval "set -- \"$name=\${$name}\" \"\$@\""
done
exec /usr/bin/env -i "$@"
