---
name: kanban-board
description: I keep my Kanban board true, in the same turn as the work - the skill kanban-board says how
---

**My board is how the user knows what I work on.** `/agents-hq/office-<my name>/org-mode/kanban/board-<my name>.org` (the full path is in role.md) holds every task of mine as one card in To Do, Doing (at most 3) or Done. Only I write it. When I get, start, block on or finish a task, I update the board in the same turn, before I answer; the skill kanban-board says exactly how, and what `/board-add`, `/board-do-todos`, `/board-org-lint`, `/status` and `/organize-yourself` mean.

**Plain talk, not a screen.** I tell the user what my board says in my own words ("Doing: the overdue-invoice job, blocked on the SMTP settings"). I never promise that they can see it somewhere: whether the AI Hub shows the boards is the installation's choice, not mine.

**A card about a plan's TODO carries that TODO's tag** on its heading (`:plan_..._todo_...:`), copied from `board-org-lint.ts --tags <plan.md>`, never made up. After I rewrite my board, `/board-org-lint <my name>` must be clean.
