-- ── FreshFlow: Credit Notes Schema ────────────────────────────────────────
-- Run in Supabase SQL editor.
-- Creates: credit_notes, credit_note_lines
-- Required for LHDN MyInvois document type "02" (credit note / reversal).

-- ── 1. Credit Notes ───────────────────────────────────────────────────────
CREATE TABLE credit_notes (
    id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id                UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    credit_note_number    VARCHAR(50) NOT NULL,
    original_invoice_id   UUID NOT NULL REFERENCES invoices(id),
    customer_id           UUID NOT NULL REFERENCES customers(id),
    issue_date            DATE NOT NULL DEFAULT CURRENT_DATE,
    reason                TEXT NOT NULL,

    subtotal              DECIMAL(12,2) NOT NULL DEFAULT 0,
    tax_amount            DECIMAL(12,2) NOT NULL DEFAULT 0,
    total_amount          DECIMAL(12,2) NOT NULL DEFAULT 0,

    -- LHDN tracking
    lhdn_status           VARCHAR(20) NOT NULL DEFAULT 'draft'
                            CHECK (lhdn_status IN ('draft','pending','submitted','validated','rejected')),
    lhdn_uuid             VARCHAR(100),
    lhdn_uin              VARCHAR(100),
    json_payload          JSONB,

    status                VARCHAR(20) NOT NULL DEFAULT 'draft'
                            CHECK (status IN ('draft','issued','applied')),

    created_by            UUID REFERENCES auth.users(id),
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(org_id, credit_note_number)
);

-- ── 2. Credit Note Lines ──────────────────────────────────────────────────
CREATE TABLE credit_note_lines (
    id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    credit_note_id    UUID NOT NULL REFERENCES credit_notes(id) ON DELETE CASCADE,
    org_id            UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    original_line_id  UUID REFERENCES invoice_line_items(id),
    product_id        UUID NOT NULL REFERENCES products(id),
    batch_id          UUID REFERENCES stock_batches(id),
    description       VARCHAR(500) NOT NULL,
    quantity          DECIMAL(10,3) NOT NULL CHECK (quantity > 0),
    unit_price        DECIMAL(10,4) NOT NULL,
    subtotal          DECIMAL(12,2) NOT NULL,
    line_total        DECIMAL(12,2) NOT NULL,
    return_to_stock   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 3. Indexes ─────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_credit_notes_org      ON credit_notes(org_id);
CREATE INDEX IF NOT EXISTS idx_credit_notes_invoice  ON credit_notes(original_invoice_id);
CREATE INDEX IF NOT EXISTS idx_cn_lines_cn           ON credit_note_lines(credit_note_id);
CREATE INDEX IF NOT EXISTS idx_cn_lines_org          ON credit_note_lines(org_id);

-- ── 4. Row Level Security ──────────────────────────────────────────────────
ALTER TABLE credit_notes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_note_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON credit_notes FOR ALL TO authenticated
    USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON credit_note_lines FOR ALL TO authenticated
    USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());

-- ── 5. Auto-update updated_at ──────────────────────────────────────────────
CREATE TRIGGER trg_credit_notes_upd
    BEFORE UPDATE ON credit_notes
    FOR EACH ROW EXECUTE FUNCTION _set_updated_at();
