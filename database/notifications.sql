-- ── Notifications ────────────────────────────────────────────────────────────
-- Run in Supabase SQL editor after schema.sql + multitenancy.sql

CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id      UUID         NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  type        VARCHAR(50)  NOT NULL,    -- 'low_stock' | 'expiring_batch' | 'overdue_invoice'
  severity    VARCHAR(20)  NOT NULL DEFAULT 'info'
              CHECK (severity IN ('info', 'warning', 'critical')),
  title       VARCHAR(200) NOT NULL,
  message     TEXT,
  link        VARCHAR(300),            -- e.g. '/inventory', '/invoices/...'
  is_read     BOOLEAN      NOT NULL DEFAULT FALSE,
  related_id  UUID,                    -- batch_id, invoice_id, or product_id
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  -- Dedup key: same type + related_id can only appear once per day
  UNIQUE(org_id, type, related_id)     -- upsert on conflict to update created_at
);

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON notifications
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE INDEX IF NOT EXISTS idx_notifications_org_read
  ON notifications(org_id, is_read, created_at DESC);
