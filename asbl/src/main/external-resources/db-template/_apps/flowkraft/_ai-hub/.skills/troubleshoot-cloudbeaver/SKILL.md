---
name: troubleshoot-cloudbeaver
description: >-
  Use ONLY when CloudBeaver is broken or misses a connection (not for querying data: that is
  chat2db-jupyter-interface). Adding a DataPallas connection to it, what it can and cannot reach, its workspace
  files, and the restart command I give the user.
---

# Troubleshoot CloudBeaver

## When to Use This Skill

Use this skill ONLY when CloudBeaver is **broken, misconfigured, or not working as expected**:
- "CloudBeaver doesn't have my connection"
- "I get a driver not found error"

## NOT for This Skill

Do NOT use this skill for normal data work. If the user asks data questions like "Which are my top 10 products?" or "Show me revenue by month" — just answer the question directly using SQL knowledge and database skills. This skill is about fixing infrastructure, not querying data.

---

## Architecture Overview

CloudBeaver is a web database manager that DataPallas runs as a **standalone app** (its own docker-compose, not part
of the AI Hub):
- Compose file: `/datapallas/_apps/cloudbeaver/docker-compose.yml`, service `cloudbeaver`, container `rb-cloudbeaver`.
  Its UI is at `http://localhost:8978` (the host port can be changed with `HOST_PORT`).
- The user starts and stops it in DataPallas: on a connection's screen, the apps menu lists **CloudBeaver (Database
  Manager)**.
- **Its only volume is its workspace**: `workspace/` next to the compose file, mounted at
  `/opt/cloudbeaver/workspace`. It sees nothing else of the installation: not the sample SQLite and DuckDB files
  (`/datapallas/db/sample-northwind-*`), so the `rbt-sample-*` connections cannot be opened in CloudBeaver, and not
  DataPallas's JDBC drivers: its drivers are CloudBeaver's own.
- It is on the `datapallas` Docker network. Inside it, `localhost` is CloudBeaver's own container; a database
  container on that network is reached by its container name.

---

## Troubleshoot: CloudBeaver

### When User Asks
- "Can you help me configure my database into CloudBeaver?"
- "How do I add my DataPallas connection to CloudBeaver?"
- "My database is in DataPallas but I don't see it in CloudBeaver"

### What I Can Do

I can **read the DataPallas connection XML** and give the user the exact values to type into CloudBeaver's UI. This turns a guessing game into a 2-step copy-paste.

### Step-by-Step Procedure

**Step 1: I Read the Connection XML**

I read `/datapallas/config/connections/db-<name>/db-<name>.xml` and extract:
- Database type, host, port, database name
- Username and password
- Whether SSL is required

**Step 2: User Opens CloudBeaver**

Navigate to `http://localhost:8978`.

**Step 3: User Creates the Connection (I dictate, they click)**

1. Click **"New Connection"** → select the database driver (PostgreSQL, MySQL, etc.)
2. Enter the values I extracted:
   - **Host**: `<value from XML>`
   - **Port**: `<value from XML>`
   - **Database**: `<value from XML>`
   - **Username**: `<value from XML>`
   - **Password**: `<value from XML>`
3. Click **"Test Connection"** → then **"Save"**

### CloudBeaver's Workspace

The workspace is a folder of the installation, which I see under `/datapallas`, so I can read
`/datapallas/_apps/cloudbeaver/workspace/`. Once a connection was added in the UI, CloudBeaver lists its connections
in a `data-sources.json` there; `find /datapallas/_apps/cloudbeaver/workspace -name data-sources.json` finds it, and I
read it to see what is already configured. An empty workspace means CloudBeaver never ran, or no connection was added
yet.

---

## Restarting CloudBeaver

I can't restart it myself: none of the AI Hub's containers can run Docker. I give the user the command, to run in the
DataPallas installation folder:

```bash
docker compose -f _apps/cloudbeaver/docker-compose.yml restart cloudbeaver
```

or they stop and start it from DataPallas's apps menu (**CloudBeaver (Database Manager)**).

---

## Quick Reference

| Task | Location/Command |
|------|------------------|
| CloudBeaver UI | `http://localhost:8978` |
| DataPallas connections | `/datapallas/config/connections/` |
| CloudBeaver workspace | `/datapallas/_apps/cloudbeaver/workspace/` |
| Restart (the user runs it) | `docker compose -f _apps/cloudbeaver/docker-compose.yml restart cloudbeaver` |
