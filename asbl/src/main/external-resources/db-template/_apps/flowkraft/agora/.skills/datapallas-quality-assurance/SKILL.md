---
name: datapallas-quality-assurance
description: >-
  Testing before going live: Quality Assurance runs (all, chosen or random burst tokens), the Test Email Server that
  catches test emails, what a test run writes, stop-or-continue on a failed delivery, retries,
  quarantine, the logs. Key docs: https://datapallas.com/docs/report-distribution-qa
---

# Quality Assurance

The shared rules (UI first, the exact labels, the defaults) are in my `datapallas-configuration` skill.

Before a thousand payslips go out, the user needs to know the addresses, the attachments, the message and the
variables are right. I recommend a test run before every first live run, and after every change to delivery.

## The test run

- Processing, left menu **Quality Assurance**: test all the burst tokens, a list of tokens, or a number of random ones.
- **Test all the burst tokens** only logs what each email and upload would be. Testing chosen or random tokens sends
  the emails, to the **Test Email Server** instead of the real one (its settings are on the report's Quality
  Assurance screen).
- Only email is redirected. With chosen or random tokens, the upload, website and SMS deliveries that are switched on
  really run: before such a test I tell the user, and suggest testing all the tokens first.
- Either way, each email, upload and SMS of the run is written as a text file in `quality-assurance/` inside the job's
  output folder: I read those to check recipients, subjects and expanded variables.
- The Test Email Server catches the emails without delivering them; its web page shows each email with its
  attachments. The page's port on the DataPallas machine is in the `docker-compose.yml` under
  `/datapallas/tools/test-email-server/`; in Docker it runs next to the server (`/datapallas/README.md`).

## When a delivery fails

- The report's **Advanced → Error Handling**: **Stop all document delivery immediately** (the default) or **Continue
  document delivery for the remaining recipients**, and **Enable Retry Policy** (what its settings mean, with their
  defaults: https://datapallas.com/docs/report-distribution-qa). Stop suits documents
  that must all go or none; continue suits large runs where one bad address should not stop the rest.
- **Quarantine documents which fail to be delivered** (Enable / Disable Delivery, on by default) keeps each failed
  document in the Quarantine Folder (General). After a fix, the user sends those again.
- Processing, left menu **Logging, Tracing** shows the logs; the files are in `/datapallas/logs/` (my
  `troubleshooting-datapallas` skill).

## My approach

Test first, then switch to live; quarantine on, so nothing failed is lost; the error strategy chosen for the user's
case, not left to chance.
