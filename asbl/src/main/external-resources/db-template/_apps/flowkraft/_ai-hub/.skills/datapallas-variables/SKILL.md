---
name: datapallas-variables
description: >-
  DataPallas variables: values filled in at run time. Built-ins (${burst_token}, ${input_document_name},
  ${now?string[...]}, ...) and the user's ${var0}, ${var1}, ... read from <0>value</0> tags in a PDF or the burst
  sheet of an Excel file. They personalize file names, folders (archiving), email, upload paths. I place the tags
  and troubleshoot what was read. Key docs: https://datapallas.com/docs/variables
---

# Variables

The shared rules (UI first, the exact labels, the defaults) are in my `datapallas-configuration` skill. This skill is
the one place for variables, archive folders included; my other skills point here.

## The two kinds

- **Built-in:** the burst token, the input file's name, the output type's extension, the file just made, counters,
  dates (`${now?string["yyyy.MM.dd"]}` and ready-made date and time formats). The full list:
  https://datapallas.com/docs/variables.
- **The user's own:** `${var0}`, `${var1}`, ... (how many is **Number Of User Variables**, Advanced screen). In a PDF
  the value is tagged `<0>Customer Name</0>`; in Excel it goes in the burst sheet's user variables column.
  `/datapallas/samples/burst/Invoices-Oct.pdf` and `Customers-Distinct-Column-Values.xls` show both.

## Where they work

Burst File Name, Output, Backup and Quarantine Folder, the upload command, the email's To, CC, BCC, subject and
message, the email server settings. `/datapallas/config/_defaults/settings.xml` shows the defaults that use them:
the burst file name `${burst_token}.${output_type_extension}` and an output folder per input file and run time, so
two runs never overwrite each other.

**Archiving** is an output folder made of variables (by year and quarter, by customer, by department): the
"Archiving Reports" part of https://datapallas.com/docs/report-distribution-upload has worked examples.

## Pitfalls I check

- Syntax: `${var0}`, not `{var0}` or `$var0`; numbering starts at 0.
- A tag not found or not closed (`<0>value` without `</0>`): the variable stays empty.
- Date formats are case-sensitive (`yyyy`, not `YYYY`).
- A fixed output folder makes runs overwrite each other.
- Tags show in the printed document: white font (or a hidden area) keeps them out of sight while DataPallas still
  reads them.
- I burst a sample, or the user's file in Quality Assurance, before anything goes out, and read what each variable
  became.
