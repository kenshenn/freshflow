-- ══════════════════════════════════════════════════════════════════════════
-- FreshFlow IMS — Multi-Tenancy Migration
-- Run AFTER schema.sql in Supabase SQL Editor
-- Adds: organizations, org_members, get_my_org_id(), org_id on all tables,
--       rewrites all RLS policies to be org-scoped.
-- ══════════════════════════════════════════════════════════════════════════


-- ── 1. Organizations table ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS organizations (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT        NOT NULL,
  slug         TEXT        UNIQUE NOT NULL,  -- URL-safe identifier
  tin_number   TEXT,                         -- LHDN Supplier TIN
  brn_ssm      TEXT,                         -- SSM Registration No.
  sst_reg      TEXT,                         -- SST Registration No.
  msic_code    TEXT        NOT NULL DEFAULT '46310',
  phone        TEXT,
  email        TEXT,
  address      TEXT,
  city         TEXT,
  postcode     TEXT,
  state        TEXT,
  country      TEXT        NOT NULL DEFAULT 'MY',
  plan         TEXT        NOT NULL DEFAULT 'starter'
                           CHECK (plan IN ('starter', 'pro', 'enterprise')),
  is_active    BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ── 2. Org members table ─────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS org_members (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       UUID        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id      UUID        NOT NULL REFERENCES auth.users(id)    ON DELETE CASCADE,
  role         TEXT        NOT NULL DEFAULT 'member'
                           CHECK (role IN ('owner', 'admin', 'member')),
  invited_by   UUID        REFERENCES auth.users(id),
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(org_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_members_user_id ON org_members(user_id);
CREATE INDEX IF NOT EXISTS idx_org_members_org_id  ON org_members(org_id);


-- ── 3. Helper: resolve the calling user's org_id ─────────────────────────
-- SECURITY DEFINER bypasses RLS when reading org_members,
-- preventing infinite recursion in RLS policies.

CREATE OR REPLACE FUNCTION get_my_org_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT org_id
  FROM   org_members
  WHERE  user_id = auth.uid()
  ORDER  BY joined_at ASC
  LIMIT  1
$$;


-- ── 4. Add org_id column to every tenant-scoped table ────────────────────

ALTER TABLE warehouses          ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE suppliers           ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE products            ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE stock_batches       ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE inventory_logs      ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE customers           ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE invoices            ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE invoice_line_items  ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE ai_insights         ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE stores              ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE store_sessions      ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE store_session_items ADD COLUMN IF NOT EXISTS org_id UUID REFERENCES organizations(id) ON DELETE CASCADE;


-- ── 5. Performance indexes on org_id ─────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_warehouses_org_id          ON warehouses(org_id);
CREATE INDEX IF NOT EXISTS idx_suppliers_org_id           ON suppliers(org_id);
CREATE INDEX IF NOT EXISTS idx_products_org_id            ON products(org_id);
CREATE INDEX IF NOT EXISTS idx_stock_batches_org_id       ON stock_batches(org_id);
CREATE INDEX IF NOT EXISTS idx_inventory_logs_org_id      ON inventory_logs(org_id);
CREATE INDEX IF NOT EXISTS idx_customers_org_id           ON customers(org_id);
CREATE INDEX IF NOT EXISTS idx_invoices_org_id            ON invoices(org_id);
CREATE INDEX IF NOT EXISTS idx_invoice_line_items_org_id  ON invoice_line_items(org_id);
CREATE INDEX IF NOT EXISTS idx_ai_insights_org_id         ON ai_insights(org_id);
CREATE INDEX IF NOT EXISTS idx_stores_org_id              ON stores(org_id);
CREATE INDEX IF NOT EXISTS idx_store_sessions_org_id      ON store_sessions(org_id);
CREATE INDEX IF NOT EXISTS idx_store_session_items_org_id ON store_session_items(org_id);


-- ── 6. Enable RLS on the two new tables ──────────────────────────────────

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE org_members   ENABLE ROW LEVEL SECURITY;


-- ── 7. Drop old "allow all authenticated" policies ────────────────────────
-- Drops both "auth_all" (stores_schema.sql) and "auth_full_access"
-- (old schema.sql name — kept for backward compatibility with earlier runs).

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'warehouses','suppliers','products','stock_batches','inventory_logs',
    'customers','invoices','invoice_line_items','ai_insights',
    'stores','store_sessions','store_session_items'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS auth_all ON %I', tbl);
    EXECUTE format('DROP POLICY IF EXISTS auth_full_access ON %I', tbl);
  END LOOP;
END
$$;


-- ── 8. Org-scoped RLS policies for every tenant table ────────────────────
-- One policy per table: authenticated users only see their own org's rows.

CREATE POLICY org_isolation ON warehouses
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON suppliers
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON products
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON stock_batches
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON inventory_logs
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON customers
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON invoices
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON invoice_line_items
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON ai_insights
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON stores
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON store_sessions
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

CREATE POLICY org_isolation ON store_session_items
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());


-- ── 9. Organizations RLS ─────────────────────────────────────────────────

-- Members see only their own org
CREATE POLICY "members view own org" ON organizations
  FOR SELECT TO authenticated
  USING (id = get_my_org_id());

-- Owners and admins can update their org
CREATE POLICY "admins update org" ON organizations
  FOR UPDATE TO authenticated
  USING (
    id IN (
      SELECT org_id FROM org_members
      WHERE  user_id = auth.uid()
      AND    role IN ('owner', 'admin')
    )
  );


-- ── 10. Org members RLS ──────────────────────────────────────────────────

-- Any member (or the user themselves) can view membership rows
CREATE POLICY "view org members" ON org_members
  FOR SELECT TO authenticated
  USING (org_id = get_my_org_id() OR user_id = auth.uid());

-- Owners can add, update, or remove members in their org
CREATE POLICY "owners manage members" ON org_members
  FOR ALL TO authenticated
  USING (
    org_id IN (
      SELECT org_id FROM org_members m
      WHERE  m.user_id = auth.uid() AND m.role = 'owner'
    )
  )
  WITH CHECK (
    org_id IN (
      SELECT org_id FROM org_members m
      WHERE  m.user_id = auth.uid() AND m.role = 'owner'
    )
  );


-- ── 11. Trigger: keep updated_at fresh on organizations ─────────────────

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER organizations_updated_at
  BEFORE UPDATE ON organizations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
