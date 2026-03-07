-- ── FreshFlow: Batch Markdown Price ───────────────────────────────────────────
-- Adds markdown_price to stock_batches for clearance pricing.
-- Run in Supabase SQL editor.

ALTER TABLE stock_batches
    ADD COLUMN IF NOT EXISTS markdown_price DECIMAL(10,4);
