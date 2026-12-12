#!/bin/bash
# Claude Code in code-server, only on request: with CODE_SERVER_INSTALL_CLAUDE_CODE=yes (a line the Agora's compose file
# carries commented out) the container's start runs this in the background, so code-server does not wait for it. It
# installs the latest Claude Code CLI (npm, into the global folder NPM_CONFIG_PREFIX, the datapallas-agora-cs-npm volume)
# and the latest Claude Code extension (Open VSX, into code-server's extensions folder, the datapallas-agora-cs-extensions
# volume). Both stay across restarts and update themselves, so once both are there this does nothing. One that cannot
# be installed (offline) is said in the container's log, code-server runs anyway, and the next start tries again.
# Exit: 0 when off or when both are there, 1 when one could not be installed.
[ "${CODE_SERVER_INSTALL_CLAUDE_CODE:-}" = yes ] || exit 0
log() { echo "install-claude-code: $*"; }
last_lines() { printf '%s\n' "$1" | tail -n 3 | tr '\n' ' '; }
has_extension() { code-server --list-extensions 2>/dev/null | grep -qix 'anthropic\.claude-code'; }
rc=0
if ! command -v claude >/dev/null 2>&1; then
  out=$(npm install -g @anthropic-ai/claude-code 2>&1)
  if command -v claude >/dev/null 2>&1; then
    log "the Claude Code CLI is installed ($(claude --version 2>/dev/null))"
  else
    log "could not install the Claude Code CLI (npm install -g @anthropic-ai/claude-code): $(last_lines "$out")"
    rc=1
  fi
fi
if ! has_extension; then
  out=$(code-server --install-extension anthropic.claude-code 2>&1)
  if has_extension; then
    log "the Claude Code extension is installed"
  else
    log "could not install the Claude Code extension (code-server --install-extension anthropic.claude-code): $(last_lines "$out")"
    rc=1
  fi
fi
exit $rc
