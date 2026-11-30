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
- `llm-<account>`: every other connected model account (`llm-openrouter`, `llm-anthropic`, ...), for `letta-code`. Letta Code has
  one provider, `llm`; a model named `~<account>/<model>` (an agent given a model of another account, in Debug) goes to
  `llm-<account>` as `<model>` (below).
- `vast`: while the Vast.ai account is connected, its API (`https://console.vast.ai/api`, the key as a bearer token) for `ai-hub`
  only: the hub rents, starts, stops and destroys the own GPUs through it with its own token, and never holds the key.
- `anthropic`: while the Anthropic account is connected, `https://api.anthropic.com` with the key as `x-api-key`, for `code-server`
  only: Claude Code there calls `http://flowkraft-ai-hub-letta-code:8080/anthropic` with code-server's token as its API key
  (`__devcontainer/code-server/claude-key-proxy.sh`). The hub writes that token, plain text, into the `code-server-key-proxy`
  volume, which code-server mounts read-only; it never holds the key. Forgetting the account removes the service, and the token
  too unless another service still names `code-server`.
- `stt` and `tts`: while the OpenRouter account is connected, its API (`https://openrouter.ai/api/v1`, the key as a bearer token)
  for `voice-worker` only: the voice worker of the calls sends speech to text to `http://flowkraft-ai-hub-letta-code:8080/stt`
  (`/audio/transcriptions`) and, with the cloud voices, text to speech to `.../tts` (`/audio/speech`), with its own token, which the
  hub writes into the `voice-worker-key-proxy` volume (read-only for the worker). Forgetting the account removes both, and the
  token too.

Per request it does five things and nothing more: who are you, may you, swap the key (whatever key came is dropped and the real one
set), forward the request and the answer unchanged and streamed, log one line: caller, service, method, path without the query,
status, time. It never logs a key, a token, a query or a body.

## The llm service

A few things only the model services do (`llm`, `llm-<account>`):

- the account mark: `"model": "~openrouter/some/model"` is sent to the `llm-openrouter` service with `"model": "some/model"`. A
  mark that names no connected account is refused (404).
- OpenCode Go: an upstream on `opencode.ai` gets the `x-opencode-session` header it asks for, a new one per request.
- one `/v1` too many: a path that starts with `/v1` while the upstream already ends in `/v1` (Letta Code's Anthropic-style client
  adds `/v1/messages`) loses one.
- a Claude call that thinks (`.../messages`, `claude-*`) gets Anthropic's beta that drops a stale thinking block instead of refusing
  the whole turn (the agent's memory is part of the prompt a thinking block is signed with).

## The agents' own GPU: `/_route`

The hub can rent a GPU machine on Vast.ai that serves an open model with vLLM (AI Providers, Own GPUs). Every few seconds it says
where that machine is: `PUT /_route` with `{ want, gpu: { baseUrl, apiKey, ca, model }, why, label, from }` (the HTTPS address, the
key vLLM asks for, the certificate the hub made for that machine, the model name it serves). While that route is fresh (20 s), every
chat completion of the `llm` service without an account mark goes to the GPU with the model name swapped, over HTTPS that trusts
that one certificate only (pinned, no name check). When the GPU refuses (status 400 or more) or cannot be reached before it
answers, the same request goes to the main account instead, and an unreachable GPU rests 30 s. A route the hub stopped repeating
is forgotten: everything goes to the account, as without a GPU. An Anthropic-style call and every other path always go to the
account.

The answer of `PUT /_route`, and `GET /_route?after=<boot>:<seq>`, says what really happened: where the next request goes, where the
last one went, since when and why the requests go to the account although the GPU is wanted (the hub's GPU bar), and the timing of
each chat request (time to the first token, generation time, tokens; no text) for the GPU's speed statistics. In memory only. Open
to the callers of `usage.callers` only, like the usage log. A `PUT` is logged only when where the requests go changes.

## The usage log

For the hub's Agents Events & Debug page, the proxy notes every model call (a `POST` to a service's `.../chat/completions` or
`.../messages`) in memory: when, the service, the model, the agent (the Letta Code agent id its system prompt names), the answer's
status and its own usage (prompt tokens with the cache, answer tokens, cache reads and writes; OpenAI-style or Anthropic-style,
streamed or not; a compressed answer is passed on and left uncounted), and the request's shape: how many characters the system
prompt, each role's messages and the tool definitions take, the tools' names and descriptions, the skills it lists, the thinking
level. Never the text of a message, a key or a token. The last 5,000 calls and the last 20 shapes; a restart starts it again.

- `GET /_usage?after=<seq>`: `{ seq, lastCall, entries }`, the calls after `seq`.
- `GET /_debug/requests`: the last shapes.

Both are open only to the container callers `config.json` lists in `usage.callers` (the hub writes `["ai-hub"]` and its own token
in `keys.json`), never to a caller inside the namespace (Letta Code or an agent).

## The private query: `/_private-query`

The sensitive-data pad of calls and meetings (`AGENTS_SENSITIVE_PAD=on`; the hub's `src/services/sensitive/pad.ts`). The db-query
skill's `--private "<title>"` sends `POST /_private-query` with `{ title, connection_code, query, keep? }`; the proxy runs the query on
Chat2DB and hands the rows to the hub, for the pad of the call or meeting that agent is in, and answers the agent only
`{ ok, rows, columns }`: the row count and the column names, never a value.

- Only an agent's own Linux user may ask: the kernel names the uid, `/etc/agent-users.conf` (the compose mounts
  `helpers/letta-code/patches/agent-users.conf`) says which agent it is. Letta Code itself, `agent-none` and the containers are refused.
- Read-only: the db-query skill's own list of words is refused (`DELETE`, `UPDATE`, `DROP`, ...).
- `$NAME` in the query is a private value the user picked earlier in the same call or meeting; the proxy fills it in as quoted text.
  `keep: { NAME: "column" }` makes the answer a choice: the user picks a row on the pad and its columns become those values.
- Refused: the pad off (404: `privateQuery` missing from the two files, or the hub answers 404); the agent in no call or meeting (409
  "no call", nothing is run). A failed query's error goes to the pad (it may quote data); the agent is told only that it failed.

The hub writes `privateQuery { hub, chat2db }` into `config.json` and `privateQuery { key }` (the tools key the hub checks) into
`keys.json` while the pad is on, and takes them out when it is off.

## Messages between agents: `/_a2a/<op>`

The agent2agent-communication skill (an agent asks a colleague something; the hub's `src/services/a2a/a2a.ts`) sends
`POST /_a2a/send` with `{ to, text }`, or `POST /_a2a/status` with `{ id }`. The proxy passes the body to the hub with `agent` and
`op` set by itself, and answers with the hub's own status and JSON.

- Only an agent's own Linux user may ask, as for the private query (the kernel names the uid, `/etc/agent-users.conf` says which
  agent). Letta Code itself, `agent-none` and the containers are refused (403); whatever `agent` the body names is replaced.
- Off (404) until the hub has written `a2a { hub }` into `config.json` and `a2a { key }` (the key the hub checks, made once) into
  `keys.json`; the hub writes both at every start.

## The two files

On the `key-proxy-files` volume, mounted read-only at `/etc/key-proxy`. No agent container mounts it. The hub writes both from
AI Providers: its own user (1001), mode 600; the proxy runs as that user. The `*.example.json` files show their shape.

- `config.json` holds no secrets: `listen` (`hosts`, `port`; a change needs a restart), `usage.callers` (who may read the usage log),
  and per service `upstream` (the provider's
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
when `config.json` names none; the usage log (tokens, model and agent of OpenAI-style and Anthropic-style calls, streamed or not,
for the hub's token only, never a message's text).
