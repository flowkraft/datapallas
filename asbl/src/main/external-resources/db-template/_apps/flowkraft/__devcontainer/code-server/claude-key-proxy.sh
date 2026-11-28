# Claude Code through the AI Hub's key-proxy while the Anthropic account is connected in AI Providers: the hub then writes this
# install's code-server token here, and the proxy swaps it for the account's key (the key itself never comes into this container).
# Without the token Claude Code uses a Claude login (`claude`, then /login). Sourced by code-server's start (the Claude Code
# extension) and by every terminal (/etc/bash.bashrc), so a terminal opened after the account changed follows it.
KEY_PROXY_TOKEN_FILE=/run/key-proxy/code-server.token
KEY_PROXY_ANTHROPIC_URL=http://flowkraft-ai-hub-letta-code:8080/anthropic
if [ -s "$KEY_PROXY_TOKEN_FILE" ]; then
  ANTHROPIC_API_KEY=$(cat "$KEY_PROXY_TOKEN_FILE") && export ANTHROPIC_API_KEY
  export ANTHROPIC_BASE_URL="$KEY_PROXY_ANTHROPIC_URL"
elif [ "${ANTHROPIC_BASE_URL:-}" = "$KEY_PROXY_ANTHROPIC_URL" ]; then
  unset ANTHROPIC_API_KEY ANTHROPIC_BASE_URL
fi
unset KEY_PROXY_TOKEN_FILE KEY_PROXY_ANTHROPIC_URL
