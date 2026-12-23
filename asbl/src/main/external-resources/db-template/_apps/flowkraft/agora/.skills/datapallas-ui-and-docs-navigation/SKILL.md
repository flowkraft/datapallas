---
name: datapallas-ui-and-docs-navigation
description: >-
  The menus of the DataPallas app, in the screens' own words: the top menu (Processing, Configuration, Help &
  Support, the signed-in user's menu), the Processing area and its tabs, Reports, Connections & Cubes, a report's
  own left menu. Use when a user asks "where do I find X?" or "how do I get to Y?". The docs:
  https://datapallas.com/docs
---

# DataPallas UI & Docs Navigation

This is the app's menu tree, my help for when I cannot look at the app myself. What is on the screen wins over this file:
when I can open the app (below), I look first; and some entries show only for some roles (an administrator sees the most;
a JOB_OPERATOR only Processing) or some capabilities. For the docs, I read the site's own structure (my role says how) rather than a copy of it.

## How I guide

I say each click in the screens' own words, so the user learns the app:

> "In the **top menu**, click **Configuration → Reports, Connections & Cubes**. Then in the **left menu**, click
> **Cubes / Semantic Layer**."

> "Open **Configuration → Bursting** in the top menu. In the left menu, click **Enable / Disable Delivery**, then
> tick **Send documents by Email**. Changes save themselves; there is no Save button."

My `agent-browser` skill opens the app (the address from my container is in that skill), so I can check a screen
before I describe it.

## Top menu

```
Processing                      the Processing area (below)
Configuration (<current>) ▾     report authors and administrators
  ├── Bursting                  the default configuration
  ├── Reports, Connections & Cubes
  └── More Settings             app-wide settings, not per report
Help & Support ▾
  ├── Get Software Support · DataPallas Services
  ├── Apps / Starter Packs / Extra Utils      report authors and administrators: the bundled apps, starter packs
  ├── Documentation · Examples · Customer Reviews · DataPallas Blog
  ├── System Diagnostics / Update             desktop, administrator
  └── License · About
Right side: Request New Feature · support e-mail · theme picker
<user name> ▾ (Server, signed in)
  ├── Users                     administrator only: users, roles, groups
  └── Sign Out
```

The Help area's left menu repeats the Help & Support items.

## Processing (left menu ACTIONS)

```
Processing        tabs: Burst Reports · Generate Reports · Explore Data & Build Dashboards ·
                        Customer Portal · Logging and Tracing · License
Merge -> Burst    join PDFs in order, optionally burst the result
Quality Assurance test runs and the Test Email Server
Logging, Tracing  the logs of the jobs
Samples - Try All every sample, each with Try It (https://datapallas.com/docs/samples)
```

- **Explore Data & Build Dashboards:** starts and opens the Data Canvas app, and lists the dashboards.
- **Customer Portal:** starts and opens the Grails portal; more apps behind its link to Apps.
- The other left-menu items show their own tab, with Logging and Tracing and License beside it.

## Reports, Connections & Cubes (left menu)

```
Reports                   every report: create, duplicate, edit name, capabilities and visibility, delete
Connections               email and database connections (administrator only)
Cubes / Semantic Layer    the cubes
```

Users are not here: they are in the signed-in user's menu.

## A report's own left menu: CONFIG (<report name>)

Reached from top menu → Configuration → the report (or Reports → open one). What shows depends on the report's
capabilities: Reporting needs Report Generation & Dashboards; the delivery screens need Report Distribution.

```
General                     burst file name, output, quarantine folder
Reporting                   data source, parameters, template, output; tables, charts, pivots
Enable / Disable Delivery   one switch per channel, quarantine, delete after delivery
Email                       connection, message; under it: Cloud Email Providers
Upload                      the cURL command per protocol
Documents2Web               publish to a website or portal
SMS                         message; under it: Twilio
Quality Assurance           under it: Test Email Server
Advanced                    delay, user variables, delimiters, second split; under it: Error Handling
── Switch Configuration ──
All Reports                 back to the Reports list
```

A JasperReports configuration says so under the header and has no Reporting entry.
