-- ── Delivery Notes ──────────────────────────────────────────────────────────
-- Run in Supabase SQL editor after schema.sql + multitenancy.sql

CREATE TABLE IF NOT EXISTS delivery_notes (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id         UUID         NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  dn_number      VARCHAR(50)  NOT NULL,
  invoice_id     UUID         REFERENCES invoices(id) ON DELETE SET NULL,
  customer_id    UUID         NOT NULL REFERENCES customers(id),
  warehouse_id   UUID         REFERENCES warehouses(id),
  delivery_date  DATE         NOT NULL DEFAULT CURRENT_DATE,
  status         VARCHAR(20)  NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft','dispatched','delivered','returned')),
  driver_name    VARCHAR(100),
  vehicle_number VARCHAR(30),
  notes          TEXT,
  created_by     UUID         REFERENCES auth.users(id),
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE(org_id, dn_number)
);

CREATE TABLE IF NOT EXISTS delivery_note_lines (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  delivery_note_id UUID         NOT NULL REFERENCES delivery_notes(id) ON DELETE CASCADE,
  org_id           UUID         NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_line_id  UUID         REFERENCES invoice_line_items(id) ON DELETE SET NULL,
  product_id       UUID         NOT NULL REFERENCES products(id),
  batch_id         UUID         REFERENCES stock_batches(id),
  description      VARCHAR(500) NOT NULL,
  quantity         DECIMAL(10,3) NOT NULL CHECK (quantity > 0),
  unit_of_measure  VARCHAR(20)  NOT NULL DEFAULT 'KG',
  sort_order       SMALLINT     NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- RLS
ALTER TABLE delivery_notes      ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_note_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON delivery_notes
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON delivery_note_lines
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

-- Indexes
CREATE INDEX IF NOT EXISTS idx_delivery_notes_org     ON delivery_notes(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_delivery_notes_invoice ON delivery_notes(invoice_id);
CREATE INDEX IF NOT EXISTS idx_dn_lines_dn            ON delivery_note_lines(delivery_note_id);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION set_delivery_note_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_delivery_notes_updated_at ON delivery_notes;
CREATE TRIGGER trg_delivery_notes_updated_at
  BEFORE UPDATE ON delivery_notes
  FOR EACH ROW EXECUTE FUNCTION set_delivery_note_updated_at();
