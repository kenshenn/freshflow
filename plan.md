# FreshFlow IMS — Phase 7 + Phase 11 Plan
**Date**: 2026-03-01
**Scope**: Team management · Global Cmd+K search · Supplier statement · Dashboard activity feed

---

## Sprint PO-Intelligence — Purchase Order Intelligence

### Status: Complete ✅ (2026-03-02)

### Goals
1. Auto-generate draft POs from AI Restock Planner with one click
2. Supplier fill-rate + lead-time analytics
3. Supplier performance scores in MarginLens

### Tasks
- [x] PO-1a: `POST /api/purchase-orders/from-suggestions` — auto-create draft POs grouped by supplier
- [x] PO-1b: `GET /api/purchase-orders/analytics` — fill rate + lead time per supplier
- [x] PO-2: `AIReportsPage.tsx` — "Create Draft PO(s)" bulk button in Restock tab
- [x] PO-3: `MarginDashboard.tsx` — new "Suppliers" tab with performance table

### Architecture Decisions
- `from-suggestions`: looks up most-recent `stock_batches.supplier_id` per product_id; groups by supplier; creates one draft PO per supplier; skips products with no known supplier
- PO number format: `AI-{YYYYMMDD}-{supplier_prefix}-{n}` (e.g. `AI-20260302-SUP-1`)
- Analytics: queries `purchase_orders` (status in received/partial) + `po_line_items` + `suppliers`; fill_rate = sum(received_qty)/sum(ordered_qty); lead_time = avg days(updated_at - order_date) for received POs
- Performance score = fill_rate_pct × 0.6 + lead_score × 0.4 (lead_score = max(0, 100 - avg_lead_days × 3))

### Verification
- [ ] Restock Planner generates suggestions → click "Create Draft PO(s)" → N draft POs appear in /purchase-orders
- [ ] Products with no known supplier → skipped, shown in warning list
- [ ] `GET /api/purchase-orders/analytics` → correct fill rates per supplier
- [ ] MarginDashboard "Suppliers" tab shows fill rate badge (green ≥90%, amber 70-89%, red <70%)
- [ ] Performance score computed correctly; sorted highest→lowest

---

## Phase 7 — WhatsApp Business Command Center

### Status: Complete ✅ (2026-03-02)

### Tasks
- [x] WA-1: `database/whatsapp_schema.sql` — tables + RLS
- [x] WA-2: `backend/app/services/whatsapp_service.py`
- [x] WA-3: `backend/app/routers/whatsapp.py`
- [x] WA-4: `backend/app/main.py` — register whatsapp router
- [x] WA-5: `frontend/components/settings/WhatsAppConfigForm.tsx`
- [x] WA-6: `frontend/app/(dashboard)/settings/whatsapp/page.tsx`
- [x] WA-7: `frontend/app/(dashboard)/settings/page.tsx` — Communication card
- [x] WA-8: `frontend/components/invoices/InvoiceDetail.tsx` — send button + history
- [x] WA-9: `frontend/components/reports/ARAgingTable.tsx` — bulk reminder

---

## Phase 10 — Complete ✅
All four items shipped: LHDN Cancellation UI, Invoice CSV Export, Customer Statement of Account,
Role-based UI gates (`useIsAdmin` hook applied to InvoiceDetail, CustomersPage, WarehousesPage).

---

## Phase 11 — Priority Rationale

| # | Feature | Effort | Value | Prerequisite |
|---|---------|--------|-------|--------------|
| P11-1 | Team Management UI | Medium — 1 backend endpoint + 1 page | Multi-user SaaS completeness | Backend mostly done ✅ |
| P11-2 | Global Cmd+K Search | Medium — new modal component | UX / discoverability | — |
| P11-3 | Supplier Statement | Low — same pattern as Customer Statement | Procurement visibility | — |
| P11-4 | Dashboard Activity Feed | Low — query existing inventory_logs | Situational awareness | — |

Execution order: P11-4 → P11-3 → P11-1 (backend then frontend) → P11-2

---

## P11-4 · Dashboard Recent Activity Feed

### Context
`inventory_logs` already captures every stock movement (IN, OUT, WASTE, ADJUST, TRANSFER, RETURN).
The dashboard has space to show a compact "What happened today" feed. No schema changes needed.

### File: `frontend/app/(dashboard)/dashboard/page.tsx`

Inside `getStats()`, add a parallel query:
```typescript
supabase
  .from('inventory_logs')
  .select('id, log_type, qty_change, reason, created_at, batch:stock_batches(batch_number, product:products(name))')
  .order('created_at', { ascending: false })
  .limit(8),   // activityLogs
```

**Log type badges** (color map):
```typescript
const LOG_BADGE: Record<string, string> = {
  IN:       'bg-green-100 text-green-700',
  OUT:      'bg-brand-100 text-brand-700',
  WASTE:    'bg-red-100 text-red-700',
  ADJUST:   'bg-gray-100 text-gray-700',
  TRANSFER: 'bg-blue-100 text-blue-700',
  RETURN:   'bg-amber-100 text-amber-700',
}
```

**UI**: A new card below the expiring batches section:
```tsx
<div className="card overflow-hidden">
  <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
    <div className="flex items-center gap-2">
      <Activity className="h-4 w-4 text-gray-400" />
      <h3>Recent Activity</h3>
    </div>
    <Link href="/audit" className="text-xs text-brand-600 hover:underline">View all</Link>
  </div>
  {activityLogs.length === 0 ? (
    <p className="px-4 py-6 text-sm text-gray-400">No stock movements yet.</p>
  ) : (
    <div className="divide-y divide-gray-50">
      {activityLogs.map(log => (
        <div key={log.id} className="flex items-center gap-3 px-4 py-2.5">
          <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-bold tracking-wide', LOG_BADGE[log.log_type] ?? 'bg-gray-100 text-gray-500')}>
            {log.log_type}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm text-gray-900 truncate">
              {log.batch?.product?.name ?? '—'}
              <span className="ml-1 text-xs text-gray-400 font-mono">{log.batch?.batch_number}</span>
            </p>
            {log.reason && <p className="text-xs text-gray-400 truncate">{log.reason}</p>}
          </div>
          <div className="text-right shrink-0">
            <p className={cn('text-sm font-semibold tabular-nums', Number(log.qty_change) < 0 ? 'text-red-600' : 'text-green-600')}>
              {Number(log.qty_change) > 0 ? '+' : ''}{Number(log.qty_change).toFixed(1)}
            </p>
            <p className="text-[10px] text-gray-400">{formatDateTime(log.created_at)}</p>
          </div>
        </div>
      ))}
    </div>
  )}
</div>
```
Import `Activity` from lucide-react and `formatDateTime` from `@/lib/utils`.

---

## P11-3 · Supplier Statement of Account

Mirrors the Customer Statement pattern (Phase 10, P10-2) but shows Purchase Orders.

### New file: `frontend/app/(dashboard)/suppliers/[id]/page.tsx`

Server component using `async params`:
```typescript
export default async function SupplierStatementPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()

  // Fetch supplier
  const { data: supplier } = await supabase
    .from('suppliers').select('*').eq('id', id).single()
  if (!supplier) notFound()

  // Fetch POs (non-cancelled, newest first)
  const { data: pos } = await supabase
    .from('purchase_orders')
    .select('id, po_number, order_date, expected_date, status, total_amount, currency_code')
    .eq('supplier_id', id)
    .not('status', 'eq', 'cancelled')
    .order('order_date', { ascending: false })

  const poList = pos ?? []
  // Compute received (status=received) vs outstanding (status in ordered/partial)
  const totalOrdered    = poList.reduce((s, p) => s + Number(p.total_amount ?? 0), 0)
  const totalReceived   = poList.filter(p => p.status === 'received').reduce((s, p) => s + Number(p.total_amount ?? 0), 0)
  const totalOutstanding = totalOrdered - totalReceived
```

**UI sections**:
- Breadcrumb: Suppliers / {supplier.name} / Statement
- 4 KPI cards: Total Ordered | Total Received | Outstanding | PO Count
- PO history table: PO # | Order Date | Expected Date | Amount | Status badge
- "Print" button (reuse `PrintButton` component from `/components/customers/PrintButton.tsx`)

**Status badge colors**:
```typescript
const PO_BADGE: Record<string, string> = {
  draft:    'text-gray-600 bg-gray-100',
  ordered:  'text-blue-700 bg-blue-50',
  partial:  'text-amber-700 bg-amber-50',
  received: 'text-green-700 bg-green-50',
}
```

### Modify: `frontend/components/suppliers/SuppliersPage.tsx`

1. Add `Link` from `next/link` and `FileText` from lucide-react imports.
2. In the actions cell for each supplier row, add a statement icon link:
```tsx
<Link href={`/suppliers/${s.id}`} className="text-gray-400 hover:text-brand-600 transition-colors" title="View statement">
  <FileText className="h-4 w-4" />
</Link>
```
Place it before the Edit button.

---

## P11-1 · Team Management

### P11-1a · Backend: add role-change endpoint

**File**: `backend/app/routers/organizations.py`

Add a Pydantic model and endpoint after `invite_by_email`:
```python
class UpdateMemberRoleRequest(BaseModel):
    role: str  # 'admin' | 'member'

@router.patch("/me/members/{target_user_id}")
async def update_member_role(
    target_user_id: str,
    body:    UpdateMemberRoleRequest,
    org_id:  str = Depends(get_current_org_id),
    user_id: str = Depends(get_current_user_id),
):
    """Change a member's role. Only owners can do this. Cannot change an owner's role."""
    if body.role not in ("admin", "member"):
        raise HTTPException(400, "Role must be 'admin' or 'member'")

    supabase = get_supabase()

    # Verify caller is owner
    role_check = (
        supabase.table("org_members").select("role")
        .eq("org_id", org_id).eq("user_id", user_id).eq("role", "owner").execute()
    )
    if not role_check.data:
        raise HTTPException(403, "Only owners can change member roles")

    # Cannot demote another owner
    target = supabase.table("org_members").select("role") \
        .eq("org_id", org_id).eq("user_id", target_user_id).single().execute()
    if not target.data:
        raise HTTPException(404, "Member not found")
    if target.data["role"] == "owner":
        raise HTTPException(400, "Cannot change an owner's role")

    supabase.table("org_members").update({"role": body.role}) \
        .eq("org_id", org_id).eq("user_id", target_user_id).execute()
    return {"ok": True, "role": body.role}
```

### P11-1b · Frontend: `/settings/team/page.tsx`

Client component. On mount: fetch `GET ${BACKEND_URL}/api/organizations/me/members`.

**State**: `members`, `loading`, `inviteEmail`, `inviteRole` (`'admin'|'member'`), `inviting`, `removing` (Set of user_ids)

**Members table** columns: Avatar initial | Email | Role badge | Joined | Actions
- Role badge: owner=purple, admin=brand, member=gray
- Actions (owner only): Role dropdown (admin/member) + Save button | Remove button
  - Own row: no actions (cannot remove/demote self)

**Invite form** (owners only):
```
[email input] [Role: Admin / Member select] [Invite button]
```
Calls: `POST ${BACKEND_URL}/api/organizations/me/invite-by-email`
- On success: `toast.success('Invite sent')` + refetch members list

**Remove** calls `DELETE ${BACKEND_URL}/api/organizations/me/members/${user_id}`

**Role badge style**:
```typescript
const ROLE_BADGE: Record<string, string> = {
  owner:  'bg-purple-100 text-purple-700',
  admin:  'bg-brand-100 text-brand-700',
  member: 'bg-gray-100 text-gray-600',
}
```

### P11-1c · Modify `/settings/page.tsx`

Add a "Team" card (with `Users` icon) in the settings grid linking to `/settings/team`.

---

## P11-2 · Global Cmd+K Search

### P11-2a · New file: `frontend/components/layout/GlobalSearch.tsx`

Client component. Props: none (reads data via Supabase browser client on open).

**State**: `open` (boolean), `query` (string), `results` (grouped hits), `loading`

**Keyboard listener** (registered in the component, not in DashboardShell):
```typescript
useEffect(() => {
  function onKey(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault()
      setOpen(prev => !prev)
    }
    if (e.key === 'Escape') setOpen(false)
  }
  window.addEventListener('keydown', onKey)
  return () => window.removeEventListener('keydown', onKey)
}, [])
```

**Search logic** — triggered on every `query` change (debounced 200ms):
```typescript
// Run 3 parallel queries:
const [custRes, invRes, prodRes] = await Promise.all([
  supabase.from('customers').select('id, name, customer_code').ilike('name', `%${q}%`).limit(4),
  supabase.from('invoices').select('id, invoice_number, customer:customers(name)').ilike('invoice_number', `%${q}%`).limit(4),
  supabase.from('products').select('id, name, unit_of_measure').ilike('name', `%${q}%`).limit(4),
])
```

**UI**: Fixed overlay (bg-black/50), centered white card (max-w-lg):
- Search input at top (auto-focused on open)
- Grouped results sections: "Customers" | "Invoices" | "Products"
- Each result is a `<Link>` that closes the modal and navigates
- Empty state: "No results for "{query}""
- Footer hint: `Esc to close · ↑↓ to navigate · Enter to open`

**Keyboard navigation**: `ArrowUp`/`ArrowDown` cycles through results; `Enter` follows focused link.

### P11-2b · Modify `frontend/components/layout/DashboardShell.tsx`

Import and render `<GlobalSearch />` inside the shell (it manages its own open/close state):
```tsx
import GlobalSearch from './GlobalSearch'
// Inside the return:
<GlobalSearch />
```

### P11-2c · Modify `frontend/components/layout/MobileTopBar.tsx`

Add a search icon button (triggers Cmd+K equivalent on mobile):
```tsx
<button
  aria-label="Search"
  onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))}
  className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
>
  <Search className="h-5 w-5" />
</button>
```
(Dispatching a synthetic keyboard event is simpler than prop-drilling an open callback.)

---

## Execution Order (Phase 11)

1. **P11-4** — dashboard/page.tsx only, no new files
2. **P11-3** — new `/suppliers/[id]/page.tsx` + small edit to `SuppliersPage.tsx`
3. **P11-1a** — backend `organizations.py` (1 endpoint addition)
4. **P11-1b+c** — new `/settings/team/page.tsx` + settings/page.tsx link
5. **P11-2a+b+c** — `GlobalSearch.tsx` + `DashboardShell.tsx` + `MobileTopBar.tsx`

---

## Verification Checklist (Phase 11)
- [ ] Dashboard: Recent Activity card shows last 8 inventory_logs with correct type badge + sign on qty_change
- [ ] Dashboard: "View all" link goes to /audit
- [ ] Supplier Statement: `/suppliers/{id}` loads correct PO list; KPI cards match sum of PO amounts
- [ ] Supplier Statement: cancelled POs excluded; status badge colors correct
- [ ] Suppliers list: FileText icon appears per row; click navigates to statement page
- [ ] Team page: `/settings/team` lists all org members with email + role badge
- [ ] Team page: owner can invite by email → success toast → member appears in list
- [ ] Team page: owner can change member role admin↔member → role badge updates immediately
- [ ] Team page: owner can remove member → row disappears
- [ ] Team page: own row has no action buttons (cannot self-remove or self-demote)
- [ ] Team page: member (not owner) sees list only — no invite form, no action buttons
- [ ] Global search: Cmd+K opens modal; Escape closes; clicking a result navigates
- [ ] Global search: typing "INV" returns matching invoice numbers
- [ ] Global search: empty query shows prompt, not results
- [ ] Mobile: search icon in MobileTopBar opens global search modal
