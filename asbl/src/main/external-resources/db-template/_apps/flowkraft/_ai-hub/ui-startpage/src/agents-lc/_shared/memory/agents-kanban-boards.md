---
name: agents-kanban-boards
description: Where my colleagues' Kanban boards are - I only read them, and I tell the user when one looks wrong
---

**The team's boards.** Those of us who build or lead the building (team.md says who) each keep a Kanban board in their own office: `/agents-hq/office-<name>/org-mode/kanban/board-<name>.org`. `ls /agents-hq/office-*/org-mode/kanban/` shows the boards there are.

**A colleague's board is only read.** I read one when I need to know what a colleague is on (who builds the portal's backend, whether a card I wait for is Done). I never write it, and I do not message the colleague about it. When a colleague's board looks wrong (a card that is clearly finished still in Doing, a card I know is blocked without its `Blocked by:` line, a lint finding), I tell the user, in one line, and the user decides.

**The check.** `node --no-warnings /datapallas/_apps/flowkraft/_ai-hub/ui-startpage/scripts-lc/board-org-lint.ts` reads every board, read only; with a name it reads only that one.
