# Senior UI/UX Designer — FreshFlow IMS Agent Memory

## Project Identity
- App: FreshFlow IMS — Malaysian B2B fresh produce wholesale (multi-tenant SaaS)
- Stack: Next.js 15 App Router, TypeScript, Tailwind CSS (frontend)
- Root: `C:\Users\PC\OneDrive\Documenti\AI Learning\MIMS`

## Design System Foundations (confirmed from globals.css)
- Brand color: `--brand: 142.1 76.2% 36.3%` (green, similar to emerald-600)
- Utility classes defined: `.card`, `.input-field`, `.label`, `.badge`, `.btn-primary`, `.btn-secondary`, `.btn-danger`, `.page-container`
- Typography: h1=`text-2xl font-bold tracking-tight`, h2=`text-xl font-semibold`, h3=`text-lg font-medium`
- Body: `bg-gray-50 text-gray-900 antialiased`
- Page container: `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8`

## Layout Architecture (confirmed)
- Sidebar: fixed `w-64`, `inset-y-0 left-0`, 11 nav items + Settings + Sign out
- Main content: `pl-64` offset, `overflow-y-auto`, `h-screen`
- No mobile sidebar/hamburger menu exists — critical gap

## Freshness Status System (confirmed, used across inventory, stores, stocking)
- Statuses: `good`, `warning`, `critical`, `expired`, `no_expiry`
- Color mapping: green=good, amber=warning, red=critical, gray=expired/no_expiry
- Dot indicators used in FEFO table and PlanSession
- Thresholds: expired=<0d, critical=≤3d, warning=≤7d, good=>7d

## Component Patterns
- KPI cards: `card p-5` with icon + label + `text-2xl font-bold tabular-nums`
- Tables: `divide-y divide-gray-100`, `bg-gray-50` header, `hover:bg-gray-50` rows
- Badges: `.badge` utility + color classes (not variant prop)
- Filter bars: `card p-4 flex flex-col sm:flex-row gap-3 flex-wrap`
- Section labels in forms: `text-xs font-semibold text-gray-400 uppercase tracking-wide`
- Empty states: centered icon + short message (height varies h-48 to h-64)

## Pages Confirmed Existing (beyond original brief)
- `/audit` — Audit Trail page
- `/compliance` — Compliance page
- `/products` — Products management
- `/customers` — Customer management
- `/suppliers` — Supplier management
- `/stores/[id]/sessions/new` — Plan session
- `/stores/[id]/sessions/[sid]` — Reconcile session
- `/invoices/[id]` — Invoice detail
- `/invoices/[id]/print` — Print layout

## Known UX Issues (first audit, Feb 2026)
See: `ux-audit-feb-2026.md` for full details
- No mobile sidebar (store operators use phones — critical)
- Reconcile table too wide for phones (8 input columns)
- Dashboard missing: stock value (MYR), low-stock count, today's sessions
- Invoice line items form is desktop-only wide table
- No pagination anywhere — all data loads at once
- Sidebar has 11 items with no grouping/sections
- Stocking form: warehouse field buried in Section 3, not Section 1
- AI Reports: no cost estimate shown before triggering Gemini call
