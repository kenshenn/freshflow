-- ── Product Categories ─────────────────────────────────────────────────────
-- Run this in Supabase SQL editor after schema.sql + multitenancy.sql

CREATE TABLE IF NOT EXISTS product_categories (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id     UUID         NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name       VARCHAR(100) NOT NULL,
  color      VARCHAR(20)  NOT NULL DEFAULT 'gray',
  sort_order SMALLINT     NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE(org_id, name)
);

-- Add category_id FK to products (nullable, SET NULL on category delete)
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES product_categories(id) ON DELETE SET NULL;

-- RLS
ALTER TABLE product_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON product_categories
  FOR ALL TO authenticated
  USING  (org_id = get_my_org_id())
  WITH CHECK (org_id = get_my_org_id());

-- Index for fast per-org listing
CREATE INDEX IF NOT EXISTS idx_product_categories_org ON product_categories(org_id, sort_order);
