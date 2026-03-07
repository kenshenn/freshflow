-- FreshFlow — Payments Table
-- Run in Supabase SQL editor after atomic_invoice.sql
--
-- Tracks partial and full payments against invoices.
-- Automatically used by the backend to transition invoice status to 'paid'
-- when cumulative payments >= total_incl_tax.

CREATE TABLE payments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id       UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  payment_date     DATE NOT NULL DEFAULT CURRENT_DATE,
  amount           DECIMAL(14,2) NOT NULL CHECK (amount > 0),
  payment_method   VARCHAR(30) NOT NULL DEFAULT 'bank_transfer'
                   CHECK (payment_method IN ('bank_transfer','cash','cheque','e_wallet','other')),
  reference_number VARCHAR(100),
  notes            TEXT,
  created_by       UUID REFERENCES auth.users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payments_invoice ON payments(invoice_id);
CREATE INDEX idx_payments_org     ON payments(org_id);

ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON payments FOR ALL TO authenticated
  USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());
