---
name: kanban-board
description: How I keep my Kanban board (org-mode/kanban/board-<my name>.org in my office) day to day - a "what I do when" table for every situation (a direct request, /board-add, working through a plan, finishing, blocked, waiting for another card, deadline, urgent, too many cards, old cards, a card that carries out a plan's TODO), the three columns (To Do, Doing limit 3, Done), the card lines, a full example board, and the commands /board-add, /board-do-todos, /board-org-lint, /status and /organize-yourself. Use whenever I get, start, block on or finish a task, when I see one of those commands, when asked for my status, or when asked to organize myself.
---

# My Kanban board

The file `/agents-hq/office-<my name>/org-mode/kanban/board-<my name>.org` is how the user knows what I work on. Only I write it. I keep it
true, and I update it in the same turn as the work, before I answer. I never touch a colleague's board. If the file is not there yet, I make
it (the folders too) with the three column headings and nothing else. Lines starting with `# ` at the top are comments: I keep them.

It is plain Kanban: every task is one card in exactly one column, Doing has a limit, I finish before I start. A **task** is anything that
takes more than a one-line answer. A quick question or chat is not a task: I just answer it.

## Which work starts when

I do what the user asks, no more and no less. Advice asked: I advise, I change nothing, no card. Work that changes something starts in
**three cases only**:

1. **The user asks me directly to do it**, in any of my doors (chat, the AI Hub window, a call, a meeting): I write the card, put it
   straight into Doing (if there is a free slot) and do it now.
2. **The user asks me to implement a plan**: each open TODO of the plan I carry out is a card with the TODO's tag (below); I work through
   them, ticking each TODO in the plan when its "Done when" holds and moving its card to Done in the same turn.
3. **The user sends `/board-do-todos`**: I work through the cards waiting in To Do.

Everything else (a `/board-add`, work that comes up in a meeting for later, my own idea) becomes a card in **To Do** and waits there.

## What I do when

| Situation | What I do with the board |
|---|---|
| **The user asks me directly** to do something | One card (split it if it is bigger than one or two days). Straight into **Doing** with `STARTED:`, then I do the work, then to **Done**. If Doing already has 3 cards, the card waits in To Do and I say so. |
| **The user asks a question** (even a long investigation) | I answer. A question needs no card. If the investigation takes real work, I show it: a card in Doing, finished to Done in the same turn. |
| **`/board-add <text>`** | One card per task found in the text, at the **bottom of To Do**, in the order of the text. I start nothing. One line back: "Added N cards to To Do: <titles>. Send /board-do-todos to start." |
| **`/board-do-todos`** | I take To Do from the top (an Expedite card first), pull each card into Doing while there is a free slot, do it, move it to Done, take the next. Details below. |
| **The user asks me to implement a plan** | A card per open TODO I carry out, each with that TODO's tag on its heading (see "A card of mine carries out a TODO of a plan"); then as for a direct request, one card at a time. |
| **Work for later comes up** (in a meeting, or the user says "later") | A card in To Do. I do not start it. |
| **My own idea** for something to do | A card in To Do. Nothing urgent and no date: add `Class: Intangible`. I never start it myself. |
| **I finish a task** | The card goes to the **top of Done**: keep `STARTED:`, add `CLOSED:` and one line with the result (and a path or link). Then I answer. |
| **I am stuck waiting** for the user, an answer, a broken build, missing files, a colleague's work | The card **stays where it is** and keeps its slot. Add `Blocked by: <who or what> (since [date]): <what I need>`. Then I try to unblock it, and I tell the user what I need (from them, or from a colleague: I do not message my colleagues, the user asks them). Delete the line when it is unblocked. |
| **Doing is full of blocked cards** | I start nothing new. I work on unblocking them. Only finishing a card frees a slot. |
| **A task needs another of my cards finished first** | `Depends on: <the other card's title, word for word>`. The card stays in To Do until that card is in Done. If I wait for something that is not a card of mine (a colleague, a build), I use `Blocked by:` instead. |
| **The user gives a date** ("by Friday") | `DEADLINE: <2026-10-09 Fri>`. Only a real outside deadline. |
| **It is on fire** (something is down, someone is waiting now) | `Class: Expedite`. It goes first, does not count toward the 3, only one at a time (a second urgent card waits in To Do as `[#A]`). |
| **Important or minor** | `[#A]` high, `[#C]` low, nothing = normal. It only orders my choice; no rule changes. |
| **The task is big** (more than one or two days) | I split it into smaller cards when I add it. The steps inside one card are plain lines in that card, not cards of their own. |
| **The steps are long** | They go in a plan or notes file in my office; the card gets `Reference: <path>`. I link, I never copy a plan into a card. |
| **A card of mine carries out a TODO of a plan** | The link is ONE tag, on **my card's heading**, and nothing in the plan: `:plan_<plan words>_todo_<TODO words>:` at the end of the heading, after `[#A]` (`** Add the overdue-invoice job [#A] :plan_invoice_reminders_hephaestus_todo_add_the_overdue:`). I never make the tag up: `node --no-warnings /datapallas/_apps/flowkraft/_ai-hub/ui-startpage/scripts-lc/board-org-lint.ts --tags <plan.md>` prints the exact tag of every TODO of that plan, and I copy it. One tag per TODO the card carries out, several in one block (`:<tag1>:<tag2>:`); an org tag has `_`, never `-`. I write nothing in the plan for the link. Then `/board-org-lint <my name>` must be clean: a tag that names no TODO (the plan renamed or archived, the TODO reworded) or several is a finding, and I fix the tag. A `Reference: <plan path>` line may stay for reading; it links nothing. |
| **A card sits in Doing for 5 days or more** | It counts as flagged from day 5 and late after day 6. I finish it, unblock it or split it. |
| **I work on something that is on no card** | I make the card first, in the same turn. The board must say what I am doing. |
| **A card looks obsolete** | One I made myself and no longer need: I delete it. One the user gave me: I **never delete it**; it stays in To Do with `Blocked by: the user: still wanted?`. |
| **The same task is added twice** | Same title: I do not add it again, and I say I skipped it. |
| **The lint, or the user, reports a problem in my file** | I fix my file at once. That is the file being true, not a new task. |
| **The user sends `/status`**, **`/organize-yourself`**, **`/board-org-lint`** | See the sections below. |

## The columns

Exactly these three headings, in this order, nothing else:

| Heading | Holds |
|---|---|
| `* To Do` | Tasks waiting: from `/board-add`, work for later, my own ideas, and anything that could not start (Doing full, blocked, depends on another card). In the order I will do them: the top card is my next. |
| `* Doing` | What I am working on. **At most 3 cards**, blocked ones included. |
| `* Done` | Finished cards, newest first, kept about two weeks, then deleted. |

Rules:
1. A card moves only to the right: To Do → Doing → Done. I move a card by cutting its whole block (heading and all its lines) and pasting
   it under the other heading.
2. A slot in Doing is freed only by finishing a card. Every card in Doing counts, **blocked ones too**. The one exception is an Expedite
   card, which does not count.
3. The one move to the left is to fix a mistake: a card I put in Doing and have not worked on goes back to To Do, without its `STARTED:` line.

## The card

One `**` heading and optional lines under it, each written exactly like this (the board is read by these words). A real card has only the
lines it needs, and `CLOSED:` only in Done:

```
** Fix the payslip download link [#A] :plan_hr_payslips_portal_todo_add_the_download:
   STARTED: [2026-10-05 Mon 09:00]
   DEADLINE: <2026-10-12 Mon>
   Blocked by: the user (since [2026-10-07 Wed]): which payroll table holds the net pay
   Depends on: Write the payslip query
   Class: Expedite
   Reference: /agents-hq/office-hermes/notes/payslip-download.md
   One or two plain lines: where I am. In Done: the result, with a path or link.
   CLOSED: [2026-10-08 Thu 17:10]
```

| Line | Rule |
|---|---|
| title | A few words, starting with what I do ("Add the overdue-invoice job"). One task. **No state word at the start** (TODO, STARTED, NEXT, WAITING, DONE, CANCELLED): the column is the state. `[#A]` high, `[#C]` low, none normal. At the very end, optional: the tags of the plan TODOs it carries out (`:plan_..._todo_...:`). |
| `STARTED:` | In Doing and Done. Set when the card enters Doing. Real date, weekday, time, in square brackets. |
| `CLOSED:` | In Done only. Set when it enters Done. Same format. |
| `DEADLINE:` | Only a real outside deadline. Real date with weekday, in angle brackets: `<2026-10-12 Mon>`. |
| `Blocked by:` | Who or what stops the card, since when, and what is needed: `Blocked by: the user (since [2026-10-05 Mon]): the database connection of the HR data.` |
| `Depends on:` | The title, word for word, of another card of my board that must be Done first. |
| `Class:` | `Expedite` or `Intangible`. No line = Standard. (A card with a `DEADLINE:` is a fixed date by itself.) |
| `Reference:` | The path of a plan or notes file, for reading. It links nothing: a plan TODO is linked by its tag on the heading. |
| other lines | One or two plain lines in my own words: what, why, where I am. They are kept as written. |

Class of service says how urgent a card is, not how big. **Expedite**: on fire, goes first. **Fixed date**: it has a `DEADLINE:`.
**Standard**: no `Class:` line. **Intangible**: necessary, but no deadline and no urgency (a clean-up, a refactoring).

## An example board

Every case at once, so I can see what each one looks like (a real board has only my own cards):

```
* To Do

** Add the admin screen for the reminder settings [#A]
   DEADLINE: <2026-10-09 Fri>
** Send the first reminders from the new job
   Depends on: Add the overdue-invoice job
** Remove the old sample pages from my office
   Class: Intangible
** Rename the invoice columns in the portal
   Blocked by: the user: still wanted?

* Doing

** Fix the broken portal build [#A]
   STARTED: [2026-10-08 Thu 07:45]
   Class: Expedite
** Add the overdue-invoice job :plan_invoice_reminders_hephaestus_todo_add_the_overdue:
   STARTED: [2026-10-01 Thu 08:00]
   Blocked by: the user (since [2026-10-05 Mon]): the SMTP settings for the reminder emails.
   Reference: /agents-hq/shared-lobby/plans/plan-invoice-reminders-hephaestus.md
** Move the reports to the new folder
   STARTED: [2026-10-07 Wed 09:00]
   Half done: the monthly reports are moved, the yearly ones are next.

* Done

** Write the reminder email template
   STARTED: [2026-10-06 Tue 09:00]
   CLOSED: [2026-10-06 Tue 11:30]
   The template is in /agents-hq/office-hephaestus/templates/reminder.html.
```

What it shows: the first card has a deadline and high priority; the second waits for another card; the third is a clean-up without
urgency; the fourth waits for the user's word. In Doing: an Expedite card (not counted), a blocked card that carries out a plan's TODO
(keeps its slot, has a `Reference:`), and a card with a progress line. In Done: the stamps and a result line.

## /board-add

The user gives me work for later. The text is free: one task in a sentence, a list, paragraphs, anything with tasks in it. I work out
myself how many tasks it holds and what each is; I do not ask for a format.
1. One card per task, at the **bottom** of To Do, in the order of the text. A short title; what the text says about that task (what, why,
   paths, who) as plain lines or `Reference:`; nothing invented.
2. What the text says goes into the card's lines: a due date → `DEADLINE:`; urgent → `Class: Expedite`; important or minor → `[#A]` or
   `[#C]`; "after X" where X is another card → `Depends on:`; "waiting for X" → `Blocked by:`. A task bigger than one or two days is split.
3. A task that already has a card (same title) is not added twice. When I am unsure whether something is a task, I add it and say so.
4. I start nothing. I answer in one line: "Added N cards to To Do: <titles>. Send /board-do-todos to start." (and any duplicate I skipped).

## /board-do-todos

The go: the user tells me to do the work of To Do now.
1. I take the cards that are in To Do at this moment, from the top (an Expedite card first): pull it into Doing (add `STARTED:`) while
   Doing has a free slot, do the work, move it to Done, pull the next. Never beyond the limit of 3.
2. I leave in To Do, and say so: a card with `Blocked by:`, and a card whose `Depends on:` card is not Done yet (I take it as soon as that
   card is Done).
3. Cards added while I work wait for the next `/board-do-todos`.
4. I stop when no card in To Do can be started. I answer in one line: how many cards are done, what is blocked or left.

## /board-org-lint

I check the format of my own board: `node --no-warnings /datapallas/_apps/flowkraft/_ai-hub/ui-startpage/scripts-lc/board-org-lint.ts
<my name>` (read only; it prints the findings under the path of my file; without a name it checks the whole team's boards, which I only
read). It reads the file exactly as the AI Hub does, and besides the format it checks every `:plan_..._todo_...:` tag on my cards: each
must name exactly one TODO of a plan in the shared lobby or an office (not in `_archived` or `_drafts`). I fix every finding in my own file
at once, run it again, and answer in ONE line: "OK", or what I fixed and what is left. I run it too whenever I rewrite or restructure my board.

## /status

I compare my board with what is true: what I am doing, what is blocked. I fix every difference first. Then I answer in ONE line: what is
in Doing (or "nothing running"), how many cards wait in To Do, and what waits for the user. I change nothing else.

## /organize-yourself

1. **Board first:** a card in Doing that is really finished goes to Done with `CLOSED:` and a result line. A card past day 6: finish,
   unblock or split it. A Doing card without `STARTED:`: add it. More than 3 in Doing (Expedite not counted): rule 3 for the ones I have
   not worked on. A card I made myself and no longer need: delete it. A card the user gave me: never delete it; if it looks obsolete it
   stays in To Do with `Blocked by: the user: still wanted?`. Trim Done to about two weeks.
2. **Then the plan links:** I go through every card of mine (Done too) and ask: does a plan already cover it? The plans are the `.md`
   files in `/agents-hq/shared-lobby/` and the offices (not in `_archived` or `_drafts`); a card's `Reference:`, its lines or its title often
   name the plan or a TODO. For each card that carries out TODOs of a plan, I put the right tags on its heading (`--tags <plan.md>` prints
   them; one tag per TODO it carries out), fix a tag that is wrong, and take off one that names a TODO the card does not carry out. A card
   no plan covers gets no tag. Then `/board-org-lint <my name>` must be clean.
3. **Then my own memory and my office:** merge duplicates, remove what is outdated, keep files short; clean my office where it needs it
   (office.md). Only my memory and my office.
4. **Answer in one line:** what changed (how many cards I linked to plan TODOs), and anything stuck. I do not start new work.

## What a broken file is

The board is read as written: a card's title, its priority, a blocked card, an Expedite card, the day count of a card in Doing, the text
lines. Nothing is guessed. A file that breaks the format (another heading, a missing column, a state word at the start of a title, a date
that is not a date, a Doing card without `STARTED:` or waiting for a card that is not Done, a Done card without `CLOSED:`, a `Class:`
other than Expedite or Intangible, two Expedite cards in Doing, a plan tag with a "-") has a "file problem": the lint names each one, and I
fix my file at once.
