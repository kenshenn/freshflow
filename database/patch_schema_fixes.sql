-- ══════════════════════════════════════════════════════════════════════════
-- FreshFlow IMS — Schema Patch
-- Run this if you already ran schema.sql + stores_schema.sql + multitenancy.sql
-- and need to apply the fixes without re-running everything from scratch.
-- ══════════════════════════════════════════════════════════════════════════


-- ── Fix 1: Drop the stale "auth_full_access" policies left behind by the
-- original schema.sql (multitenancy.sql only dropped "auth_all", not this).
-- These were preventing org isolation from working correctly on the 9 core tables.

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'warehouses','suppliers','products','stock_batches','inventory_logs',
    'customers','invoices','invoice_line_items','ai_insights'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS auth_full_access ON %I', tbl);
  END LOOP;
END
$$;


-- ── Fix 2: Add shrinkage_tolerance_pct to stores (was missing from stores_schema.sql)

ALTER TABLE stores
  ADD COLUMN IF NOT EXISTS shrinkage_tolerance_pct DECIMAL(5,2) NOT NULL DEFAULT 5.00;

COMMENT ON COLUMN stores.shrinkage_tolerance_pct IS
  '% of qty_brought allowed as unaccounted loss before a shrinkage warning is raised';


-- ── Fix 3: Add discount columns to store_session_items (were missing from stores_schema.sql)

ALTER TABLE store_session_items
  ADD COLUMN IF NOT EXISTS discount_pct    DECIMAL(5,2)  NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN store_session_items.discount_pct    IS 'Percentage discount applied at reconciliation';
COMMENT ON COLUMN store_session_items.discount_amount IS 'Fixed RM discount applied at reconciliation';


-- ── Fix 4: Recreate all three views to include org_id ─────────────────────
-- fefo_stock_view, spoilage_risk_summary, inventory_summary were defined before
-- multitenancy.sql added org_id to the underlying tables. The backend filters
-- these views by org_id, which failed with "column does not exist".

CREATE OR REPLACE VIEW fefo_stock_view AS
SELECT
    sb.id              AS batch_id,
    sb.batch_number,
    sb.org_id,
    p.id               AS product_id,
    p.sku,
    p.name             AS product_name,
    p.unit_of_measure,
    w.name             AS warehouse_name,
    sb.current_qty,
    sb.current_weight,
    sb.stocking_date,
    sb.expiry_date,
    sb.status,
    CASE
        WHEN sb.expiry_date IS NULL                                          THEN 'no_expiry'
        WHEN sb.expiry_date <  CURRENT_DATE                                  THEN 'expired'
        WHEN sb.expiry_date <= CURRENT_DATE + INTERVAL '3 days'              THEN 'critical'
        WHEN sb.expiry_date <= CURRENT_DATE + INTERVAL '7 days'              THEN 'warning'
        ELSE 'good'
    END                AS freshness_status,
    (sb.expiry_date - CURRENT_DATE) AS days_until_expiry
FROM stock_batches sb
JOIN      products   p ON sb.product_id   = p.id
LEFT JOIN warehouses w ON sb.warehouse_id = w.id
WHERE sb.status = 'active'
ORDER BY sb.expiry_date ASC NULLS LAST, sb.stocking_date ASC;

CREATE OR REPLACE VIEW spoilage_risk_summary AS
SELECT
    p.org_id,
    p.id           AS product_id,
    p.name         AS product_name,
    p.category,
    COUNT(sb.id)   AS batch_count,
    COALESCE(SUM(CASE WHEN sb.expiry_date <= CURRENT_DATE + INTERVAL '3 days'  THEN sb.current_qty END), 0) AS critical_qty,
    COALESCE(SUM(CASE WHEN sb.expiry_date  > CURRENT_DATE + INTERVAL '3 days'
                       AND sb.expiry_date <= CURRENT_DATE + INTERVAL '7 days'  THEN sb.current_qty END), 0) AS warning_qty,
    COALESCE(SUM(sb.current_qty), 0) AS total_qty,
    MIN(sb.expiry_date) AS nearest_expiry
FROM products p
JOIN stock_batches sb ON p.id = sb.product_id AND sb.status = 'active'
GROUP BY p.org_id, p.id, p.name, p.category
HAVING SUM(CASE WHEN sb.expiry_date <= CURRENT_DATE + INTERVAL '7 days' THEN sb.current_qty ELSE 0 END) > 0;

CREATE OR REPLACE VIEW inventory_summary AS
SELECT
    p.org_id,
    p.id               AS product_id,
    p.sku,
    p.name,
    p.category,
    p.unit_of_measure,
    p.min_stock_alert,
    COALESCE(SUM(sb.current_qty),    0) AS total_qty,
    COALESCE(SUM(sb.current_weight), 0) AS total_weight_kg,
    COUNT(sb.id)                        AS active_batches,
    MIN(sb.expiry_date)                 AS nearest_expiry
FROM products p
LEFT JOIN stock_batches sb ON p.id = sb.product_id AND sb.status = 'active'
WHERE p.is_active = TRUE
GROUP BY p.org_id, p.id, p.sku, p.name, p.category, p.unit_of_measure, p.min_stock_alert;
