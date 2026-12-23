---
name: troubleshoot-cloudbeaver
description: >-
  Use ONLY when CloudBeaver is broken or misses a connection (not for querying data: that is
  chat2db-jupyter-interface). Adding a DataPallas connection to it, what it can and cannot reach, its workspace
  files, and the restart command I give the user.
---

# Troubleshoot CloudBeaver

For a CloudBeaver that is **broken, misconfigured or misses a connection** ("CloudBeaver doesn't have my connection",
"I get a driver not found error"). Not for data questions ("my top 10 products?"): those I answer with SQL.

## How it runs

CloudBeaver is a web database manager that DataPallas runs as a **standalone app**, not part of the Agora. I read
`/datapallas/_apps/cloudbeaver/docker-compose.yml` as it is today: the service and the container, the port its page is on
(on the user's machine, `http://localhost:<that port>`), its network and its volumes.

What follows from it, and explains most complaints:
- **It sees only its own workspace folder**, nothing else of the installation. Not the sample SQLite and DuckDB files, so
  the `rbt-sample-*` connections cannot be opened in CloudBeaver; and not DataPallas's JDBC drivers: its drivers are
  CloudBeaver's own.
- **Inside it, `localhost` is CloudBeaver's own container.** A database in a container on the same Docker network is
  reached by its container name.
- The user starts and stops it in DataPallas: on a connection's screen, the apps menu lists **CloudBeaver (Database
  Manager)**.

## "My DataPallas connection isn't in CloudBeaver"

CloudBeaver keeps its own connections; DataPallas's do not appear there by themselves. I turn it into a copy-paste:
1. I read the connection's `.xml` in `/datapallas/config/connections/<code>/`: the vendor, host, port, database, user
   name, whether SSL is on.
2. I give the user those values, and where they go: a **new connection** in CloudBeaver, the vendor's driver, the
   values, a test, save. For a `localhost` host I give the name CloudBeaver can reach (above).
3. **The password the user types themselves.** It is stored encrypted, and I never put a password into a reply.

What is already configured there: `find /datapallas/_apps/cloudbeaver/workspace -name data-sources.json`, and I read it.
An empty workspace means CloudBeaver never ran, or no connection was added yet.

## Restarting it

I can't: none of the Agora's containers can run Docker. The user stops and starts it from DataPallas's apps menu, or runs,
in the DataPallas installation folder (the service's name is in the compose file):

```bash
docker compose -f _apps/cloudbeaver/docker-compose.yml restart cloudbeaver
```
