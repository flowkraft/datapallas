---
name: datapallas-report-bursting
description: >-
  Split one PDF or Excel file into many by burst tokens. PDF tokens are {curly-bracket} text; Excel bursts by
  distinct sheets or by distinct column values (a burst sheet). Token placement, merge before burst, and the
  usual pitfalls (missing or invisible tokens, changed delimiters). Works with documents from any reporting system.
  Key docs: https://datapallas.com/docs/report-bursting
---

# DataPallas Report Bursting

The shared rules (UI first, the exact labels, the defaults) are in my `datapallas-configuration` skill.

## Where I start

- The documents the bursting samples split are in `/datapallas/samples/burst/`; the configurations that split them
  are the `split-*` folders in `/datapallas/config/samples/`. A user's case is almost always close to one of them.
- I ask first: PDF or Excel? What is the token (invoice number, customer id, email address)? Is it already in the
  document, or must the reporting system that produces it add it?

## The concept

- A **burst token** marks where the document splits; each distinct token value gives one output file, named after
  it by default.
- **PDF:** the token is text between curly brackets, `{clyde.grew@northridgehealth.org}`. A new token starts a new
  file. White font keeps the token invisible in print while DataPallas still reads it.
- **Excel:** by default each sheet is one file (the sheet name is the token). To split by the values of a column,
  the workbook ends with a sheet named `burst` that says which sheet and column (0-based) and which tokens;
  `Customers-Distinct-Column-Values.xls` in the samples shows it. Headers and footers are kept in every file.
- **Merge, then burst:** Processing → **Merge -> Burst** joins several PDFs in the order the user sets, and can burst
  the merged file.
- DataPallas bursts what any system produces (Crystal Reports, SAP, Oracle, any ERP that exports PDF or Excel), as
  long as the tokens are in the document.

## Pitfalls I check

- No curly brackets, or delimiters changed from the default (compare with `/datapallas/config/_defaults/settings.xml`).
- The token is not really text in the PDF (an image, or split by the report designer): I ask the user to select the
  text and paste it.
- Excel formulas: the values must be calculated values before bursting.
- Excel column and sheet indexes are 0-based.

Details, screenshots and walkthroughs: https://datapallas.com/docs/report-bursting
