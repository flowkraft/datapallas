# agents-headquarter

One folder per agent (`office-<name>`), mounted in the `datapallas-agora-lc` container as `/agents-hq`: the working folder of each agent
is `/agents-hq/office-<name>`, and `shared-lobby/` holds the documents for all of them.

- An office is its agent's home: the agent keeps it organized and clean (its `office.md` memory says how). A few places are fixed
  by the skills: the Kanban board `org-mode/kanban/board-<name>.org`, the prompts `prompts/prompts-<name>.json`, the pictures the
  user sends `from-user/`, the plans (`.md` files) in `plans/`.
- Every agent can write the whole installation, these offices included; by rule an agent reads in a colleague's office only what a
  skill names (a plan, a board) and never writes there.
- Nothing here is versioned: what an agent deletes is gone (it moves to `_archived/` in its office what the user might want back).
- An installation updated from a version before the offices: at its first start the `datapallas-agora-lc` container moves each
  `agents-output-artifacts/<agent>/` into `office-<agent>/` (nothing overwritten; what cannot move is named in its log).
