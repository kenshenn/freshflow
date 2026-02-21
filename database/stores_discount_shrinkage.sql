-- FreshFlow IMS — Stores: Discount & Shrinkage Tolerance Migration
-- Run in Supabase SQL editor AFTER stores_schema.sql

-- ── store_session_items: discount fields ──────────────────────────────────
-- Either field can be used; both default to 0 (no discount).
-- Effective price = (retail_price - discount_amount) * (1 - discount_pct / 100)
ALTER TABLE store_session_items
    ADD COLUMN IF NOT EXISTS discount_pct    DECIMAL(5,2)  NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS discount_amount DECIMAL(10,4) NOT NULL DEFAULT 0;

-- Guard: discount_pct must be 0–100, discount_amount must be non-negative
ALTER TABLE store_session_items
    ADD CONSTRAINT chk_discount_pct    CHECK (discount_pct    BETWEEN 0 AND 100),
    ADD CONSTRAINT chk_discount_amount CHECK (discount_amount >= 0);

-- ── stores: shrinkage tolerance ───────────────────────────────────────────
-- Natural weight loss (evaporation, drip) up to this % of qty_brought
-- is silently auto-logged as WASTE.  Beyond this % a warning is returned.
ALTER TABLE stores
    ADD COLUMN IF NOT EXISTS shrinkage_tolerance_pct DECIMAL(5,2) NOT NULL DEFAULT 3.00;

ALTER TABLE stores
    ADD CONSTRAINT chk_shrinkage_pct CHECK (shrinkage_tolerance_pct BETWEEN 0 AND 50);
