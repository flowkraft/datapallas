# letta-code patches: each agent runs as its own Linux user (and the model list stays whole, and memory files go in one commit)

The `datapallas-agora-lc` service (`../Dockerfile`) is the official Letta Code image at the pinned version. One Letta Code process, as root,
serves all six agents. These files give each agent its own Linux user, so an agent's commands and file tools stay out of Letta Code's
data (its settings, the provider settings, every agent's conversations and memory) and the system's files: a mistake stays in the
agent's own things. They are not a wall against an agent that attacks on purpose. The agents are matched by name, not by a fixed id
(the hub creates them at run time), and the offices are not locked from each other (every agent works on the whole installation).

The folder is copied into the image as `/patches` (root's, read-only for everyone else).

- `agent-users.conf`: the list, `<user> <uid>`: athena 2001, hephaestus 2002, hermes 2003, apollo 2004, pythia 2005, mnemosyne 2006,
  all in group `agents` (2000); `agent-none` (2099, no team group) takes a command whose agent is not listed. An agent's user is the
  line named like the agent's Letta Code name (any case), read from the agent's record in Letta Code's data.
- `agent-users.sh` (image build): creates the group, the users and their homes (`/home/<user>`, 700), gives each user git settings
  that trust every repository while `/etc/gitconfig` trusts none, and installs `agent-git.sh` as `/usr/local/bin/git`.
- `agent-git.sh` (as `/usr/local/bin/git`): Letta Code's own memory git runs as root in the agents' memory folders; in a repository
  that belongs to an agent's user, root's git runs as that user, so a hook or git setting an agent put there never runs as root.
- `agent-perms.sh` (every start, `../start.sh`): Letta Code's data private (711 pass-through folders, everything else root-only); each
  agent's memory, transcripts and truncated tool output its own; the hub's user (1001, which mounts the data volume for Agents Events
  & Debug) reads and writes the conversations, the agent records and each agent's memory, transcripts and tool output, nothing else; `/run/agent-git`; group `agents` reads and writes the installation
  (`/datapallas`, `/agents-hq`; ACLs, once); the hub's user reads and writes `/agents-hq` too (a plan saved on the Agora window's
  Plans tab, the pictures sent from the window, the Workspaces page's moves; ACLs, once). On a Windows bind mount there are no ACLs:
  it says so and goes on, and every agent can write the installation anyway. `--agent <id> <user> <uid>` (from `agent-run.sh`) gives a newly created agent its own folders.
- `agent-run.sh <agent id> <command...>`: runs the command as the agent's user (`setpriv`: no capabilities, no new privileges) with a
  clean environment (an allow-list plus `HOME`, `USER`, `LOGNAME`, `SHELL`). On any error it exits 126 without running the command;
  it never runs it as root.
- `agent-run.mjs` (image build): patches `letta.js` so that every shell command and hook starts through `agent-run.sh` with the agent
  of the turn (from Letta Code's runtime, never from the command's environment), and the file tools refuse, with "Permission denied.",
  Letta Code's data (except the agent's own memory and outputs), `/run/letta` (the App Server token), `/proc` and `/home`; the write
  tools write only in the installation, `/tmp` and the agent's own memory. Three places of `letta.js` change (`startShellProcess`, the
  guard in `evaluateCrossAgentGuard`, `trySpawnWithLauncher`).
- `catalog-ids.mjs` (image build, not about the agents' users): patches `letta.js` so the model list stays whole whatever providers
  are connected. Letta Code drops its whole local model catalog (every thinking level and context window) when two entries share an
  id, and its ids can meet across providers: with OpenAI, OpenCode Go and OpenRouter connected, OpenAI's `gpt-6-luna` is named by its
  handle `openai/gpt-6-luna` and OpenRouter's `openrouter/openai/gpt-6-luna` keeps its own id, the same `openai/gpt-6-luna`. The patch
  names a shared id's entries by their handle (plus the level), so every entry is kept; ids that were unique stay as they are. One
  place of `letta.js` changes (the `applyCatalogModels` call in `refreshRuntimeModelCatalog`). Drop it once Letta Code fixes this.

- `memory-files.mjs` (image build, not about the agents' users): patches `letta.js` so the App Server takes `write_memory_files`,
  several memory files written and committed together, in one commit. Letta Code's own `write_memory_file` writes one file per
  commit, and the hub seeds a new agent with some thirty files (`ui-startpage/src/services/letta-code/agentSync.ts`). Each path is
  checked as `write_memory_file` checks it; the commit is the same `commitMemoryWrite`, so the memory folder's hooks check it; when
  the commit fails, the files are put back as they were. Two places of `letta.js` change (the inbound command check, and
  `handleMemoryProtocolCommand`, before `write_memory_file`'s branch), plus the new `isWriteMemoryFilesCommand`. Drop it once Letta
  Code offers the same.

**Update Letta Code:** change the version in `../Dockerfile` and in `ui-startpage/package.json` together. The image build stops with
`agent-run: expected 1 x, found 0 x: ...` (or `catalog-ids: ...`, `memory-files: ...`) when a patched place moved: find the same code in
the new `letta.js` and adjust that anchor in `agent-run.mjs` (or `catalog-ids.mjs`, `memory-files.mjs`).

**Add an agent:** a line in `agent-users.conf` (the next free uid), named like the agent; rebuild the image. Until then its commands run
as `agent-none`, which can open nothing of the agents'.

`--disable-memory-guard` on `letta server` would also switch off the file-tool check, which sits in the same guard: never pass it.
