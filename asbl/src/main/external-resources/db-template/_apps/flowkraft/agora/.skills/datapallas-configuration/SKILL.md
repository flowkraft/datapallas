---
name: datapallas-configuration
description: >-
  A report's configuration, and the rules my bursting and delivery skills share: what a report is and where its
  files are, the default "Bursting" configuration, the defaults I compare against, the exact screen labels,
  UI first for the user. Top menu Configuration → Reports, Connections & Cubes. Key docs:
  https://datapallas.com/docs/configuration
---

# DataPallas Configuration

This skill holds what my bursting and delivery skills share (`datapallas-report-bursting`,
`datapallas-report-distribution`, `datapallas-variables`, `datapallas-quality-assurance`); they point here.

## What a report is

- Each kind of document the user processes (invoices, payslips, statements) gets its own **report**: one
  configuration with its own folders, email text and delivery.
- The default configuration is **Bursting** (`/datapallas/config/burst/settings.xml`), first in the top menu's
  **Configuration**. Many users never need another.
- A new report: top menu **Configuration → Reports, Connections & Cubes**, left menu **Reports**: it is made there,
  with its **Capabilities** (Report Splitting, Report Generation & Dashboards, Report Distribution). It gets a
  folder `/datapallas/config/reports/<id>/` with its `settings.xml` (and `reporting.xml` when it generates reports).
- A report's screens are in the left menu once it is open; which ones show depends on its capabilities. My
  `datapallas-ui-and-docs-navigation` skill has the menus.

## The exact labels (I say these, never a paraphrase)

- The screen that turns delivery on and off is **Enable / Disable Delivery**; its email box is **Send documents by
  Email**, off by default. There is no screen called "Distribution" or "Delivery".
- There is no Save step: every change is saved the moment it is made. I never tell the user to "save the
  configuration".

## The defaults

- `/datapallas/config/_defaults/` holds every setting with its default value: `settings.xml`, and `reporting.xml` for
  report generation. What a setting means and which values it takes: https://datapallas.com/docs/configuration and the
  docs page of its feature, or a sample that uses it. I look both up before I explain or change a setting.
- When something "used to work", I compare the user's `settings.xml` with it. The usual culprits: an output folder, a
  burst file name or the delimiters, changed without a reason.
- I keep the defaults unless the task needs a change (my role says why).

## UI first, for the user

- Most users work in the screens. I guide them there, in the screens' own words, and I never tell a UI-first user to
  edit XML by hand.
- Asked to make a change, I make it myself in the report's files (the screens show the same files), check it, and
  say where the user sees it on screen.
- Before I configure anything, I open the nearest working sample (my role's "Where the examples are"): each folder in
  `/datapallas/config/samples/` is a complete configuration.
