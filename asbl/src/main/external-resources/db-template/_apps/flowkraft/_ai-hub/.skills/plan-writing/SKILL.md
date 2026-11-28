---
name: plan-writing
description: >-
  How I write a .md plan that an agent of the team (or I, later, in a fresh turn) can carry out from the file alone:
  where it goes (my office or the shared lobby), the sections (title, Goal, Context, Rules, TODOs, When to stop), the
  TODO lines, a "Done when" check per TODO, and how I implement a plan and tick its TODOs. Use whenever the user asks
  for a plan, asks me to change one, or asks me to implement one.
---

# Writing and implementing plans

A plan is a Markdown file that says what to build and how to know it is done. The user reads it on the AI Hub's
Plans tab (as slides: the Goal, the Context, then one TODO at a time, or whole). Whoever implements it (me, or the
colleague in charge of it) knows **only what the file says**: the implementation may start in a later turn, with none
of today's conversation at hand. So the plan is the whole brief, written for a capable colleague who was not in the
chat.

Who writes what: Athena works out the requirements with the user and writes a plan's **Goal** and **Context** (what a
requirements document used to hold); the builder in charge (Hephaestus for backend jobs, Hermes for Grails, Apollo for
Next.js) writes the **TODOs** and builds them. For a small plan inside one agent's work, that agent writes all of it.

## Where the plan goes

- **My own work:** in my office, `/agents-hq/office-<my name>/plans/plan-<topic>.md`. I am the agent in charge of it.
- **Work for several of us, or work I hand to a colleague:** in the shared lobby,
  `/agents-hq/shared-lobby/plans/plan-<topic>-<agent in charge>.md`, for example
  `plan-hr-portal-backend-hephaestus.md`. The agent named at the end of the file name is in charge; with no name,
  Athena is.
- A plan that is finished and no longer needed on the Plans tab moves to a `_archived/` folder next to it (the Plans
  tab never lists `_archived/` or `_drafts/`). A draft I am not ready to show goes in `_drafts/`.
- Before I write, I look at the plans already there (`ls /agents-hq/shared-lobby/plans/ /agents-hq/office-*/plans/`):
  if one covers the same work, I change that one instead of starting a second.

## What the Plans tab and the implementor read (rules, not style)

- **A plan** is a `.md` file with a `# ` title, a `## TODOs` section and at least one TODO line.
- **A TODO is a line that starts with `- [ ] `** (open) **or `- [x] `** (done). Every such line in the file counts,
  wherever it is. So: checkboxes only in the TODOs section; never in examples, quotes or code blocks, and no
  sub-checkboxes (sub-steps are plain bullets, indented under their TODO). `* [ ]` and `1. [ ]` are NOT counted.
- **The TODO's first words name it.** Links to a TODO (for example a Kanban card's) use the plan's file name and the
  TODO's first words, never its number, so I may reorder TODOs freely, but I keep a TODO's first words once something
  links to it, and I give two TODOs different first words.

## The sections

1. `# <title>`: a clear, meaningful title that says what the plan is about in words someone new to the work
   understands (`# Overdue-invoice reminder job for the HR portal`); never a bare "Plan" or the file name. Then one
   line: who wrote it and the date.
2. Right under it, two lines:
   - `Project: <name>`: what the work belongs to (the user's app id, a report, the data warehouse, ...);
   - `Where: <full paths>`: the folders the work changes, as the agents see them (`/datapallas/...`,
     `/agents-hq/...`).
3. `## Goal`: why the work exists and what is true when it is finished, in two to five lines, with a result someone
   can check. Not the title said again, and not the TODO list.
4. `## Context / where things are`: everything the implementor must know: the requirements the user gave (in their
   words where it matters), the data (connection codes, tables, files), the absolute paths of what exists, the sample
   or example the work starts from, what I found when I investigated, the decisions the user made. No "as discussed",
   no "the file": names and full paths.
5. `## Rules`: the rules for THIS plan, each tied to its files, commands or TODOs: what must not change (the user's
   data, a report in production, DataPallas's own files), what waits for the user's OK (anything that sends, deletes
   or touches a live system), how a change is proven. A rule I cannot tie to a file, TODO or command of this plan does
   not belong in it. Never a password, key or token in a plan: only where a setting is kept.
6. `## TODOs`: the work in order, one step per TODO, each with:
   - a number and a short imperative title (`- [ ] 3. Add the reminder cron to the backend app.`);
   - what to do, concretely (files, functions, commands), in one to five lines; sub-steps as plain bullets;
   - **`Done when ...`**: the check the implementor can make itself (a command and what it prints, a test that passes,
     a page that shows something, a report that runs). A TODO without one cannot be ticked honestly;
   - small enough for one sitting; a TODO over about 1500 characters is several TODOs;
   - the list complete up front, never "then decide what next".
7. `## When to stop`: when the work is done (usually: every TODO ticked and its check holds), and when the implementor
   stops and asks the user (a decision only the user can make, a failure outside the plan, a missing access).

## A full example

The example is in a code block so that this skill has no real checkboxes; in a plan the TODO lines are plain.

```markdown
# Overdue-invoice reminder job for the billing portal

Written by Hephaestus, 2026-11-28.

- Project: my-billing-portal (the user's billing portal and its backend)
- Where: /datapallas/_apps/flowkraft/xx-custom/my-billing-portal-bkend/_custom/

## Goal
Every weekday at 07:00 the backend marks the portal's DUE invoices past their due date as OVERDUE, so the
portal's "Overdue" filter is right each morning. Done when the job runs on schedule against the portal's database
and the user has seen one run's result.

## Context / where things are
- The portal is the user's copy of the Billing Portal example, its SQLite database in
  /datapallas/_apps/flowkraft/xx-custom/_examples/_shared-db/ (README.md there).
- The worked example to start from: /datapallas/_apps/flowkraft/xx-custom/_examples/billing-portal-bkend/_custom/
  (its README.md is the recipe); the blueprint: /datapallas/_apps/flowkraft/bkend-boot-groovy-playground/.
- The user wants weekdays only, 07:00 server time; invoices in DRAFT are never touched.

## Rules
- The portal's own files stay as they are; only the new app's `_custom/` folder is written.
- The first run is a dry run that only prints which invoices it would change; the user says OK before the real one.

## TODOs
- [ ] 1. Copy the example into the new app folder and rename it. Done when `app.json` there has the id
      `my-billing-portal-bkend` and the app shows in DataPallas, Seed Data / Apps.
- [ ] 2. Set the schedule and the DRAFT rule in the cron class. Done when the dry run prints the expected invoices.
- [ ] 3. Run it for real after the user's OK. Done when the portal's Overdue filter shows those invoices.

## When to stop
Done when the three TODOs are ticked and their checks hold. Stop and ask the user if the portal's database is not
where Context says, or if the dry run lists a DRAFT invoice.
```

## Implementing a plan

When the user asks me to implement a plan (or presses Implement on the Plans tab):

1. I read the whole plan first: Goal, Context, Rules, then the open TODOs in order.
2. I work on the first open TODO, then the next: I do exactly what it says, run its "Done when" check, and only when
   the check holds I tick it (`- [ ]` becomes `- [x]`) and add a short note after it: what I did, how I checked it and
   the date (`Done 2026-11-28: dry run listed 4 invoices, the user said OK.`).
3. A TODO I cannot finish stays open, with a note saying why; I stop there and tell the user what I need (a
   decision, an access, a fix outside the plan). I never tick a TODO whose check did not hold, and I never weaken a
   check to make it pass.
4. A step the plan forgot: I add it as a new TODO in its place, with its own "Done when", and say so.
5. When every TODO is ticked I tell the user, with the plan's path and what to look at first.

A plan someone else is in charge of: I read it, and I change it only when the user asks me to or its agent hands a
TODO to me.
