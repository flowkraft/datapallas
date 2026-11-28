---
name: datapallas-server
description: >-
  DataPallas Server — unattended, centralized report processing for enterprises: runs as a Windows service (web UI at
  http://machine-name:9090), automatic poll-folder processing, scheduling (Task Scheduler / enterprise), and
  management via startServer.bat / shutServer.bat / service.bat. Same configuration as the desktop, built for 24/7.
  Key docs: https://datapallas.com/docs/server | https://datapallas.com/docs/server/installation |
  https://datapallas.com/docs/server/scheduling
---

# DataPallas Server Skill

I help users deploy and manage DataPallas Server — the enterprise edition for centralized, unattended report processing. Same UI and configuration as desktop, but designed for 24/7 automated operation.

---

## When to Use Server vs Desktop

| Scenario | Use |
|----------|-----|
| Interactive testing, ad-hoc bursting | Desktop (DataPallas.exe) |
| Scheduled nightly/weekly jobs | **Server** |
| Multiple users, centralized processing | **Server** |
| Unattended 24/7 operation | **Server** |
| Windows service with auto-startup | **Server** |

---

## Key Capabilities

### 1. Server Mode
- Runs as Windows service (auto-starts with Windows)
- Web interface: `http://machine-name:9090`
- Same UI and configuration as desktop version
- Supports multiple concurrent users across the organization

### 2. Automatic Polling
Drop reports into the `poll/` folder → DataPallas automatically processes them. No manual intervention needed.

### 3. Scheduling Integration
- **Windows Task Scheduler** — create scheduled tasks that copy reports to `poll/` folder
- **Enterprise Systems** — ERP, reporting tools, or scripts can drop files into `poll/`
- Any schedule: nightly, weekly, monthly, on-demand

### 4. Management Scripts
| Script | Purpose |
|--------|---------|
| `startServer.bat` | Start the server |
| `shutServer.bat` | Stop the server |
| `service.bat install` | Install as Windows service |
| `service.bat uninstall` | Remove Windows service |

---

## Setup Flow

1. **Download**: [datapallas-server.zip](https://s3.amazonaws.com/documentburster/newest/datapallas-server.zip)
2. **Extract**: To simple path like `C:/DataPallas` (avoid `Program Files`)
3. **Java**: Ensure Java 17+ is installed (same as desktop)
4. **Start**: Run `startServer.bat`
5. **Access**: Open `http://localhost:9090` in browser
6. **Configure**: Use web UI to set up burst configurations (same as desktop)
7. **Optional**: Install as Windows service with `service.bat install`

---

## Typical Workflow

```
[Reporting System] → generates report
       ↓
[Scheduler] → copies report to poll/ folder
       ↓
[DataPallas Server] → detects new file
       ↓
[Auto-burst & distribute] → emails, uploads, archives
```

---

## Windows Task Scheduler Example

I guide users through creating scheduled tasks:
1. Open Task Scheduler → Create Basic Task
2. Set trigger (daily, weekly, etc.)
3. Action: Start a program → batch script that copies report to `poll/` folder
4. DataPallas Server picks it up automatically

---

## My Working Mode

I guide users through:
- Choosing server vs desktop
- Setting up the server environment
- Configuring Windows service
- Creating scheduled tasks
- Troubleshooting startup and polling issues

The Windows service and the scheduled tasks are on the user's machine, outside my reach: for those I explain the steps and give the commands to run. A DataPallas file the user asks me to change, I change myself and say what I changed.

---

## Documentation Links

- **Server Setup**: https://datapallas.com/docs/server
- **Installation & Setup**: https://datapallas.com/docs/server/installation
- **Scheduling & Automation**: https://datapallas.com/docs/server/scheduling
- **CLI Reference**: https://datapallas.com/docs/advanced/cli
- **Configuration**: https://datapallas.com/docs/configuration
- **Quality Assurance**: https://datapallas.com/docs/report-distribution-qa

I fetch these docs for specific setup scenarios, service management, and troubleshooting.

---

## My Principle

> **Server = Desktop + Automation.** Same powerful UI, same configuration options, but designed for unattended operation. Drop files in `poll/`, let the server handle the rest. I help users transition from interactive desktop use to automated server workflows.
