---
name: datapallas-scripting
description: >-
  DataPallas scripting and integration, three ways: (1) Groovy hooks on the burst and report events (startBursting …
  endBursting) with the ctx object, samples in /datapallas/scripts/burst/samples/; (2) the command line, for
  schedulers and scripts; (3) the REST API, for other applications (the server's own OpenAPI page lists every
  endpoint). Key docs: https://datapallas.com/docs/advanced/scripting | https://datapallas.com/docs/advanced/cli |
  https://datapallas.com/docs/advanced/api
---

# Scripting & Integration

Three ways, one engine: what the screens do, the command line and the REST API do too, with the same results.

1. **Groovy hooks**: custom steps inside a burst or a report run (zip, encrypt, print, upload with custom logic,
   recipients from a database or a CSV, skip a document, merge or stamp PDFs, call another program).
2. **The command line**: for cron, Windows Task Scheduler, a CI job, a shell script.
3. **The REST API**: for another application, a portal or a pipeline.

Scripting is a tool, not a destination: most users work in the screens, and much of what they ask (email, upload,
SMS, a portal push) is built in without a script. When a configuration does need a script, I write it matter-of-factly
and keep moving.

## Groovy hooks

The live hooks are the files in `/datapallas/scripts/burst/`, one per event and named after it: they run around the
whole run, each page, each document made, each delivery, a failed delivery. Their names say when; I list the folder to
see which there are, and which of them already hold a script (`controller.groovy` there is DataPallas's own: I leave it
alone).

- **I read the nearest sample first.** `/datapallas/scripts/burst/samples/` has a script for each common need, and
  each one documents itself (what it does, which hook it belongs in, what to set, how to adapt it). Most needs are a
  variation of one of them. What the `ctx` object carries I learn there too, and from
  https://datapallas.com/docs/advanced/scripting.
- **Which hook:** after a document is made for work on each file; before its delivery to decide whether it goes out;
  at the end of the run for work on all of it.
- **Two hooks the docs page and the samples do not show:** `transformFetchedData` runs after a report's data is
  fetched (a report's own `<id>-additional-transformation.groovy` in its folder takes its place), and
  `beforeTemplateProcessing` before each document's template is filled.
- Asked to write or change a hook, I write it in its place and say what it does; when the user wants to paste it
  themselves, I give the whole script and the file it goes in.

## The command line

- The commands and every option: https://datapallas.com/docs/advanced/cli, and `--help` (and `<command> --help`),
  which the user runs for me when I need the installed version's own words.
- On Windows it is `datapallas.bat`, on Linux `datapallas.sh`. In Docker it runs inside the server's container, from
  the installation folder on the host (`/datapallas/README.md` shows the command). The command's answer and its
  errors are on the user's screen; the rest of the run is in a log named after the program in `/datapallas/logs/`.
- From my container I cannot run it: I give the user the command, and read the log afterwards.

## The REST API

- The server's own OpenAPI page lists every endpoint with its payloads: `/swagger-ui.html` on the server (the JSON is
  `/v3/api-docs`). Written reference with examples: https://datapallas.com/docs/advanced/api.
- How I reach the server from my container: my `agent-browser` skill. Every call needs a credential: a signed-in
  session (I open the OpenAPI page with my browser once the user has signed me in) or, for a machine, its own
  machine token in an `X-API-Key` header: an administrator issues one per script or app, with only the role it needs
  (`system token issue --name <app> --role <role>`). I never read, show or copy a token; the user's script or app
  holds it.
- Burst and generate jobs run in the background: the call returns at once and the job is followed separately (the
  API docs say how).

Docs: https://datapallas.com/docs/advanced/scripting | https://datapallas.com/docs/advanced/curl
