-- FreshFlow: Atomic stock transfer between warehouses
-- Run this in Supabase SQL editor before using the transfer endpoint.

-- Patch fefo_stock_view to include warehouse_id (required by the transfer UI).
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
    (sb.expiry_date - CURRENT_DATE) AS days_until_expiry,
    sb.warehouse_id
FROM stock_batches sb
JOIN      products   p ON sb.product_id   = p.id
LEFT JOIN warehouses w ON sb.warehouse_id = w.id
WHERE sb.status = 'active'
ORDER BY sb.expiry_date ASC NULLS LAST, sb.stocking_date ASC;

CREATE OR REPLACE FUNCTION transfer_stock_atomic(
  p_org_id          UUID,
  p_batch_id        UUID,
  p_to_warehouse_id UUID,
  p_qty             DECIMAL,
  p_user_id         UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  v_source       stock_batches%ROWTYPE;
  v_new_batch_id UUID;
BEGIN
  -- Lock and fetch source batch
  SELECT * INTO v_source FROM stock_batches
  WHERE id = p_batch_id AND org_id = p_org_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch not found';
  END IF;
  IF v_source.current_qty < p_qty THEN
    RAISE EXCEPTION 'Insufficient stock: available %, requested %',
      v_source.current_qty, p_qty;
  END IF;

  -- Deduct from source batch
  UPDATE stock_batches
  SET current_qty = current_qty - p_qty,
      status      = CASE WHEN current_qty - p_qty <= 0 THEN 'depleted' ELSE status END,
      updated_at  = NOW()
  WHERE id = p_batch_id;

  -- Create new batch in target warehouse (inherits expiry, product, cost)
  INSERT INTO stock_batches (
    batch_number, product_id, supplier_id, warehouse_id,
    initial_qty, current_qty, unit_cost, stocking_date, expiry_date,
    notes, status, org_id, created_by
  ) VALUES (
    v_source.batch_number || '-XFER-' || to_char(NOW(), 'YYYYMMDD'),
    v_source.product_id, v_source.supplier_id, p_to_warehouse_id,
    p_qty, p_qty, v_source.unit_cost, v_source.stocking_date, v_source.expiry_date,
    'Transferred from batch ' || v_source.batch_number,
    'active', p_org_id, p_user_id
  ) RETURNING id INTO v_new_batch_id;

  -- Log TRANSFER OUT on source
  INSERT INTO inventory_logs (batch_id, org_id, log_type, qty_change, reason)
  VALUES (
    p_batch_id, p_org_id, 'TRANSFER', -p_qty,
    'Transfer to warehouse ' || p_to_warehouse_id::text
  );

  -- Log TRANSFER IN on new batch
  INSERT INTO inventory_logs (batch_id, org_id, log_type, qty_change, reason)
  VALUES (
    v_new_batch_id, p_org_id, 'TRANSFER', p_qty,
    'Received from batch ' || v_source.batch_number
  );

  RETURN jsonb_build_object(
    'new_batch_id',    v_new_batch_id,
    'transferred_qty', p_qty
  );
END;
$$;
