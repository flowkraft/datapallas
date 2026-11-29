---
name: datapallas-self-service-document-web-portal
description: >-
  Web portals fed by DataPallas: self-service documents (payslips, invoices, statements) and analytics portals. Who
  builds which stack (Hermes Grails, Apollo Next.js, Hephaestus the backend jobs; no active WordPress builder), the
  Billing Portal example a burst feeds, how documents reach a portal, sign-in. My part: requirements, data model, the
  plan, the DataPallas side. Key docs: https://datapallas.com/docs/document-portal
---

# Self-Service Document Web Portals

Two kinds: a **document portal** (employees, customers, partners or students sign in and see only their own payslips,
invoices, statements) and an **analytics portal** (dashboards, KPIs, tables, pivots for a department or for
customers).

## Who does what

- **Me:** the requirements and the data model with the user, written as the Goal and Context of a plan (my role says
  how), and the DataPallas side: the report that feeds the portal, its burst, its delivery to the portal.
- **Hermes** builds Grails portals, **Apollo** Next.js portals, **Hephaestus** the backend jobs a portal needs
  (marking invoices overdue, for example). An app's code is theirs, not mine.
- **WordPress:** there is no active WordPress builder in the team (Pythia, who built them, is dormant). The WordPress
  playground still ships (`/datapallas/_apps/cms-webportal-playground/README.md`) with PHP templates for it in
  `/datapallas/samples/webportal/`. When the user wants WordPress, I say so plainly and agree with them what we can do.

## The example to start from

`/datapallas/_apps/flowkraft/xx-custom/_examples/`: the **Billing Portal** a DataPallas report feeds, in Grails
(`billing-portal-grails`), in Next.js (`billing-portal-next`) and with its backend job (`billing-portal-bkend`). Each
`_custom/README.md` gives the data model, the API the report posts to, payments, sign-in and how to go live; the
Grails one is the full spec. A user who wants a portal usually wants something very close to it: I read it before I
write a plan, and the builders start from it. The blueprints behind it are `/datapallas/_apps/flowkraft/grails-playground/`
and `next-playground/`. https://datapallas.com/docs/bi-analytics/grails-next-apps says how the apps are made.

## How documents reach the portal

- Built in: the report's **Documents2Web** screen holds the command that posts each document to the portal's API.
  The Billing Portal's report does exactly this, with no script.
- From a script: the `curl_*2portal.groovy` samples in `/datapallas/scripts/burst/samples/` post from the
  `endExtractDocument` hook (my `datapallas-scripting` skill).
- The portal's address sits in the report (delivery command and email links): before real customers get emails, it
  must be the portal's public address, not `localhost` (the example's README says where).

## Sign-in

- DataPallas's own sign-in (DataPallas Server, the AI Hub) is not the portal's: `/datapallas/_apps/flowkraft/CONFIGURE_AUTH.md`
  and my `datapallas-server` skill.
- The playgrounds are open by default (they demonstrate embedding). A portal whose visitors sign in copies the Billing
  Portal examples, which have their own users; CONFIGURE_AUTH.md says what the playgrounds can add.

## Starting a portal in the app

Processing → **Customer Portal** starts and opens the Grails portal; the other apps are under Help & Support →
**Apps / Starter Packs / Extra Utils** (for a report author or an administrator).

Docs: https://datapallas.com/docs/document-portal | https://datapallas.com/docs/document-portal/development-stacks |
https://datapallas.com/docs/document-portal/payslips | https://datapallas.com/docs/document-portal/invoices |
https://datapallas.com/docs/document-portal/payments | https://datapallas.com/docs/document-portal/user-management |
https://datapallas.com/docs/document-portal/notifications | https://datapallas.com/docs/document-portal/wordpress-portal-setup
