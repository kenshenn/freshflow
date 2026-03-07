-- ── FreshFlow: Invoice Templates Schema ───────────────────────────────────────
-- Recurring invoice patterns for quick re-use.
-- Run in Supabase SQL editor.

-- ── 1. Invoice Templates ──────────────────────────────────────────────────────
CREATE TABLE invoice_templates (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name            VARCHAR(100) NOT NULL,
    customer_id     UUID REFERENCES customers(id) ON DELETE SET NULL,
    currency_code   VARCHAR(3) NOT NULL DEFAULT 'MYR',
    notes           TEXT,
    -- Snapshot of line items as JSONB array.
    -- Each element: { product_id, description, quantity, unit_of_measure,
    --                 unit_price, discount_pct, sst_applicable, sst_rate,
    --                 msic_code, classification_code }
    line_items      JSONB NOT NULL DEFAULT '[]',
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_by      UUID REFERENCES auth.users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(org_id, name)
);

-- ── 2. Indexes ─────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_invoice_templates_org      ON invoice_templates(org_id);
CREATE INDEX IF NOT EXISTS idx_invoice_templates_customer ON invoice_templates(customer_id);

-- ── 3. Row Level Security ──────────────────────────────────────────────────────
ALTER TABLE invoice_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON invoice_templates FOR ALL TO authenticated
    USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());

-- ── 4. Auto-update updated_at ──────────────────────────────────────────────────
CREATE TRIGGER trg_invoice_templates_upd
    BEFORE UPDATE ON invoice_templates
    FOR EACH ROW EXECUTE FUNCTION _set_updated_at();
