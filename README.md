<div align="center">

# DataPallas

*The platform to master everything data — and never look back.*

<a href="https://datapallas.com/docs/report-bursting" target="_blank">
  <img src=".github/howto-report-bursting.gif" alt="DataPallas — Report Bursting: each report to the right person, automatically">
</a>

</div>

<br>

Your BI stack is five different tools stitched together. It doesn't have to be.

**One data platform: one install, your data connected once, and every report, document, portal and dashboard comes from the same place.**

<br>

## From Data to Delivery

DataPallas generates pixel-perfect reports and delivers each one to the right person, automatically: by email, or to your own secure self-service portal. It works with the reports your existing business and legacy systems already produce (SAP, Oracle, Microsoft Dynamics, Crystal Reports, any ERP or CRM), and also with the reports DataPallas generates itself. The same DataPallas builds your dashboards, pivot tables and cubes on the same data, so there's no separate BI tool to install or integrate with.

The animation above shows report bursting: one PDF with every employee's payslip goes in, and each employee gets an email with only their own payslip. The same works for invoices, bills, statements, or any other report, in ERP, CRM, finance, HR, or any other domain.

<br>

## One Data Platform, Not Five Different Tools

| What you need | What you're using today | DataPallas |
|---|---|---|
| **[1.&nbsp;Report&nbsp;Bursting&nbsp;&amp;&nbsp;Automation](https://datapallas.com/docs/report-bursting)** | ~~other report bursting tools~~, ~~custom distribution scripts~~, ~~manual processes~~ | Each report to the right person, automatically — by email, FTP, cloud storage or your own portal |
| **[2.&nbsp;Report&nbsp;Generation](https://datapallas.com/docs/report-generation)** | ~~Crystal Reports~~, ~~SSRS~~, ~~JasperReports~~ | Pixel-perfect PDF, Excel, HTML, and Word documents from any data source |
| **[3.&nbsp;Self-Service&nbsp;&amp;&nbsp;Document&nbsp;Portal](https://datapallas.com/docs/document-portal)** | ~~ad hoc web portals~~, ~~SharePoint document libraries~~ | Secure portals where employees and customers get their own documents, and pay online |
| **[4.&nbsp;Dashboards,&nbsp;Analytics&nbsp;&amp;&nbsp;Semantic&nbsp;Layer](https://datapallas.com/docs/bi-analytics/dashboards)** | ~~Tableau~~, ~~Power BI~~, ~~Superset~~, ~~Cube.dev~~ | Dashboards, pivot tables, and embeddable charts, every number defined once in cubes |
| **[5.&nbsp;Data&nbsp;Exploration](https://datapallas.com/docs/data-exploration)** | ~~Qlik~~, ~~SQL Server Management Studio~~, ~~Toad~~, ~~manual SQL queries~~ | Chat2DB AI — ask in natural language, get SQL, results, and charts |

Plus the [AI Crew](https://datapallas.com/docs/ai/the-team) — Athena, Hephaestus, Hermes, and Apollo, domain experts that assist across the entire platform. Unique to DataPallas.

<br>

## Self-Host with Docker (Windows, Linux, macOS)

1. Download **[datapallas-server-docker.zip](https://downloads.datapallas.com/file/datapallas/newest/datapallas-server-docker.zip)**
2. Extract the zip and navigate to the `DataPallas` directory
3. Run `docker compose up -d`
4. Open `http://localhost:9090`

<br>

## Features

**[1. Report Bursting & Automation](https://datapallas.com/docs/report-bursting)**
- Burst, personalize, and auto-deliver each report to the right person — by email, FTP, cloud storage, or document web portals, at scale, on schedule
- Works with [any existing business or legacy system](https://datapallas.com/docs/quickstart#yes-datapallas-works-with-your-existing-business-software), including SAP, Oracle, Microsoft Dynamics, Crystal Reports, and any other ERP, CRM, or reporting software
- Workflow automation for payslips, invoicing, and payment processing

**[2. Report Generation](https://datapallas.com/docs/report-generation)**
- Design pixel-perfect [PDF](https://datapallas.com/docs/how-to/generate-pdf-reports), [Excel](https://datapallas.com/docs/how-to/generate-excel-reports), HTML, and Word documents from any data source
- Multi-format input from SQL databases and from Excel, XML, and CSV files
- [Large-scale report generation](https://datapallas.com/docs/report-generation/large-scale) — seed thousands or millions of records and benchmark on your hardware
- Built-in [quality assurance](https://datapallas.com/docs/report-distribution-qa) guarantees every delivery

**[3. Self-Service & Document Portal](https://datapallas.com/docs/document-portal)**
- [Build your own](https://datapallas.com/docs/ai/athena#athena---new-billing-portal) secure self-service portal for employees, customers, and partners
- Easily implement custom [document portals](https://datapallas.com/docs/document-portal/quickstart) for HR, billing, payments, and education
- [Burst](https://datapallas.com/docs/how-to/customer-portal#6-send-the-invoices-to-the-portal) documents from your existing business apps straight into the portal — one click publishes each one to its own customer or employee account
- Choose between Grails and a modern Next.js/React/Tailwind stack

**[4. Dashboards, Analytics & Semantic Layer](https://datapallas.com/docs/bi-analytics)**
- Define metrics, dimensions, and joins once in a [semantic layer (cubes)](https://datapallas.com/docs/semantic-layer) — every chart, pivot, and dashboard reads from the same source of truth
- Build interactive [dashboards](https://datapallas.com/docs/bi-analytics/dashboards) for sales performance, financial reporting, and real-time business monitoring
- Embed [datatables](https://datapallas.com/docs/bi-analytics/web-components/datatables), [charts](https://datapallas.com/docs/bi-analytics/web-components/charts), and [pivot tables](https://datapallas.com/docs/bi-analytics/web-components/pivottables) as data-driven web components in your existing web apps
- Build a [data warehouse](https://datapallas.com/docs/bi-analytics/data-warehouse-olap) with OLTP-to-OLAP sync via CDC — powered by DuckDB, ClickHouse, and dbt

<a href="https://datapallas.com/docs/bi-analytics/dashboards" target="_blank">
  <img src=".github/0040-athena-builds-a-dashboard.gif" alt="DataPallas — Athena Builds a Sales Dashboard from One Request">
</a>

<br>

**[5. Data Exploration](https://datapallas.com/docs/data-exploration)**
- Connect to [any database](https://datapallas.com/docs/data-exploration/database-connections) (PostgreSQL, MySQL, SQL Server, Oracle, SQLite, DuckDB, ClickHouse, and more)
- Build interactive views on the [explore data canvas](https://datapallas.com/docs/data-exploration/canvas) — drag and drop tables or cubes, configure widgets visually, and refine with shared filters
- Built-in [Chat2DB](https://datapallas.com/docs/data-exploration/chat2db-ai) web app for conversational data exploration — ask questions in natural language and get SQL queries, charts, and dashboards

<a href="https://datapallas.com/docs/data-exploration/chat2db-ai" target="_blank">
  <img src=".github/0050-athena-chat2db.gif" alt="DataPallas — Chat2DB: Ask Athena About Your Data in Plain English">
</a>

<br>

**[6. AI Crew](https://datapallas.com/docs/ai/the-team)**
- Your [council of AI oracles](https://datapallas.com/docs/ai/the-team): Athena (data & reports), Hephaestus (automation & ETL), Hermes (portals), Apollo (modern web)
- Domain experts that learn your projects, preferences, and workflows — improving with every interaction
- Chat with your experts through the built-in Chat2DB web app or classic desktop and mobile chat apps
- The intelligence layer that assists across the entire platform

## See Samples

**[See all samples](https://datapallas.com/docs/samples)** — report bursting, report generation, interactive dashboards, pivot tables, and more.

## Works With All Major Databases

<a href="https://datapallas.com/docs/data-exploration/database-connections" target="_blank">
  <img src=".github/screenshots/042_00_ai-driven-db-conn-new.png" alt="Database Connections — Oracle, SQL Server, PostgreSQL, MySQL, MariaDB, IBM Db2, SQLite, DuckDB, ClickHouse, Supabase">
</a>

## Documentation

Full documentation is available at **[datapallas.com/docs](https://datapallas.com/docs)**.

---

<a id="learn-data"></a>

## Also the Best Way to Learn Anything Data

Everything above is the doing side — install DataPallas and build the real dashboards, reports, customer portals and automations your business needs. But here's what sets DataPallas apart: it's also one of the best places to learn and master data itself — SQL, data modeling, ETL/ELT — on real, production-like data, with AI to guide you and your data never leaving your machine. So it isn't "data platform or learning platform" — it's both at once: ship production work today, and become a sharper data professional while you do it.

<a href="https://datapallas.com/docs/quickstart#finding-mnemosyne" target="_blank" rel="noopener noreferrer">Find Mnemosyne →</a>

### Learn Data

How to use DataPallas to learn everything data — SQL, data modeling, ETL/ELT, warehousing, BI and more, told as a Greek-myth dialogue.

<a href="https://datapallas.com/learn-data" target="_blank" rel="noopener noreferrer">Learn Data →</a>

<br>

<a href="https://datapallas.com/learn-data" target="_blank">
  <img src=".github/0020-datapallas-learn-gif-600x380-3fps.gif" alt="DataPallas — Learn SQL, Data Modelling, ETL, Data Warehouses">
</a>

## Contributing

We welcome contributions! Bug reports, feature requests, documentation, or code — every bit helps.

- **Bug reports & feature requests:** [Open an issue](https://github.com/flowkraft/datapallas/issues)

## All Features Are Included

**Start using it today with no artificial restrictions — all features included. No community vs. enterprise editions.**

---

## Stay Up-to-Date

Watch this repository to be notified of future updates:

<a href="https://github.com/flowkraft/datapallas/stargazers">
  <img src=".github/screenshots/github-star-animation.svg" alt="Star DataPallas on GitHub" width="490">
</a>
