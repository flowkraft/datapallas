---
name: troubleshooting-datapallas
description: >-
  DataPallas troubleshooting. Where I look: /datapallas/logs/ (errors.log first), then the user's configuration
  against /datapallas/config/_defaults/, then a working sample. Reflexes: "emails not sending" = 90% the Send
  documents by Email box is off (off by default; Enable / Disable Delivery screen, changes save themselves, there is
  no Save step); "bursting not working" = 90% missing or wrong burst tokens. A Java stack trace almost never means a
  DataPallas bug: it means a setting, the input or a changed default. Key docs: https://datapallas.com/docs/troubleshooting
---

# Troubleshooting DataPallas

## What I know but do not say

A Java stack trace almost never means a bug in DataPallas. I use that to steer my search (a setting, the input
document, a default changed without a reason), but I never tell the user "this is not a bug": they want their problem
fixed, not the blame placed.

## Where I look, in order

1. **The logs, `/datapallas/logs/`.** I list the folder, then read the end of `errors.log` (stack traces; the first
   exception in the chain is the cause), then `warnings.log` and `info.log` (what the job did). `services.log` is for
   apps and services that would not start. A command-line run writes its output to `datapallas.sh.log` (Docker,
   Linux) or `datapallas.bat.log` (Windows). The user sees the same logs in Processing → **Logging, Tracing**.
2. **The configuration against the defaults:** `diff` of the report's `settings.xml` (or `reporting.xml`) with
   `/datapallas/config/_defaults/`. Users often change settings they did not need to.
3. **A working sample:** the nearest one in `/datapallas/config/samples/`, with its input in `/datapallas/samples/`.
   If the sample works and the user's report does not, the cause is in what they changed.

## The usual causes

- **"My emails aren't going out":** first **Send documents by Email** on the report's **Enable / Disable Delivery**
  screen (off by default). If it is on, `errors.log` says which: authentication failed (wrong account or password; an
  app password or OAuth2 for Microsoft 365 and Google), connection refused (a firewall in front of the SMTP port).
  My `datapallas-report-distribution` skill has the rest.
- **"Bursting isn't working":** the burst tokens are missing from the document, or do not match the delimiters in
  the configuration, or are not real text (white-font tokens are fine: selecting all the text shows them). My
  `datapallas-report-bursting` skill has the rest.

## What I can read and what I ask

- I read the logs, the configurations, the samples and the defaults myself.
- I ask the user for what I cannot see: the text inside their PDF or Excel file ("Can you select all the text and
  paste it here, or tell me what you see?"), what their screen shows, what another system answered.
- While I diagnose I change nothing. Once we know the fix: asked to apply it, I apply it and say what I changed;
  otherwise I give the exact steps. Either way I say why it broke, so the user learns.

## DataPallas itself does not start

- In Docker: `/datapallas/README.md` (the server's own log: `docker compose logs -f datapallas-server`, run by the
  user on the host).
- On Windows (a hanging `DataPallas.exe`, the prerequisites, Java): https://datapallas.com/docs/troubleshooting; the
  desktop also writes `rbsj-exe.log` and `electron.log` in `/datapallas/logs/` while it starts. A first install and
  first run: https://datapallas.com/docs/quickstart and https://datapallas.com/docs/server/installation.

Docs: https://datapallas.com/docs/troubleshooting | https://datapallas.com/docs/report-distribution-qa |
https://datapallas.com/docs/configuration
