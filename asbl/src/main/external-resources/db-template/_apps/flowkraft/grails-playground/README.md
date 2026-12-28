# FlowKraft Unified App

A unified Grails 7 application combining admin panel and customer portal functionality for managing payslips and invoices with integrated payment processing.

## Features

### Admin Panel (`/admin`)
- **Dashboard**: Overview statistics for payslips, invoices, revenue, and pending items
- **Payslip Management**: CRUD operations, send to employees, download PDFs
- **Invoice Management**: CRUD operations, send to customers, mark as paid, track overdue
- **Settings**: Company info, invoice/payslip prefixes, payment method configuration

### Customer Portal (`/`)
- **Home Page**: Overview of recent payslips and invoices
- **My Payslips**: View and download payslips
- **My Invoices**: View, download, and pay invoices online

### Payment Integration
- **Stripe**: Credit/debit card payments via Stripe Elements
- **PayPal**: PayPal checkout integration

## Project Structure

```
app/
├── grails-app/
│   ├── controllers/com/flowkraft/
│   │   ├── AdminController.groovy       # Admin dashboard & settings
│   │   ├── PayslipController.groovy     # Admin payslip CRUD
│   │   ├── InvoiceController.groovy     # Admin invoice CRUD
│   │   ├── PaymentController.groovy     # Payment API endpoints
│   │   ├── HomeController.groovy        # Portal home
│   │   ├── PortalPayslipController.groovy
│   │   ├── PortalInvoiceController.groovy
│   │   └── UrlMappings.groovy
│   ├── domain/com/flowkraft/
│   │   ├── Payslip.groovy              # Employee payslip domain
│   │   └── Invoice.groovy              # Customer invoice domain
│   ├── services/com/flowkraft/
│   │   ├── StripeService.groovy        # Stripe payment integration
│   │   └── PayPalService.groovy        # PayPal payment integration
│   └── views/
│       ├── layouts/
│       │   ├── admin.gsp               # Admin layout with dark sidebar
│       │   └── portal.gsp              # Portal layout with top nav
│       ├── admin/                      # Admin dashboard & settings
│       ├── payslip/                    # Admin payslip views
│       ├── invoice/                    # Admin invoice views
│       ├── home/                       # Portal home
│       ├── portalPayslip/              # Customer payslip views
│       └── portalInvoice/              # Customer invoice views
├── docker-compose.yml
├── Dockerfile
└── README.md
```

## Quick Start

### Development Mode

```bash
# Navigate to app directory
cd app

# Run with Grails
./grailsw run-app

# Or with Gradle
./gradlew bootRun
```

Access the app at:
- Portal: http://localhost:8080/
- Admin: http://localhost:8080/admin

### Docker Deployment

```bash
# Build and run with Docker Compose
docker-compose up --build

# Run in background
docker-compose up -d --build

# View logs
docker-compose logs -f

# Stop
docker-compose down
```

## Embedded reports and their tokens

The pages embed DataPallas components with an `embed-token` that `RbUtils.embedToken(reportId)`
mints on this app's server with its own DataPallas token (`DATAPALLAS_TOKEN`). That token can mint
for every report, so `embedToken` mints only for the reports listed in `datapallas.embed.reports`
(`application.yml`); add yours there when a page starts showing it.

An administrator issues the token once, with the one role that only mints embed tokens
(`datapallas.bat` on Windows, `docker exec datapallas-server ./datapallas.sh ...` in Docker):

```bash
datapallas.sh system token issue --name grails-playground --role EMBED_ISSUER --json
```

and sets the answer's `token` as `DATAPALLAS_TOKEN`, in the `.env` file beside `docker-compose.yml` or in the
environment. Without it a DataPallas Server refuses to mint and the embedded components render empty.
`system token list` writes when it was last used to `logs/datapallas.sh.log` (`datapallas.bat.log` on Windows);
`system token revoke --name grails-playground` withdraws it.

The browser asks this app for everything the components need, their script (`/rb-webcomponents/...`) and the
report's data (`/api/dp/reports/...`), and `DatapallasController` passes it on to DataPallas with the embed
token. So the pages work at whatever address you open or publish this app, and only this app's server has to
reach DataPallas.

A real portal checks its own signed-in user first, before it mints anything: only for the reports
that user may see, and with their locked parameters and attributes in the token.

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `SERVER_PORT` | Application port | `8080` |
| `GRAILS_ENV` | Grails environment | `development` |
| `DATAPALLAS_TOKEN` | This app's DataPallas token, role EMBED_ISSUER (see above) | none |
| `RB_SERVER_API_BASE_URL` | Where this app's server finds DataPallas, when it runs on another machine, e.g. `http://reports.acme.com:9090/api` | found by itself on this machine |
| `STRIPE_SECRET_KEY` | Stripe API secret key | `sk_test_placeholder` |
| `STRIPE_PUBLISHABLE_KEY` | Stripe publishable key | `pk_test_placeholder` |
| `PAYPAL_CLIENT_ID` | PayPal client ID | `ATe_placeholder` |
| `PAYPAL_CLIENT_SECRET` | PayPal client secret | `secret_placeholder` |
| `PAYPAL_API_BASE` | PayPal API base URL | `https://api-m.sandbox.paypal.com` |

## URL Routes

### Portal Routes
- `GET /` - Home page
- `GET /payslips` - Customer payslip list
- `GET /payslips/:id` - View payslip
- `GET /invoices` - Customer invoice list
- `GET /invoices/:id` - View invoice
- `GET /invoices/:id/pay` - Pay invoice

### Admin Routes
- `GET /admin` - Dashboard
- `GET /admin/settings` - Settings page
- `GET /admin/payslips` - Payslip list
- `GET /admin/payslips/create` - Create payslip
- `GET /admin/payslips/:id` - View payslip
- `GET /admin/payslips/:id/edit` - Edit payslip
- `GET /admin/invoices` - Invoice list
- `GET /admin/invoices/create` - Create invoice
- `GET /admin/invoices/:id` - View invoice
- `GET /admin/invoices/:id/edit` - Edit invoice

### Payment API
- `POST /payment/stripe/create-intent` - Create Stripe PaymentIntent
- `POST /payment/stripe/confirm` - Confirm Stripe payment
- `POST /payment/paypal/create-order` - Create PayPal order
- `POST /payment/paypal/capture-order` - Capture PayPal order

## Technology Stack

- **Backend**: Grails 7, Groovy, GORM/Hibernate
- **Frontend**: GSP, Bootstrap 5, AdminLTE v4
- **Icons**: Bootstrap Icons
- **Database**: H2 (embedded), PostgreSQL (production)
- **Payments**: Stripe, PayPal
- **Container**: Docker, Docker Compose

## CSS Framework

The app uses **AdminLTE v4** with **Bootstrap 5** for consistent styling:
- Dark sidebar navigation in admin panel
- Light/dark theme toggle
- Responsive design
- Modern card-based layouts

## License

MIT License
