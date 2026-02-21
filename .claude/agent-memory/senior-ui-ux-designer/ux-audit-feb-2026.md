# UX Audit — FreshFlow IMS — February 2026

## Files Reviewed
- `frontend/app/(dashboard)/dashboard/page.tsx`
- `frontend/app/(dashboard)/inventory/page.tsx`
- `frontend/app/(dashboard)/stocking/page.tsx` (is a 'use client' page, not a server page)
- `frontend/components/layout/Sidebar.tsx`
- `frontend/components/inventory/InventoryList.tsx`
- `frontend/components/stores/PlanSession.tsx`
- `frontend/components/stores/ReconcileSession.tsx`
- `frontend/components/invoices/CreateInvoiceForm.tsx`
- `frontend/components/reports/AIReportsPage.tsx`
- `frontend/components/dashboard/SpoilageRiskChart.tsx`
- `frontend/app/globals.css`
- `frontend/app/(dashboard)/layout.tsx`

## Top Issues Identified

### 1. No Mobile Sidebar (Critical)
- Sidebar is fixed `w-64` with no hamburger or drawer on mobile
- Layout uses `pl-64` — on phones, content is hidden behind sidebar
- Store operators (night market, kiosk) primarily use phones
- Fix: Add `lg:block hidden` to sidebar, add hamburger + slide-over drawer for mobile

### 2. ReconcileSession Mobile Experience (Critical)
- 8-column table with `w-20` number inputs inside table cells
- Completely unusable on mobile — horizontal scroll only
- Fix: Card-per-item layout on mobile, table on lg+

### 3. Dashboard Missing Critical KPIs (High)
- No total stock value in MYR on dashboard
- No "low stock alert count" KPI (exists in InventoryList but not Dashboard)
- No today's active store sessions count
- `Active Products` KPI actually counts active BATCHES not products (misleading label)
- 5 KPI cards in `grid-cols-2 lg:grid-cols-5` — on mobile, 5th card awkwardly spans full width

### 4. Invoice Line Items — Desktop-Only Table (High)
- CreateInvoiceForm uses a 10-column wide table for line items
- 9 inputs per row packed into table cells — unusable on tablet or mobile
- No stacked/card layout for smaller screens

### 5. Sidebar Navigation — No Grouping (Medium)
- 11 items in a flat list: Dashboard, Stocking, Inventory, Stores, Invoices, Products, Customers, Suppliers, Audit Trail, Compliance, AI Reports
- No visual grouping by workflow (Operations / Sales / Admin / Compliance)
- Operations staff don't need to see Compliance/Audit as top-level items

### 6. PlanSession — No "Select All" or Bulk Actions (Medium)
- Each row must be individually enabled by typing a qty
- No way to quickly include all critical/warning items
- No "suggested qty" auto-fill based on store capacity

### 7. Stocking Form — Warehouse Buried in Section 3 (Medium)
- Warehouse selection is in "Quantities & Cost" section (Section 3)
- Logically belongs in "Batch Identity" section alongside date
- Users scanning for warehouse first will be confused

### 8. No Pagination Anywhere (Medium)
- All tables load full dataset — inventory could have hundreds of batches
- `InventoryList` uses client-side filter but loads all data at once
- ReconcileSession, AI history, InvoicesTable all unbounded

### 9. AI Reports — No Cost/Time Expectation (Low)
- "Generating…" spinner with no estimated wait time
- Gemini calls can take 5-15 seconds
- No indication this costs API credits
- Fix: Show "Estimated: 5–10 seconds" and last-generated timestamp more prominently

### 10. Freshness Filter Uses Emoji in Options (Low)
- `FRESHNESS_FILTER_OPTIONS` uses 🔴🟡🟢⚫⚪ emoji in select options
- Emoji rendering in `<option>` elements is inconsistent across browsers/OS
- Fix: Use text only in option labels, reserve emoji/dots for visual display elsewhere

## What Works Well
- Freshness status system is consistent and clear across all pages
- Auto-fill behaviors (expiry from shelf_life_days, due_date from payment_terms) excellent UX
- FEFO ordering is surfaced clearly with a dot indicator
- Zod validation + react-hook-form patterns are solid
- Shrinkage gap preview in ReconcileSession is a genuinely good UX touch
- Real-time Supabase subscription in SpoilageRiskChart is well-implemented
- Stocking form product info panel (brand-50 card) is excellent contextual help
- Customer TIN warning in invoice form prevents LHDN rejection at submission time
- tabular-nums on all numeric cells — correct practice
- Empty states exist on all tables
