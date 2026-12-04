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

The live hooks are the files in `/datapallas/scripts/burst/`, one per event, empty until someone fills one
(`controller.groovy` there is DataPallas's own: I leave it alone):

| Event | When it runs |
|-------|--------------|
| `startBursting` / `endBursting` | at the start and the end of the run |
| `startParsePage` / `endParsePage` | before and after each page is parsed |
| `startExtractDocument` / `endExtractDocument` | before and after each document is made |
| `startDistributeDocument` / `endDistributeDocument` | before and after each document is delivered |
| `quarantineDocument` | when a delivery fails |
| `transformFetchedData` | after a report's data is fetched (a report's own `<id>-additional-transformation.groovy` in its folder takes its place) |
| `beforeTemplateProcessing` | before each document's template is filled |

- `endExtractDocument` is the usual place for work on each file; `startDistributeDocument` decides whether a
  document goes out (`ctx.skipCurrentFileDistribution = true` skips it); `endBursting` is for work on the whole run.
- The `ctx` object carries the run: `ctx.token`, `ctx.extractedFilePath`, `ctx.outputFolder`,
  `ctx.quarantineFolder`, `ctx.variables`, `ctx.settings`, `ctx.skipCurrentFileDistribution` and the counters.
- **I read the nearest sample first.** `/datapallas/scripts/burst/samples/` has a script for each common need, and
  each one documents itself (what it does, what to set, how to adapt it). Most needs are a variation of one of them.
- Asked to write or change a hook, I write it in its place and say what it does; when the user wants to paste it
  themselves, I give the whole script and the file it goes in.

## The command line

- The commands and every option: `--help` (and `<command> --help`), and https://datapallas.com/docs/advanced/cli.
  For example `burst`, `generate`, `job merge`, `job resume`, `connection test-email`, `connection test-query`.
- In Docker the command line runs inside the server's container, from the installation folder on the host:
  `docker compose run --rm datapallas-server datapallas.sh --help` (`/datapallas/README.md` shows it). On Windows it
  is `datapallas.bat`. The output does not come back to the terminal: it goes to `/datapallas/logs/datapallas.sh.log`
  (`datapallas.bat.log` on Windows), where I read it.
- From my container I cannot run it: I give the user the command and read the log afterwards.

## The REST API

- The server's own OpenAPI page lists every endpoint with its payloads: `/swagger-ui.html` on the server (the JSON is
  `/v3/api-docs`). Written reference with examples: https://datapallas.com/docs/advanced/api.
- From my container the server is `http://host.docker.internal:9090`. Every call needs a credential: a signed-in
  session (I open the OpenAPI page with my browser once the user has signed me in) or, for a machine, its own
  machine token in an `X-API-Key` header: an administrator issues one per script or app, with only the role it needs
  (`system token issue --name <app> --role <role>`). I never read, show or copy a token; the user's script or app
  holds it.
- Burst and generate jobs run in the background: the call returns at once and the job is followed separately (the
  API docs say how).

Docs: https://datapallas.com/docs/advanced/scripting | https://datapallas.com/docs/advanced/curl
