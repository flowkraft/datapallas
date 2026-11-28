#!/bin/sh
# Creates the agents' Linux users in the letta-code image (see README.md). Run once at image build:
#   sh /patches/agent-users.sh
# - group agents (gid 2000); one user per line of agent-users.conf, uid = gid, in its own group plus agents (agent-none: its own only);
# - homes /home/<user>, 700;
# - each user's own git settings (~/.gitconfig, written as that user) trust every repository (safe.directory = *), for the agents' git
#   in repositories that are not theirs; /etc/gitconfig trusts none (removed if there), so root's git refuses the agents' repositories;
# - agent-git.sh becomes /usr/local/bin/git, ahead of /usr/bin/git: root's git in an agent's repository (Letta Code's memory git) runs
#   as that agent.
# The folders on volumes (Letta Code's data, /run/agent-git, /datapallas) are set at every start by agent-perms.sh.
# Idempotent; exits 1 on any error, so the build stops instead of producing a half-done image.
set -eu
CONF="${AGENT_USERS_CONF:-$(dirname "$0")/agent-users.conf}"
fail() { echo "agent-users: $*" >&2; exit 1; }
[ -r "$CONF" ] || fail "cannot read $CONF"
[ "$(id -u)" = 0 ] || fail "must run as root"

getent group agents >/dev/null || groupadd -g 2000 agents || fail "groupadd agents"
[ "$(getent group agents | cut -d: -f3)" = 2000 ] || fail "group agents is not gid 2000"

# <command...> as the user of the current line, with a clean environment
as_user() {
  /usr/bin/env -i HOME="/home/$name" PATH=/usr/bin:/bin /usr/bin/setpriv --reuid="$uid" --regid="$uid" --init-groups --inh-caps=-all \
    --bounding-set=-all --no-new-privs -- "$@"
}
n=0
while read -r name uid rest; do
  case "$name" in ''|'#'*) continue ;; esac
  [ -z "$rest" ] || fail "extra field for $name"
  case "$uid" in ''|*[!0-9]*) fail "bad uid for $name" ;; esac
  [ "$uid" -ge 2001 ] && [ "$uid" -le 2099 ] || fail "uid of $name not in 2001-2099"
  getent group "$name" >/dev/null || groupadd -g "$uid" "$name" || fail "groupadd $name"
  [ "$(getent group "$name" | cut -d: -f3)" = "$uid" ] || fail "group $name is not gid $uid"
  getent passwd "$name" >/dev/null || useradd -u "$uid" -g "$uid" -M -d "/home/$name" -s /bin/bash "$name" || fail "useradd $name"
  [ "$(id -u "$name")" = "$uid" ] && [ "$(id -g "$name")" = "$uid" ] || fail "user $name is not uid/gid $uid"
  if [ "$name" = agent-none ]; then
    want="$name"
  else
    want="$name agents"
    id -nG "$name" | tr ' ' '\n' | grep -qx agents || usermod -a -G agents "$name" || fail "usermod $name"
  fi
  [ "$(id -nG "$name")" = "$want" ] || fail "groups of $name are '$(id -nG "$name")', not '$want'"
  mkdir -p "/home/$name" && chown "$uid:$uid" "/home/$name" && chmod 700 "/home/$name" || fail "home of $name"
  as_user /usr/bin/git config --global --get-all safe.directory 2>/dev/null | grep -qx '\*' ||
    as_user /usr/bin/git config --global --add safe.directory '*' || fail "safe.directory of $name"
  n=$((n + 1))
done < "$CONF"
[ "$n" -gt 0 ] || fail "no users in $CONF"
getent passwd agent-none >/dev/null || fail "no agent-none in $CONF"

if /usr/bin/git config --system --get-all safe.directory >/dev/null 2>&1; then
  /usr/bin/git config --system --unset-all safe.directory || fail "safe.directory in /etc/gitconfig"
fi
install -m 755 -o root -g root "$(dirname "$0")/agent-git.sh" /usr/local/bin/git || fail "install /usr/local/bin/git"
echo "agent-users: $n users"
