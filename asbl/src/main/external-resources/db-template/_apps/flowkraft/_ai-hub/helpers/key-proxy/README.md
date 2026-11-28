# key-proxy

Holds the AI Hub's provider keys. Letta Code's environment holds only a placeholder, and no agent ever holds a key: every agent can
read the whole installation (`HUB/.env` included), so a key there would be every agent's. One file, `server.js`, Node's standard
library only.

## Who may call

The proxy shares the `letta-code` container's network namespace (`network_mode: "service:letta-code"`) and listens there on
`listen.hosts` from `config.json`, else on `KEY_PROXY_LISTEN_HOSTS` (comma separated; the compose sets `0.0.0.0`, so the callers in
other containers reach it from its first start), else on `127.0.0.1`. For a connection from inside that namespace, the kernel says which uid opened it (`/proc/net/tcp`, `/proc/net/tcp6`; a
process cannot make a socket for another uid), and each agent's commands run as the agent's own Linux user
(`../letta-code/patches/README.md`). A service lists its callers:

- `letta-code`: root in that namespace, i.e. Letta Code's own process, which makes the model calls. Every agent user, `agent-none` and
  any other uid there is refused, whatever it sends.
- any other name (`code-server`, `voice`, the hub, ...): a container outside the namespace, which cannot be told apart by uid. It shows
  its own per-install token from `keys.json` as its key (`Authorization: Bearer <token>`, or `x-api-key: <token>`). A connection from
  inside the namespace never counts as one of these, so an agent with a token is still refused. These callers reach the proxy only
  when it listens on an address of the container's network (above).

The services the hub writes:

- `llm`: the agents' main model (AI Providers), for `letta-code`.
- `anthropic`: while the Anthropic account is connected, `https://api.anthropic.com` with the key as `x-api-key`, for `code-server`
  only: Claude Code there calls `http://flowkraft-ai-hub-letta-code:8080/anthropic` with code-server's token as its API key
  (`__devcontainer/code-server/claude-key-proxy.sh`). The hub writes that token, plain text, into the `code-server-key-proxy`
  volume, which code-server mounts read-only; it never holds the key. Forgetting the account removes the service, and the token
  too unless another service still names `code-server`.

Per request it does five things and nothing more: who are you, may you, swap the key (whatever key came is dropped and the real one
set), forward the request and the answer unchanged and streamed, log one line: caller, service, method, path without the query,
status, time. It never logs a key, a token, a query or a body.

## The two files

On the `key-proxy-files` volume, mounted read-only at `/etc/key-proxy`. No agent container mounts it. The hub writes both from
AI Providers: its own user (1001), mode 600; the proxy runs as that user. The `*.example.json` files show their shape.

- `config.json` holds no secrets: `listen` (`hosts`, `port`; a change needs a restart), and per service `upstream` (the provider's
  OpenAI-compatible base URL as AI Providers lists it, e.g. `https://openrouter.ai/api/v1`: `/llm/chat/completions` goes to
  `<upstream>/chat/completions`), `auth` (`bearer`, `header` with its
  `name`, or `none`) and `callers`.
- `keys.json`: `services.<name>.key`, and `callers.<name>`: each container caller's token.

The proxy reads them again when either changes, before the next request (and on `SIGHUP`). Missing files mean nothing is set up yet:
every service answers 503 "not set up yet". A bad file is logged (`reload=failed`, naming the file, service or caller, never a value)
and the files read before are kept. `node server.js check` prints each service, its upstream and its callers.

Letta Code connects to the provider through it: `letta connect openai-compatible --base-url http://127.0.0.1:8080/llm` with a
placeholder key (`../letta-code/start.sh`; the hub connects it again the same way when the main model changes).

## Tests

`node --test 'test/*.test.js'`; no packages, a fake provider on localhost, dummy keys, under a second. They cover: the files missing
then written by the hub; Letta Code's call with its placeholder swapped for the key; every agent uid, `agent-none` and other uids
refused, also with a token, and nothing reaching the provider; container callers by token, only on their services; streaming; 404,
502 and health; a service without a key; a bad file keeping the old ones; nothing secret in the log; the uid of a real kernel
connection and the `/proc/net/tcp` lines; file errors that never show a value; the listen addresses from `KEY_PROXY_LISTEN_HOSTS`
when `config.json` names none.
