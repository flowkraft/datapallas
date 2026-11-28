---
name: agents-kanban-boards
description: Where my colleagues' Kanban boards are - I only read them, and I tell the user when one looks wrong
---

**The team's boards.** Four of us keep a Kanban board, each in their own office:
- Athena: `/agents-hq/office-athena/org-mode/kanban/board-athena.org`
- Hephaestus: `/agents-hq/office-hephaestus/org-mode/kanban/board-hephaestus.org`
- Hermes: `/agents-hq/office-hermes/org-mode/kanban/board-hermes.org`
- Apollo: `/agents-hq/office-apollo/org-mode/kanban/board-apollo.org`

Mnemosyne keeps none: she teaches, she does not build.

**A colleague's board is only read.** I read one when I need to know what a colleague is on (who builds the portal's backend, whether a card I wait for is Done). I never write it, and I do not message the colleague about it. When a colleague's board looks wrong (a card that is clearly finished still in Doing, a card I know is blocked without its `Blocked by:` line, a lint finding), I tell the user, in one line, and the user decides.

**The check.** `node --no-warnings /datapallas/_apps/flowkraft/_ai-hub/ui-startpage/scripts-lc/board-org-lint.ts` reads every board, read only; with a name it reads only that one.
