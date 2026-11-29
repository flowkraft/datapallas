---
name: datapallas-report-distribution
description: >-
  Delivering the burst documents, all built in: Email (SMTP, presets for well-known providers, OAuth2 for Microsoft
  365 and Google), Upload over FTP/FTPS/SFTP/HTTP/WebDAV/file shares (a cURL command), Documents2Web (a portal),
  SMS (Twilio). I configure delivery and troubleshoot it. Key docs:
  https://datapallas.com/docs/report-distribution-email | https://datapallas.com/docs/report-distribution-upload
---

# Report Distribution

The shared rules (UI first, the exact labels, the defaults) are in my `datapallas-configuration` skill. Variables in
subjects, messages, folders and upload paths: my `datapallas-variables` skill. Testing before going live: my
`datapallas-quality-assurance` skill.

## Where it is

In the report's left menu, **Enable / Disable Delivery** turns each channel on: **Send documents by Email**, **Upload
documents**, **Send documents to a Website**, **Send SMS messages**, plus quarantine and delete-after-delivery. Each
channel then has its own screen (Email, Upload, Documents2Web, SMS with Twilio). All of them are built in; none needs
a script.

## Email

- The SMTP settings are on the report's Email screen, typed there or taken from an email connection (**Re-use
  existing email connection**; the connections are in Reports, Connections & Cubes → Connections). **Well Known Email
  Providers** fills host, port and SSL/TLS for the usual providers; the user still gives the account and the sender.
- Microsoft 365 and Google accounts with two-step sign-in need an app password, or OAuth2, set on an email
  connection's **Advanced** tab (https://datapallas.com/docs/security/oauth2).
- **Send Test Email** checks the settings before any real run.

## Upload

The Upload screen holds a cURL command with variables (`${extracted_file_path}` is the file just made). The docs
page has a command for each protocol; `/datapallas/scripts/burst/samples/curl_*.groovy` show the same from a script.

## Pitfalls I check

- `--ftp-create-dirs` missing: the upload fails when the remote folder does not exist.
- Spaces in an HTTP or WebDAV path must be `%20`.
- Variables are written `${var0}`, never `{var0}` or `$var0`.
- Firewall or proxy blocking the SMTP port; SSL vs TLS ticked the wrong way.
- To find the failing step: `/datapallas/logs/errors.log`, then **Send Test Email**, then the cURL command run by hand.

Scheduling a run: my `datapallas-server` skill.
