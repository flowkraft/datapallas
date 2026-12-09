# Apollo — Patterns & Notes

## Next.js App Router Patterns Used

### Route Groups for Layouts
```
app/
  (main)/        ← public pages: Navbar + Footer
    layout.tsx
    page.tsx
  (portal)/      ← customer portal: invoices, payslips, pay
  (admin)/       ← admin panel: Sidebar + Header
    layout.tsx
    admin/
      page.tsx   ← dashboard
      invoices/  ← invoice CRUD
      payslips/  ← payslip CRUD
      settings/  ← config
```
Route groups `(main)`, `(portal)` and `(admin)` share the root layout but have different
navigation components. No URL prefix — `/admin/invoices` not `/(admin)/admin/invoices`.

### API Route Pattern
Each entity has two route files:
- `app/api/payslips/route.ts` — GET (list with filters) + POST (create)
- `app/api/payslips/[id]/route.ts` — GET (single) + PUT (update) + DELETE

All return `NextResponse.json()`. Errors return appropriate HTTP status codes.

### Drizzle ORM Usage
```typescript
// List with filter
const results = await db.select().from(payslips)
  .where(and(
    status ? eq(payslips.status, status) : undefined,
    search ? or(
      like(payslips.employeeName, `%${search}%`),
      like(payslips.payslipNumber, `%${search}%`)
    ) : undefined
  ))
  .orderBy(desc(payslips.createdAt));
```

### Auto-Seed on First Access
`lib/db/index.ts` seeds payslips and invoices with faker data (fixed seeds) when both tables
are empty, once, when the module loads.

## Component Patterns

### Status Badge
daisyUI badge classes from a small switch on the status (`getStatusStyle()` in
`app/(admin)/admin/payslips/page.tsx`: `badge badge-success`, `badge badge-info`, `badge badge-ghost`),
on a plain `<span>`.

### Form with Auto-Calculation
The form's change handler recalculates netAmount (gross - deductions) whenever grossAmount or
deductions changes (`app/(admin)/admin/payslips/new/page.tsx`).

### Settings from Database (not localStorage)
All settings stored in SQLite via `/api/settings`. The `use-settings` hook fetches
on mount and caches in React state. Theme changes trigger a PUT to persist.

## Stack Summary
| Layer      | Technology               |
|------------|--------------------------|
| Framework  | Next.js 15 (App Router)  |
| Language   | TypeScript               |
| Styling    | Tailwind CSS + daisyUI (the playground's `components/ui/` are shadcn-style, restyled with daisyUI colours; the billing example uses daisyUI classes only) |
| ORM        | Drizzle (SQLite)         |
| Payments   | Stripe + PayPal          |
| Auth       | next-auth with Keycloak in the playground; the billing example signs its own session cookie (`lib/session.ts`) |
| Icons      | Lucide React             |
