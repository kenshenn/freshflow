-- ── FreshFlow: Credit Applications Schema ─────────────────────────────────────
-- Records each application of a credit note balance against an invoice.
-- Run in Supabase SQL editor after credit_notes.sql.

CREATE TABLE credit_applications (
    id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id            UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    credit_note_id    UUID NOT NULL REFERENCES credit_notes(id) ON DELETE CASCADE,
    invoice_id        UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    amount            DECIMAL(12,2) NOT NULL CHECK (amount > 0),
    applied_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    applied_by        UUID REFERENCES auth.users(id),
    notes             TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(credit_note_id, invoice_id)   -- one application per CN+invoice pair
);

CREATE INDEX IF NOT EXISTS idx_credit_apps_org       ON credit_applications(org_id);
CREATE INDEX IF NOT EXISTS idx_credit_apps_cn        ON credit_applications(credit_note_id);
CREATE INDEX IF NOT EXISTS idx_credit_apps_invoice   ON credit_applications(invoice_id);

ALTER TABLE credit_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON credit_applications FOR ALL TO authenticated
    USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());
