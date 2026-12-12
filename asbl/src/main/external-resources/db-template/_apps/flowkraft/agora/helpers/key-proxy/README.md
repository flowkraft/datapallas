# key-proxy

Keeps secrets away from the agents: a caller calls a service through the proxy, and the proxy adds the secret on the way. In the Agora
it holds the model accounts' keys (Letta Code's environment holds only a placeholder) and the keys of the services other
containers use (code-server, the voice worker, the hub); a service is any HTTP(S) API with a key, whoever calls it. No agent ever
holds a secret: every agent can read the whole installation (`HUB/.env` included), so a key there would be every agent's. One file,
`server.js`, Node's standard library only, and the `openssl` command for the installation's own CA (below). It speaks HTTP(S): a
secret of another kind of service (a database's or a mail server's login) needs that service's protocol here, which it does not have
yet; the rest (who may call, which uid, the key never shown) stays the same for it.

## Who may call

The container the agents work in runs in the proxy's network namespace (its compose: `network_mode: "service:datapallas-agora-kp"`; in the Agora,
`letta-code`; any other agent container can join the same way). The proxy listens there on `listen.hosts` from `config.json`,
else on `KEY_PROXY_LISTEN_HOSTS` (comma separated; the Agora's compose sets `0.0.0.0`, so the callers in other containers reach it
from its first start), else on `127.0.0.1`. For a connection from inside that namespace, the kernel says which uid opened it
(`/proc/net/tcp`, `/proc/net/tcp6`; a process cannot make a socket for another uid), and each agent's commands run as the agent's own
Linux user (`../letta-code/patches/README.md`). A service lists its callers:

- the namespace caller, named by `KEY_PROXY_NAMESPACE_CALLER` (not set: there is none): root in that namespace, the container's own
  process. In the Agora the compose names it `letta-code`: Letta Code's process, which makes the model calls. Every agent user,
  `agent-none` and any other uid there is refused, whatever it sends.
- any other name (`code-server`, `voice`, the hub, ...): a container outside the namespace, which cannot be told apart by uid. It shows
  its own per-install token from `keys.json` as its key (`Authorization: Bearer <token>`, or `x-api-key: <token>`). A connection from
  inside the namespace never counts as one of these, so an agent with a token is still refused. These callers reach the proxy only
  when it listens on an address of the container's network (above).

The namespace lives as long as the proxy's container, so that container never ends on its own: `node server.js` runs the proxy as a
child process and starts it again when it ends (a crash: after 1 s, then 2, 4 ... at most 30 s while it keeps ending within a minute).
A crash or restart of an agent container is nothing to the proxy: Docker starts that container again in the same namespace. When the
proxy's container itself is started again (stopped by hand, a Docker update), Docker gives it a new namespace and an agent container
would stay in the old one: the agent container watches for that and ends (in the Agora, `../letta-code/start.sh`: three checks 2 s
apart with only its loopback left), so its restart policy starts it again in the new namespace.

The services the hub writes:

- `llm`: the agents' main account (AI Providers), for `letta-code`: Letta Code's `openai-compatible` provider (Other, the own GPU).
- `llm-<account>`: every connected model account (`llm-openrouter`, `llm-anthropic`, ...), for `letta-code`. An account Letta Code
  has its own provider for is `"native": true`: Letta Code calls it at its own address (below). A model named `~<account>/<model>`
  of the `openai-compatible` provider goes to `llm-<account>` as `<model>` (below).
- `vast`: while the Vast.ai account is connected, its API (`https://console.vast.ai/api`, the key as a bearer token) for `agora`
  only: the hub rents, starts, stops and destroys the own GPUs through it with its own token, and never holds the key.
- `anthropic`: while the Anthropic account is connected, `https://api.anthropic.com` with the key as `x-api-key`, for `code-server`
  only: Claude Code there calls `http://datapallas-agora-lc:8080/anthropic` with code-server's token as its API key
  (`__devcontainer/code-server/claude-key-proxy.sh`). The hub writes that token, plain text, into the `datapallas-agora-cs-kp`
  volume, which code-server mounts read-only; it never holds the key. Removing the account removes the service, and the token
  too unless another service still names `code-server`.
- `stt` and `tts`: while the OpenRouter account is connected, its API (`https://openrouter.ai/api/v1`, the key as a bearer token)
  for `voice-worker` only: the voice worker of the calls sends speech to text to `http://datapallas-agora-lc:8080/stt`
  (`/audio/transcriptions`) and, with the cloud voices, text to speech to `.../tts` (`/audio/speech`), with its own token, which the
  hub writes into the `datapallas-agora-vw-kp` volume (read-only for the worker). Removing the account removes both, and the
  token too.

Per request it does five things and nothing more: who are you, may you, swap the key (whatever key came is dropped and the real one
set), forward the request and the answer unchanged and streamed, log one line: caller, service, method, path without the query,
status, time. It never logs a key, a token, a query or a body.

## Services at their own addresses (port 443): Letta Code's own providers

Letta Code calls each connected account with its own provider (`opencode-go`, `openrouter`, `openai`, `anthropic`, `gemini`, `zai`;
`../letta-code/start.sh` connects them with the placeholder key), at the provider's own address, exactly as it does without the Agora:
its catalog of models, thinking levels, context windows, pictures, caching and each model's own kind of API (chat completions,
OpenAI's Responses, Anthropic's messages, Gemini) stay Letta Code's. In the `datapallas-agora-lc` container those names lead to `127.0.0.1`
(the compose's `extra_hosts`), where the proxy also listens on 443 (the image lets its node take that port; it still runs as 1001).
For each connection it reads the name the client asks for (TLS SNI) and the uid that opened it:

- a caller of the name's `"native": true` service (inside the namespace, so root: Letta Code): answered with a certificate for that
  name from the installation's own CA. The CA is made at the first start in `KEY_PROXY_TLS_DIR` (`/var/lib/key-proxy`, the
  `datapallas-agora-kp-tls` volume): EC P-256, 20 years, its key mode 600, never out of this container. Its certificate is public at `GET
  /-/ca.pem`; `start.sh` waits for it and puts it in `NODE_EXTRA_CA_CERTS`, so Letta Code alone trusts it (Letta Code never starts
  without it). Each request goes on to the provider's real address unchanged, path, query, headers and body, streamed both ways,
  except for the key: the placeholder, wherever it is (`Authorization`, `x-api-key`, `x-goog-api-key`, `?key=`), becomes the
  service's key. A `Host` other than the connection's name is refused (421), a service without a key answers 503. The usage log
  notes the model calls; a chat completion to the main account's host goes to the agents' GPU while the route says so (below).
- anyone else (an agent's user, a name without a native service): passed through to the real address, bytes untouched, encrypted
  end to end. An agent reaches a provider as it would without the proxy, never with the account's key.

The real address: the namespace's `/etc/hosts` (the proxy's container's, which the agent container shares) sends those names to the
proxy itself, so the proxy asks DNS when the hosts file gives a loopback address (every upstream, the HTTP services' too).

## The llm service

A few things only the model services do on 8080 (`llm`, `llm-<account>`); on 443 Letta Code's own provider does them itself:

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
account. Letta Code's own call of the main account at its address (443) is treated the same: its chat completions go to the GPU.

The answer of `PUT /_route`, and `GET /_route?after=<boot>:<seq>`, says what really happened: where the next request goes, where the
last one went, since when and why the requests go to the account although the GPU is wanted (the hub's GPU bar), and the timing of
each chat request (time to the first token, generation time, tokens; no text) for the GPU's speed statistics. In memory only. Open
to the callers of `usage.callers` only, like the usage log. A `PUT` is logged only when where the requests go changes.

## The usage log

For the hub's Agents Events & Debug page, the proxy notes every model call (a `POST` to a service's `.../chat/completions` or
`.../messages`; on 443 also `.../responses` and Gemini's `...:generateContent` and `...:streamGenerateContent`) in memory: when, the
service, the model, the agent (the Letta Code agent id its system prompt names, or for a memfs-v2 agent Letta Code's own "Agent
ID" reminder in the user's turn; never an id a user writes), the answer's
status and its own usage (prompt tokens with the cache, answer tokens, cache reads and writes; OpenAI-style, Responses, Anthropic-style
or Gemini,
streamed or not; a compressed answer is passed on and left uncounted), and the request's shape: how many characters the system
prompt, each role's messages and the tool definitions take, the tools' names and descriptions, the skills it lists, the thinking
level. Never the text of a message, a key or a token. The last 5,000 calls and the last 20 shapes; a restart starts it again.

- `GET /_usage?after=<seq>`: `{ seq, lastCall, entries }`, the calls after `seq`.
- `GET /_debug/requests`: the last shapes.

Both are open only to the container callers `config.json` lists in `usage.callers` (the hub writes `["agora"]` and its own token
in `keys.json`), never to a caller inside the namespace (Letta Code or an agent).

## The private query: `/_private-query`

The sensitive-data pad of calls and meetings (`AGENTS_SENSITIVE_PAD=on`; the hub's `src/services/sensitive/pad.ts`). The db-query
skill's `--private "<title>"` sends `POST /_private-query` with `{ title, connectionId, sql, keep? }`; the proxy runs the query on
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

On the `datapallas-agora-kp-files` volume, mounted read-only at `/etc/key-proxy`. No agent container mounts it. The hub writes both from
AI Providers: its own user (1001), mode 600; the proxy runs as that user. The `*.example.json` files show their shape.

- `config.json` holds no secrets: `listen` (`hosts`, `port`; a change needs a restart), `usage.callers` (who may read the usage log),
  and per service `upstream` (the provider's
  OpenAI-compatible base URL as AI Providers lists it, e.g. `https://openrouter.ai/api/v1`: `/llm/chat/completions` goes to
  `<upstream>/chat/completions`), `auth` (`bearer`, `header` with its
  `name`, or `none`), `callers` and `native` (true: the namespace caller also calls the upstream's host on 443, in the Agora Letta
  Code; `https://` at a name, the usual port, the namespace caller among the callers, one service per host).
- `keys.json`: `services.<name>.key`, and `callers.<name>`: each container caller's token.

The proxy reads them again when either changes, before the next request (and on `SIGHUP`). Missing files mean nothing is set up yet:
every service answers 503 "not set up yet". A bad file is logged (`reload=failed`, naming the file, service or caller, never a value)
and the files read before are kept. `node server.js check` prints each service, its upstream and its callers.

Letta Code connects its own providers with the placeholder key, and the `openai-compatible` one through the `llm` service:
`letta connect openai-compatible --base-url http://127.0.0.1:8080/llm` (`../letta-code/start.sh`; the hub connects it again the same
way when the main model changes).

## Tests

`node --test test/*.test.js` (in the image: it has `openssl`); no packages, a fake provider on localhost, dummy keys, about a second.
`key-proxy-tls.test.js` covers the 443 side: the CA (made once, key 600, the same after a restart, `/-/ca.pem`); Letta Code's call
at a provider's address with the placeholder swapped (header, `x-goog-api-key`, `?key=`) and everything else unchanged; an agent's
user and a name without a native service passed through untouched; 421 for another `Host`; the GPU route and its fallback; 503
without a key and nothing secret in the log; the name of a real ClientHello, whole or in pieces; DNS for a name the hosts file sends
to the proxy; the `native` checks of `config.json`; the usage of Responses and Gemini calls. `key-proxy.test.js` covers: the files missing
then written by the hub; Letta Code's call with its placeholder swapped for the key; every agent uid, `agent-none` and other uids
refused, also with a token, and nothing reaching the provider; container callers by token, only on their services; streaming; 404,
502 and health; a service without a key; a bad file keeping the old ones; nothing secret in the log; the uid of a real kernel
connection and the `/proc/net/tcp` lines; file errors that never show a value; the listen addresses from `KEY_PROXY_LISTEN_HOSTS`
when `config.json` names none; the usage log (tokens, model and agent of OpenAI-style and Anthropic-style calls, streamed or not,
for the hub's token only, never a message's text).
