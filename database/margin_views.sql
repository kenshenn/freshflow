-- ── FreshFlow MarginLens: Profit Analytics Views ──────────────────────────
-- Run in Supabase SQL editor AFTER line_item_discount.sql has been run.
-- These views respect RLS automatically (security_invoker by default).

-- ── 1. Product margin aggregation ─────────────────────────────────────────
CREATE OR REPLACE VIEW product_margin_view AS
SELECT
  ili.org_id,
  p.id                                                        AS product_id,
  p.name                                                      AS product_name,
  p.unit_of_measure,
  COUNT(DISTINCT ili.id)::INT                                 AS invoice_count,
  SUM(ili.quantity)                                           AS total_qty_sold,
  SUM(ili.subtotal)                                           AS total_revenue,
  SUM(ili.quantity * COALESCE(sb.unit_cost, 0))               AS total_cogs,
  SUM(COALESCE(ili.discount_amount, 0))                       AS total_discounts,
  SUM(ili.subtotal)
    - SUM(ili.quantity * COALESCE(sb.unit_cost, 0))           AS gross_profit,
  CASE
    WHEN SUM(ili.subtotal) > 0 THEN
      ROUND(((SUM(ili.subtotal)
        - SUM(ili.quantity * COALESCE(sb.unit_cost, 0)))
        / SUM(ili.subtotal) * 100)::NUMERIC, 2)
    ELSE 0
  END                                                         AS margin_pct
FROM invoice_line_items ili
JOIN products       p   ON ili.product_id  = p.id
JOIN invoices       inv ON ili.invoice_id  = inv.id
LEFT JOIN stock_batches sb ON ili.batch_id = sb.id
WHERE inv.status NOT IN ('draft', 'cancelled')
GROUP BY ili.org_id, p.id, p.name, p.unit_of_measure;

-- ── 2. Customer profitability aggregation ─────────────────────────────────
CREATE OR REPLACE VIEW customer_profitability_view AS
SELECT
  inv.org_id,
  c.id                                                        AS customer_id,
  c.name                                                      AS customer_name,
  c.payment_terms_days,
  COUNT(DISTINCT inv.id)::INT                                 AS invoice_count,
  SUM(inv.total_excl_tax)                                     AS total_revenue,
  COALESCE(SUM(ili.quantity * COALESCE(sb.unit_cost, 0)), 0)  AS total_cogs,
  SUM(inv.total_excl_tax)
    - COALESCE(SUM(ili.quantity * COALESCE(sb.unit_cost, 0)), 0) AS gross_profit,
  CASE
    WHEN SUM(inv.total_excl_tax) > 0 THEN
      ROUND(((SUM(inv.total_excl_tax)
        - COALESCE(SUM(ili.quantity * COALESCE(sb.unit_cost, 0)), 0))
        / SUM(inv.total_excl_tax) * 100)::NUMERIC, 2)
    ELSE 0
  END                                                         AS margin_pct
FROM invoices inv
JOIN customers c ON inv.customer_id = c.id
LEFT JOIN invoice_line_items ili ON ili.invoice_id  = inv.id
LEFT JOIN stock_batches      sb  ON ili.batch_id    = sb.id
WHERE inv.status NOT IN ('draft', 'cancelled')
GROUP BY inv.org_id, c.id, c.name, c.payment_terms_days;

-- ── 3. Spoilage cost per product ──────────────────────────────────────────
CREATE OR REPLACE VIEW spoilage_cost_view AS
SELECT
  il.org_id,
  p.id                                                        AS product_id,
  p.name                                                      AS product_name,
  SUM(ABS(il.qty_change))                                     AS total_wasted_qty,
  SUM(ABS(il.qty_change) * COALESCE(sb.unit_cost, 0))        AS total_spoilage_cost,
  COUNT(*)::INT                                               AS waste_events
FROM inventory_logs il
JOIN stock_batches sb ON il.batch_id   = sb.id
JOIN products      p  ON sb.product_id = p.id
WHERE il.log_type = 'WASTE'
GROUP BY il.org_id, p.id, p.name;
