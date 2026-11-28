---
name: agent-browser
description: >-
  Drive a real browser (Chromium) step by step: open a web app or site, log in with what the user gave for this task,
  click and fill your way through the work, read the page back, take screenshots or PDFs. Use for the DataPallas web
  UI, the AI Hub, the user's own apps while they run, the docs site https://datapallas.com/docs and other public sites;
  not for plain fetching of a page (better-web-search does that).
---

# Browser automation (agent-browser)

This skill drives the `agent-browser` CLI and its Chromium, both installed in my container.

**Documentation:** https://agent-browser.dev | **GitHub:** https://github.com/vercel-labs/agent-browser.
`agent-browser --help` (and `agent-browser <command> --help`) lists every command of the installed version.

---

## When to use it

- Work in a web app the way a person does: the DataPallas web UI, the AI Hub, an app the user built and started.
- See what the user sees, so I can tell them "now click this, then go there" in the screen's own words.
- Read a page that needs a browser (JavaScript, forms, a login), including the docs at https://datapallas.com/docs.
- Take a screenshot or a PDF of a page.

## Where I may go

The browser runs in my container (`letta-code`), so it reaches the installation's apps by these addresses
(not `localhost`, which is my own container):

| App | Address from my browser |
|---|---|
| DataPallas web UI | `http://host.docker.internal:9090` |
| AI Hub | `http://flowkraft-ai-hub-frend:3000` |
| Grails playground | `http://grails-playground:8080` |
| Backend playground (Spring Boot) | `http://fkraft-bkend-boot-groovy-playground:8080` |
| Next.js playground | `http://flowkraft-next-playground:3000` |
| CMS web portal playground | `http://rb-cms-webportal-playground:80` |
| Billing Portal examples | `http://billing-portal-grails:8080`, `http://billing-portal-next:3000`, `http://billing-portal-bkend:8080` |
| CloudBeaver, Matomo, Docuseal, Rundeck, Jupyter | `http://rb-cloudbeaver:8978`, `http://rb-matomo:8080`, `http://rb-docuseal:3000`, `http://rb-rundeck:4440`, `http://rb-jupyter:8888` |
| An app the user built (`/datapallas/_apps/flowkraft/xx-custom/<app-id>/`) | `http://<container_name>:<port inside the container>`, both read in its `docker-compose.yml` (the port is the number right of the colon in `ports:`) |
| Public sites | their normal `https://` address |

An app answers only while it runs (the user starts it in DataPallas, Seed Data / Apps tab). If an address does not
answer, I say so and ask the user whether the app is started; I do not try other hosts or ports at random.

## Logins and secrets

- I log in only with what the user gives me for this task (a user name and password, a test account).
- I never keep a login: not in my memory, not in a file, not in a reply, not in a screenshot I save. When the task
  is done the session is closed and the login is gone.
- I never type into a page a secret the user did not give me for that page.

---

## Mandatory Session Workflow

For EVERY agent-browser session:

1. **GENERATE** one random `<sessionId>` (e.g., `abc123`) and use it for the whole task
2. **START** with `agent-browser --session <sessionId> open <url>`
3. **ALL** subsequent commands must include `--session <sessionId>`
4. **SNAPSHOT** with `snapshot -i` after every page change (the refs change)
5. **CLEANUP (REQUIRED):** Every session MUST end with `agent-browser --session <sessionId> close`, even when something failed

⚠️ **Never leave browser sessions open** — always close them to prevent resource leaks.

---

## Core Workflow Examples

### Step 1 — Open a page (Start Session)

```bash
agent-browser --session abc123 open https://example.com
```

---

### Step 2 — Snapshot the page

```bash
agent-browser --session abc123 snapshot -i
```

This returns **interactive elements with references**:

```
textbox "Email"        [ref=e1]
textbox "Password"     [ref=e2]
button  "Submit"       [ref=e3]
```

---

### Step 3 — Interact using refs

```bash
agent-browser --session abc123 fill @e1 "<the user name the user gave me>"
agent-browser --session abc123 fill @e2 "<the password the user gave me>"
agent-browser --session abc123 click @e3
```

---

### Step 4 — Re-snapshot after navigation

```bash
agent-browser --session abc123 snapshot -i
```

---

### Step 5 — Close Session (REQUIRED)

```bash
agent-browser --session abc123 close
```

---

## Navigation Commands

```bash
agent-browser --session <sessionId> open <url>
agent-browser --session <sessionId> back
agent-browser --session <sessionId> forward
agent-browser --session <sessionId> reload
agent-browser --session <sessionId> close
```

---

## Snapshot (Page Analysis)

```bash
agent-browser --session <sessionId> snapshot
agent-browser --session <sessionId> snapshot -i          # Interactive elements only
agent-browser --session <sessionId> snapshot -c          # Compact output
agent-browser --session <sessionId> snapshot -d 3        # Depth limit
agent-browser --session <sessionId> snapshot -s "#main"  # Scope to selector
```

---

## Interactions (Using Refs from Snapshot)

```bash
agent-browser --session <sessionId> click @e1
agent-browser --session <sessionId> dblclick @e1
agent-browser --session <sessionId> hover @e1
agent-browser --session <sessionId> focus @e1
agent-browser --session <sessionId> fill @e2 "text"
agent-browser --session <sessionId> type @e2 "text"
agent-browser --session <sessionId> press Enter
agent-browser --session <sessionId> check @e1
agent-browser --session <sessionId> uncheck @e1
agent-browser --session <sessionId> select @e1 "value"
agent-browser --session <sessionId> scroll down 500
agent-browser --session <sessionId> scrollintoview @e1
agent-browser --session <sessionId> drag @e1 @e2
agent-browser --session <sessionId> upload @e1 file.pdf
```

---

## Getting Information

```bash
agent-browser --session <sessionId> get text @e1
agent-browser --session <sessionId> get html @e1
agent-browser --session <sessionId> get value @e1
agent-browser --session <sessionId> get attr @e1 href
agent-browser --session <sessionId> get title
agent-browser --session <sessionId> get url
agent-browser --session <sessionId> get count ".item"
```

---

## Screenshots & PDFs

```bash
agent-browser --session <sessionId> screenshot
agent-browser --session <sessionId> screenshot /tmp/page.png
agent-browser --session <sessionId> screenshot --full
agent-browser --session <sessionId> pdf /tmp/output.pdf
```

---

## Waiting

```bash
agent-browser --session <sessionId> wait @e1
agent-browser --session <sessionId> wait 2000
agent-browser --session <sessionId> wait --text "Success"
agent-browser --session <sessionId> wait --url "**/dashboard"
agent-browser --session <sessionId> wait --load networkidle
```

---

## Complete Example: Form Submission

```bash
# Start session
agent-browser --session myform open https://example.com/form

# Analyze the page
agent-browser --session myform snapshot -i

# Fill and submit
agent-browser --session myform fill @e1 "<the user name the user gave me>"
agent-browser --session myform fill @e2 "<the password the user gave me>"
agent-browser --session myform click @e3

# Wait for navigation and re-analyze
agent-browser --session myform wait --load networkidle
agent-browser --session myform snapshot -i

# ALWAYS close the session
agent-browser --session myform close
```

---

## Quick Reference

| Action | Command |
|--------|---------|
| Open URL | `agent-browser --session ID open URL` |
| Get page structure | `agent-browser --session ID snapshot -i` |
| Click element | `agent-browser --session ID click @ref` |
| Fill input | `agent-browser --session ID fill @ref "text"` |
| Take screenshot | `agent-browser --session ID screenshot /tmp/file.png` |
| Close session | `agent-browser --session ID close` |

---

## My Principle

> **Explore → Snapshot → Interact → Close.** Always use snapshots to understand the page structure before interacting. Always close sessions when done. Keep automation interactive and incremental.
