-- ── FreshFlow: Supplier Payments Schema ───────────────────────────────────────
-- Records payments made to suppliers against purchase orders.
-- Run in Supabase SQL editor.

CREATE TABLE supplier_payments (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id           UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    supplier_id      UUID NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
    po_id            UUID REFERENCES purchase_orders(id),
    amount           DECIMAL(12,2) NOT NULL CHECK (amount > 0),
    payment_date     DATE NOT NULL DEFAULT CURRENT_DATE,
    payment_method   VARCHAR(50) NOT NULL DEFAULT 'bank_transfer'
                       CHECK (payment_method IN ('cash','bank_transfer','cheque','online')),
    reference_number VARCHAR(100),
    notes            TEXT,
    created_by       UUID REFERENCES auth.users(id),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_supplier_payments_org      ON supplier_payments(org_id);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_supplier ON supplier_payments(supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_po       ON supplier_payments(po_id);

ALTER TABLE supplier_payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON supplier_payments FOR ALL TO authenticated
    USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());

-- Add payment terms and credit limit to suppliers if not already present
ALTER TABLE suppliers
    ADD COLUMN IF NOT EXISTS payment_terms_days INTEGER NOT NULL DEFAULT 30,
    ADD COLUMN IF NOT EXISTS credit_limit       DECIMAL(12,2) NOT NULL DEFAULT 0;
