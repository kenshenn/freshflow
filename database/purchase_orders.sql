-- ── FreshFlow: Purchase Orders Schema ──────────────────────────────────────
-- Run in Supabase SQL editor.
-- Creates: purchase_orders, po_line_items
-- Extends: stock_batches (adds po_id, po_line_id FK columns)

-- ── 1. Purchase Orders ─────────────────────────────────────────────────────
CREATE TABLE purchase_orders (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    po_number       VARCHAR(50) NOT NULL,
    supplier_id     UUID NOT NULL REFERENCES suppliers(id),
    warehouse_id    UUID REFERENCES warehouses(id),
    order_date      DATE NOT NULL DEFAULT CURRENT_DATE,
    expected_date   DATE,
    status          VARCHAR(20) NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft','sent','partial','received','cancelled')),
    notes           TEXT,
    total_amount    DECIMAL(12,2) NOT NULL DEFAULT 0,
    created_by      UUID REFERENCES auth.users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(org_id, po_number)
);

-- ── 2. PO Line Items ───────────────────────────────────────────────────────
CREATE TABLE po_line_items (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    po_id           UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    product_id      UUID NOT NULL REFERENCES products(id),
    ordered_qty     DECIMAL(10,3) NOT NULL CHECK (ordered_qty > 0),
    received_qty    DECIMAL(10,3) NOT NULL DEFAULT 0,
    unit_cost       DECIMAL(10,4),
    line_total      DECIMAL(12,2) NOT NULL DEFAULT 0,
    sort_order      SMALLINT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 3. Extend stock_batches with PO linkage ───────────────────────────────
ALTER TABLE stock_batches
    ADD COLUMN IF NOT EXISTS po_id      UUID REFERENCES purchase_orders(id),
    ADD COLUMN IF NOT EXISTS po_line_id UUID REFERENCES po_line_items(id);

-- ── 4. Indexes ─────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_purchase_orders_org      ON purchase_orders(org_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier ON purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_status   ON purchase_orders(status);
CREATE INDEX IF NOT EXISTS idx_po_lines_po              ON po_line_items(po_id);
CREATE INDEX IF NOT EXISTS idx_po_lines_org             ON po_line_items(org_id);
CREATE INDEX IF NOT EXISTS idx_stock_batches_po         ON stock_batches(po_id);

-- ── 5. Row Level Security ──────────────────────────────────────────────────
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE po_line_items   ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON purchase_orders FOR ALL TO authenticated
    USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON po_line_items FOR ALL TO authenticated
    USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());

-- ── 6. Auto-update updated_at ──────────────────────────────────────────────
CREATE TRIGGER trg_purchase_orders_upd
    BEFORE UPDATE ON purchase_orders
    FOR EACH ROW EXECUTE FUNCTION _set_updated_at();
