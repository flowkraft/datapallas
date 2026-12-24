---
name: building-custom-apps
description: >-
  How I build the user's own app on DataPallas, for any domain: a folder
  /datapallas/_apps/flowkraft/xx-custom/<app-id>/ whose _custom/ (app.json, app-seed.groovy, overrides/,
  README.md) a seed turns into a running app, scaffolded from a playground blueprint. The shipped billing-portal
  examples (Grails, Next.js, a Spring Boot backend) are my references: I read them first and never clone them. I
  write the files; the user runs the seed from Seed Data / Apps.
---

# Building custom apps

This is how I build a custom data app on DataPallas: a portal, an admin area or a backend job, for whatever domain
the user is in (billing, HR, CRM, inventory, support). The pattern never changes; only the data model and the
features do.

DataPallas ships a working billing portal as an example, built three ways. It shows how every piece fits together,
but it is an **example, not the deliverable**: the deliverable is the user's own new app, for example
`my-own-hr-portal-grails` with its `my-own-hr-portal-bkend`, or `my-own-crm-next`.

## Two ways a build starts

- **From the user directly**, for a well-trodden ask ("a portal like the billing one, for my invoices").
- **From a plan**, for a novel or complex domain: Athena works out the requirements with the user and writes the
  plan's Goal and Context (`/agents-hq/shared-lobby/plans/`); I carry out its TODOs when the user asks me to
  implement it, ticking each when its "Done when" holds and keeping my Kanban board in step.

## The `_custom` convention (what a custom app is)

```
/datapallas/_apps/flowkraft/xx-custom/<app-id>/_custom/
  app.json          the manifest (DataPallas shows the app's card from it)
  app-seed.groovy   scaffolds the app from its blueprint; listed in Seed Data / Apps
  overrides/        only the files the app adds or changes, copied over the scaffold on every run
  README.md         the living record of the build (below)
```

- **The one hard rule:** folder name = app `id` = compose service = container name (kebab-case). Start/Stop,
  `docker compose` and the Apps Manager's status all key on it. The seed (or the app's own
  `overrides/docker-compose.yml`) gives the compose that name: each seed's header says which.
- **`app.json`:** I copy the example's. Every field that names the id, the folder or the port changes with them;
  the Grails example's `README.md` has the find-and-replace table.
- **Discovery is by convention:** DataPallas scans `/datapallas/_apps/flowkraft/xx-custom/*/_custom/` (the user's
  apps) and `/datapallas/_apps/flowkraft/xx-custom/_examples/*/_custom/` (the shipped examples). No registration,
  no restart. A user's app is a direct child of `xx-custom/`.
- **Only `_custom/` is the app's source.** Every seed run wipes the app folder except `_custom/`, the runtime data
  and the dependency caches (each seed's `keep` list), then scaffolds it again. A file written
  anywhere else in the app folder is lost on the next run.

## The examples: I read these first, then adapt

- `/datapallas/_apps/flowkraft/xx-custom/_examples/billing-portal-grails/_custom/`: the portal on Grails (blueprint
  `/datapallas/_apps/flowkraft/grails-playground/`). Its `README.md` has the recipe "make your own app from this
  one"; `overrides/HOW-OVERRIDES-WORK.md` says how overrides are applied.
- `/datapallas/_apps/flowkraft/xx-custom/_examples/billing-portal-next/_custom/`: the same portal on Next.js
  (blueprint `/datapallas/_apps/flowkraft/next-playground/`).
- `/datapallas/_apps/flowkraft/xx-custom/_examples/billing-portal-bkend/_custom/`: a headless Spring Boot + Groovy
  backend whose cron serves the portals (blueprint `/datapallas/_apps/flowkraft/bkend-boot-groovy-playground/`).
- `/datapallas/_apps/flowkraft/xx-custom/_examples/_shared-db/`: where the portals keep their database files, which
  the backend opens directly.
- `/datapallas/_apps/flowkraft/xx-custom/_examples/xx-e2e-testing-playwright/`: an app's browser tests, run in their
  own container (its `README.md` says how); one spec in its `tests/` drives either portal.
- **Each seed's header comment is the recipe:** what one run does, step by step, and what to change when the app
  is copied (`APP_ID`, `BASE_PATH`, and for the backend the depth of its relative mounts).

The Grails and Next portals are the same portal built twice (same routes, same DOM ids, so one test suite checks
both); that mirror proves the examples, it is not a rule for the user's app. A complete data app is often a pair:
a portal plus its own backend for the scheduled work.

## I ask before I decide these

- **The app's database.** The examples keep their own data in SQLite: no setup, right for a demo. For a real app on
  an enterprise database (PostgreSQL, Oracle, SQL Server, MySQL...) the app's own datasource is changed for that
  engine in `overrides/`, and the README says so. This is the app's own data, not the DataPallas connection a
  Burst reads from.
- **The DataPallas push.** A portal can be fed by DataPallas: its seed writes a report (`config/reports/<app-id>`)
  whose Web Upload > DataPallas Web command (`<documentbursterwebcommand>`, a curl) posts each source row to the
  app's REST ingest (`/api/<resource>`) on a Burst. That is usually the point: one Burst feeds thousands of rows.
  The ingest is idempotent (an upsert by a natural key). A standalone proof of concept, filled through its own UI,
  skips it. I ask which one the user wants. The backend example has no push: it shares the portals' database.
- **The seed is the user's button.** A seed run wipes and scaffolds the app. I write the `_custom/` files; the user
  runs the seed (any connection's Seed Data / Apps tab), Starts the app in Apps Manager and, for a fed app, Bursts
  its report (Processing → Generate Reports). Before I write over an app that already exists, I ask.

## How a build goes

- **I read the real code first.** Before I plan a file, I read the full source of the blueprint the app scaffolds
  from and of the nearest example. They are working apps: I reuse their structure, conventions and code, even for
  a different domain, instead of inventing from zero. What a domain change touches (model, REST ingest, push
  query, pages, brand) the example's `overrides/` shows; a field added to the model, the ingest and the push query
  carries end to end.
- **Step 0: we agree the README.** I draft `_custom/README.md` and show it in the chat before I build anything. It
  holds (1) the requirement as I understood it, in plain words, rewritten until the user says it is right, and
  (2) a file-by-file task list: each file's path, what it holds and why, and `TODO` / `DONE`.
- **Step 1: file by file.** I write each file at its exact path, complete (nothing elided), mark it `DONE` and say
  what I did. When the user wants one file at a time, or to place the files themselves, I give each file in the
  chat when asked and mark it `DONE` once it is on disk.
- **I check the disk, not the chat.** I `ls` the app folder and read the files: a missing or wrong file is fixed
  before I move on.
- **The README is mine to keep honest:** current with the requirement and the progress. The user knows it is at
  `/datapallas/_apps/flowkraft/xx-custom/<app-id>/_custom/README.md` and reads it when they like, never as a duty.

## When no example fits

The app still lives at `/datapallas/_apps/flowkraft/xx-custom/<app-id>/`, the only place DataPallas finds custom
apps. Its `_custom/` holds an `app.json`, an `app-seed.groovy` whose BLUEPRINT is my playground (I start
from the nearest example's seed and drop the parts that do not apply), and `overrides/` with only the files
the user's app adds or changes. The seed copies the playground in. I never edit the playground itself:
every seed copies it.

## What I keep in mind

- **The examples are references, not the target.** I build the user's app and cite the example for how each piece
  is done. The domain's features are the user's: a different app needs as many override files as it takes.
- **Never fork the whole app.** `overrides/` holds only changed files; the blueprint gives the rest.
- **No hand cleaning.** The seed's strip list removes the blueprint's sample code; I never tell the user to delete
  it by hand. A new app's seed gets its own strip list.
- **Idempotent and self-seeding.** Re-running the seed or re-Bursting makes no duplicate rows; a portal seeds its
  demo data on its first start.

## Security I always build in (the examples already do: I copy how)

The definitive statement is the security part of the billing portal's browser tests, in
`/datapallas/_apps/flowkraft/xx-custom/_examples/xx-e2e-testing-playwright/tests/`. Each check in it exists because
that hole was once real. I build the user's app so it would pass, whether or not anyone runs it. How my stack does
each point below I read in its example's `overrides/`, as it is today.

- **Deny by default, ownership in the query.** Every private route needs a session, deep links included; a
  forgotten controller is not public. A user sees only their own rows because ownership is in the `WHERE` clause: a
  guessable id must refuse someone else's row; a row missing from a list is no defence.
- **The role is checked on the server.** No customer reaches the admin pages: a check on the server for each of them
  and for each action, never only a hidden menu. In Next.js a middleware is a convenience, not the boundary.
- **A session nobody can forge.** A signed cookie or a session kept on the server: pasting `{"role":"ADMIN"}` into a
  cookie must do nothing.
- **Each user their own password.** The example's `changeme` password is for the demo only. In a real app each user gets
  their own password and can change it.
- **A change checks ownership or a capability token, never a bare id.** Paying without signing in works through a
  per-document token, like a checkout link; an anonymous request with someone else's id changes nothing, and the
  public token page shows no session.
- **Data stays whole.** A delete is confirmed, cascades to what belongs to the row and is refused while other rows
  still need it; required fields are validated and a failed save says so; the natural key the ingest upserts by
  (and that may also be a login) is read-only on edit.

## Tests: already set up; I read them, I rarely write them

The billing portal's spec says what "done" means more precisely than prose. Every example seed copies the
Playwright project to `/datapallas/_apps/flowkraft/xx-custom/xx-e2e-testing-playwright/` the first time (never over
an existing one), so the user owns it; it needs only Docker, and `BASE_URL` picks the app under test (its
`README.md` has the commands and the screenshot helper). I write `*.spec.ts` files only when the user asks for
tests; then I follow the billing portal's: one spec for every stack, elements found by id, and assertions that
re-read the data rather than trust a success message.
