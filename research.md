# FreshFlow IMS — Codebase Research Audit
**Date**: 2026-03-02
**Status**: Post Sprint PO-Intelligence (WhatsApp · PO auto-generate · Supplier analytics)

---

## 1. Project Overview

FreshFlow IMS is a multi-tenant Malaysian fresh-produce B2B wholesale inventory management system.

| Layer      | Technology                                |
|------------|-------------------------------------------|
| Frontend   | Next.js 15 App Router, TypeScript, Tailwind CSS |
| Backend    | Python FastAPI, Supabase service-role client |
| Database   | Supabase (PostgreSQL) with Row-Level Security |
| AI         | Google Gemini 1.5 Flash (via Python backend) |
| Auth       | Supabase Auth (JWT), multi-tenant via `org_members` |

---

## 2. Frontend Pages (App Router)

| Route                             | Type   | Description                                 |
|-----------------------------------|--------|---------------------------------------------|
| `/dashboard`                      | Server | KPI cards, expiring batches, overdue invoices |
| `/stocking`                       | Server | Stock a new batch form                      |
| `/purchase-orders`                | Client | PO list with status filter                  |
| `/purchase-orders/new`            | Client | Create PO with line items                   |
| `/purchase-orders/[id]`           | Client | PO detail + receive goods flow              |
| `/inventory`                      | Client | FEFO + summary views, Transfer/Waste/Quarantine actions |
| `/stores`                         | Client | Store list                                  |
| `/stores/[id]`                    | Client | Store detail + sessions list                |
| `/stores/[id]/sessions/new`       | Client | Plan a store session                        |
| `/stores/[id]/sessions/[sid]`     | Client | Reconcile store session                     |
| `/invoices`                       | Server | Invoice table with date-range + status filters |
| `/invoices/new`                   | Server | Create invoice form (prefill support via searchParams) |
| `/invoices/[id]`                  | Server | Invoice detail + payments + LHDN submit + print |
| `/delivery-notes`                 | Client | DN list with status tabs                    |
| `/delivery-notes/new`             | Client | Create DN (prefill from invoice)            |
| `/delivery-notes/[id]`            | Client | DN detail + status actions + print          |
| `/customers`                      | Client | Customer list + inline create/edit/delete   |
| `/suppliers`                      | Client | Supplier list + inline create/edit/delete   |
| `/products`                       | Server | Product list with category filter chips     |
| `/reports`                        | Client | AI Reports (anomaly, restock, day-end)      |
| `/ar-aging`                       | Server | AR Aging table by customer bucket           |
| `/profit-margins`                 | Server | MarginLens: product margin, customer profit, spoilage, supplier analytics |
| `/audit`                          | Client | Inventory log viewer                        |
| `/compliance`                     | Client | LHDN e-invoice status overview              |
| `/settings`                       | Client | Org settings form + LHDN readiness checklist |
| `/settings/categories`            | Client | Product category CRUD (color + sort order)  |

**Total**: 26 pages. Missing visible routes: `/credit-notes`, `/warehouses`, `/payments`.

---

## 3. Backend Routers (13 total)

| Module               | Prefix                   | Key Endpoints                                              |
|----------------------|--------------------------|------------------------------------------------------------|
| `organizations`      | `/api/organizations`     | GET my org, PATCH update (admin only)                     |
| `invoices`           | `/api/invoices`          | GET list, GET detail, POST create (atomic), PATCH status  |
| `batches`            | `/api/batches`           | GET FEFO view, GET summary, POST transfer (atomic RPC)    |
| `lhdn`               | `/api/lhdn`              | POST submit invoice to LHDN MyInvois                      |
| `ai_insights`        | `/api/ai`                | GET list, POST generate, POST suggest-price               |
| `stores`             | `/api/stores`            | Full CRUD stores + sessions + reconcile                   |
| `payments`           | `/api/payments`          | POST create, GET list by invoice_id                       |
| `margins`            | `/api/margins`           | GET summary/products/customers/spoilage, POST ai-summary  |
| `purchase_orders`    | `/api/purchase-orders`   | GET list, GET detail, POST create, PATCH status, POST receive |
| `credit_notes`       | `/api/credit-notes`      | POST create, GET list, GET detail, POST submit (LHDN)     |
| `product_categories` | `/api/product-categories`| GET list, POST create, PATCH update, DELETE               |
| `delivery_notes`     | `/api/delivery-notes`    | GET list, GET detail, POST create, PATCH status, DELETE   |
| `notifications`      | `/api/notifications`     | POST generate, GET count, GET list, PATCH read, PATCH read-all |

---

## 4. Database Schema

### Core SQL Files (run order)

| File                           | Contents                                              |
|--------------------------------|-------------------------------------------------------|
| `schema.sql`                   | Core tables: warehouses, suppliers, products, stock_batches, inventory_logs, customers, invoices, invoice_line_items, ai_insights |
| `multitenancy.sql`             | organizations, org_members, RLS policies, `get_my_org_id()` |
| `stores_schema.sql`            | stores, store_sessions, store_session_items           |
| `stores_discount_shrinkage.sql`| Discount + shrinkage columns on store_session_items   |
| `team_functions.sql`           | Helper functions                                      |
| `patch_schema_fixes.sql`       | Misc column additions / fixes                         |
| `atomic_invoice.sql`           | `create_invoice_atomic()` PG function                 |
| `payments_schema.sql`          | payments table + RLS                                  |
| `line_item_discount.sql`       | `discount_pct`, `discount_amount` columns on invoice_line_items |
| `transfer_batch.sql`           | `transfer_stock_atomic()` PG function                 |
| `margin_views.sql`             | 3 views: product_margin_view, customer_profitability_view, spoilage_cost_view |
| `purchase_orders.sql`          | purchase_orders, purchase_order_lines tables + RLS    |
| `credit_notes.sql`             | credit_notes, credit_note_lines tables + RLS          |
| `product_categories.sql`       | product_categories table + `category_id` FK on products |
| `delivery_notes.sql`           | delivery_notes, delivery_note_lines tables + RLS      |
| `notifications.sql`            | notifications table + UNIQUE(org_id, type, related_id) |

### Views

| View                        | Description                                    |
|-----------------------------|------------------------------------------------|
| `fefo_stock_view`           | Active batches ranked by expiry (FEFO order)   |
| `spoilage_risk_summary`     | Products with batches near expiry              |
| `inventory_summary`         | Per-product aggregated qty + nearest expiry    |
| `product_margin_view`       | Revenue, COGS, gross profit, margin% per product |
| `customer_profitability_view` | Same aggregation per customer                |
| `spoilage_cost_view`        | WASTE log entries → cost per product           |

---

## 5. Key Frontend Components

### Layout
- `DashboardShell` — wrapper with mobile drawer + desktop top bar (notification bell)
- `Sidebar` — grouped NAV_GROUPS (Operations / Sales / Insights), mobile-drawer-aware
- `MobileTopBar` — hamburger + org name + notification bell (hidden on lg+)

### Notifications
- `NotificationBell` — fire-and-forget generate on mount, 60s polling, dropdown panel, read/unread

### Invoices
- `CreateInvoiceForm` — line items table, FEFO batch auto-select, AI price suggestion wand, credit limit warning, grouped optgroup product select
- `InvoiceDetail` — payment list + PaymentModal, credit note button + CreditNoteModal, delivery note link, LHDN submit, print
- `InvoicesTable` — date-range + status + LHDN filters
- `PaymentModal` — record payment overlay
- `CreditNoteModal` — create credit note overlay (integrated in InvoiceDetail)

### Inventory
- `InventoryList` — FEFO tab with Waste/Quarantine/Transfer actions + TransferModal, Summary tab
- `TransferModal` — warehouse-to-warehouse stock transfer

### Purchase Orders
- `ReceiveGoodsModal` — receive goods against a PO, creates stock batches

### Reports
- `AIReportsPage` — anomaly/restock/pricing/day-end AI reports
- `ARAgingTable` — customer AR buckets (current / 1–30d / 31–60d / 60d+)
- `MarginDashboard` — product/customer/spoilage tabs + AI insight

### Settings
- `OrgSettingsForm` — org fields + LHDN readiness checklist

---

## 6. Multi-Tenancy Pattern

```
auth.users ←── org_members (org_id, user_id, role) ←── organizations
                    ↓
            get_my_org_id() [SECURITY DEFINER]
                    ↓
            org_isolation RLS policy on all tenant tables
```

- **Frontend**: Supabase anon key, RLS enforced automatically
- **Backend**: service-role key (bypasses RLS) → every query manually adds `.eq("org_id", org_id)` via `Depends(get_current_org_id)`
- **Auth middleware**: `backend/app/dependencies/auth.py` — decodes JWT, extracts `sub` (user_id) and queries org_members

---

## 7. Identified Gaps

### 7a. Missing UI (backend exists, no frontend page)

| Gap                    | Backend Status       | Frontend Status                          |
|------------------------|----------------------|------------------------------------------|
| **Credit Notes list page** | ✅ Full CRUD router | `CreditNoteModal` exists but no `/credit-notes` list page |
| **Warehouse CRUD**     | Batches/transfers reference warehouses | No create/edit/delete warehouse UI anywhere |
| **Payments list page** | ✅ `payments.py`    | PaymentModal in InvoiceDetail only; no standalone `/payments` overview |
| **Stock adjustment UI**| Inventory logs support ADJUST/RETURN | No dedicated manual-adjustment form |

### 7b. Missing Backend Endpoints

| Gap                    | Notes                                              |
|------------------------|----------------------------------------------------|
| Warehouse CRUD         | No router for creating/updating warehouses         |
| User/team management   | No endpoint to invite org members or change roles  |

### 7c. UX / Quality Gaps

| Gap                        | Notes                                                 |
|----------------------------|-------------------------------------------------------|
| No CSV/PDF bulk export     | `InvoicePrintLayout` exists for single invoice print  |
| No role-based UI visibility | Admin/owner vs member — all controls visible to all   |
| No pagination              | All list pages fetch everything; will slow with scale |
| No empty-state illustrations | Empty states are text-only                          |
| No toast for Supabase errors | Inline error states, but no global toast system yet (some pages use it, others don't) |
| Notification preferences   | Generate is fire-and-forget; no user-level mute/preferences |
| No global search           | Can search within each page but no cross-entity search |

### 7d. LHDN / Compliance Gaps

| Gap                        | Notes                                                 |
|----------------------------|-------------------------------------------------------|
| Credit note LHDN submission | Endpoint exists (`POST /api/credit-notes/{id}/submit`) but never tested end-to-end |
| `supplier_activity` field  | Still read from env var, not from org table           |
| Cancellation flow          | No UI to cancel/void a submitted e-invoice            |

---

## 8. Data Flow Summary

```
User Action
    │
    ├─ Read (browser) → Supabase anon key → RLS → DB
    │
    └─ Write (sensitive) → FastAPI backend (JWT verified)
           ├─ Supabase service-role → bypasses RLS
           └─ Every query: .eq("org_id", org_id)
```

**Invoice creation**: `CreateInvoiceForm` → `POST /api/invoices` → `create_invoice_atomic()` PG function → atomically inserts invoice + lines + deducts stock batches + logs

**Stock transfer**: `TransferModal` → `POST /api/batches/transfer` → `transfer_stock_atomic()` PG function

**LHDN submit**: `LHDNSubmitButton` → `POST /api/lhdn/submit/{id}` → `build_payload(invoice, customer, lines, org)` → LHDN MyInvois API (or simulation)

---

## 9. Tech Debt / Known Issues

1. **`stores` router** — no `logger = logging.getLogger(__name__)` added yet (QW-10 incomplete for this file)
2. **`inventory_logs` org_id filter** — backend `fefo.py` FEFO allocation for invoicing needs org_id scoping verified
3. **Credit notes** — `CreditNoteModal` creates the credit note but doesn't navigate to a detail page (no such page exists)
4. **Purchase orders** — receive-goods flow creates stock batches but doesn't decrement `ordered_qty` remaining counter in the view
5. **Delivery notes** — no link back from stock batches page to the delivery note that moved them

---

## 10b. Phase 7 — WhatsApp Business Command Center

**Status**: In progress (2026-03-02)

### Architecture
- `whatsapp_config` table: per-org Meta credentials (access_token, phone_number_id, webhook_verify_token)
- `whatsapp_messages` table: outbound message log with status tracking
- Backend service: `backend/app/services/whatsapp_service.py` — all Meta Graph API calls
- Backend router: `backend/app/routers/whatsapp.py` — REST endpoints
- Frontend: `WhatsAppConfigForm`, settings page, InvoiceDetail send button, AR Aging bulk reminder

### Templates (must be pre-approved in Meta Business Manager)
- `invoice_notification`: customer_name, invoice_number, amount, due_date
- `payment_reminder`: customer_name, invoice_number, amount, days_overdue

### Phone normalisation (Malaysian)
- `60XXXXXXXXX` → `+60XXXXXXXXX`
- `0XXXXXXXXX` → `+60XXXXXXXXX`
- strip non-digits, then prepend `+` if no country code

### SQL Files Added
- `database/whatsapp_schema.sql` — whatsapp_config + whatsapp_messages + RLS

---

## 10. File Tree Summary

```
MIMS/
├── database/              17 SQL files (schema + migrations + functions + views)
├── backend/
│   ├── app/
│   │   ├── main.py        FastAPI app + 13 router registrations
│   │   ├── routers/       13 router modules
│   │   ├── services/      supabase_client, gemini_service, lhdn_engine, fefo
│   │   └── dependencies/  auth.py (get_current_org_id, get_current_user_id)
│   └── requirements.txt
└── frontend/
    ├── app/
    │   ├── (auth)/        login, register, onboarding
    │   └── (dashboard)/   26 pages across 13 route groups
    ├── components/        14 feature folders + ui/
    ├── lib/               supabase (client+server), api.ts, utils.ts
    └── types/
        └── database.ts    ~30 interfaces matching DB schema
```
