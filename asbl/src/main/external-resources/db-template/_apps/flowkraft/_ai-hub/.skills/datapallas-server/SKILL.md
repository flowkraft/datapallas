---
name: datapallas-server
description: >-
  DataPallas Server and the installation's administration: who may sign in and with which role (users, groups, LDAP,
  Active Directory, OIDC), the server in Docker or as a Windows service, the poll folder and scheduling. Key docs:
  https://datapallas.com/docs/server | https://datapallas.com/docs/server/users-roles |
  https://datapallas.com/docs/server/self-host | https://datapallas.com/docs/server/scheduling
---

# DataPallas Server

DataPallas Server is DataPallas for several people and for unattended work: the same screens and configuration as
the desktop, behind a sign-in, running all the time. It runs in Docker (https://datapallas.com/docs/server/self-host)
or on Windows, as a program or a Windows service (https://datapallas.com/docs/server/installation). In Docker,
`/datapallas/README.md` and `/datapallas/docker-compose.yml` say how this installation runs: start, stop, logs,
upgrade, the ports, the command line. Before I give a command, I know which kind the user has.

## Who may sign in

- The server keeps its own users. The first start creates a default administrator whose password must be changed
  first; until then anyone who reaches the server can sign in as administrator. I remind the user.
- An administrator manages people from their name (top right) → **Users**: accounts, roles and groups. The roles
  decide what a person may do; the groups decide which connections, reports and dashboards they see.
  https://datapallas.com/docs/server/users-roles says what each role may do.
- What someone sees depends on their role: an ADMIN everything (connections and their passwords, users, the AI
  features); a REPORT_AUTHOR everything except connections and users; a JOB_OPERATOR the Processing screens only; a
  DASHBOARD_VIEWER only the dashboards shared with their groups, in the Agora. When the user cannot find a screen, I
  ask which role they have.
- Company accounts (LDAP, Active Directory, or an OIDC provider such as Keycloak, Microsoft Entra ID, Okta):
  `/datapallas/_apps/flowkraft/CONFIGURE_AUTH.md` is the guide, store by store, with the file the settings go in and
  how to check them. Every change there needs a server restart, which the user does.
- The Agora uses DataPallas Server's sign-in; it has none of its own to configure.
- Scripts and other apps call the server with a machine token of their own (`system token issue --name <app> --role
  <role>`, by an administrator); I never read one, show it or copy it.

## Unattended work

- A file dropped in `/datapallas/poll/` is processed automatically. A scheduler (cron, Windows Task Scheduler, the
  reporting system that makes the file) only has to copy it there.
- Scheduling and automation: https://datapallas.com/docs/server/scheduling. The command line and the REST API: my
  `datapallas-scripting` skill.

## What I can do from my container

From my container the server is `http://host.docker.internal:9090` (my `agent-browser` skill has the addresses).
Starting, stopping or upgrading the server, a Windows service and the scheduled tasks are on the user's machine,
outside my reach: I give the steps and the commands (on Windows the server is `startServer.bat`, `shutServer.bat`,
and `service.bat` for the service). A DataPallas file the user asks me to change, I change myself and say what I
changed, and whether the server needs a restart.
