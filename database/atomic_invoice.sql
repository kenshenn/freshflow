-- FreshFlow — Atomic Invoice Creation Function
-- Run in Supabase SQL editor BEFORE deploying the updated invoices.py
--
-- Atomically:
--   1. Inserts the invoice record
--   2. Inserts all line items
--   3. Deducts stock from stock_batches (with check for sufficient qty)
--   4. Inserts inventory_logs OUT entries
-- If any step fails the entire transaction is rolled back.

CREATE OR REPLACE FUNCTION create_invoice_atomic(
  p_org_id     UUID,
  p_created_by UUID,
  p_invoice    JSONB,
  p_lines      JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_invoice_id UUID;
  v_line       JSONB;
  v_batch_id   UUID;
BEGIN
  -- Insert invoice
  INSERT INTO invoices (
    invoice_number, customer_id, org_id, invoice_date, due_date,
    subtotal, discount_amount, total_excl_tax, tax_amount, total_incl_tax,
    currency_code, exchange_rate, notes, status, lhdn_status, created_by
  ) VALUES (
    p_invoice->>'invoice_number',
    (p_invoice->>'customer_id')::UUID,
    p_org_id,
    (p_invoice->>'invoice_date')::DATE,
    (p_invoice->>'due_date')::DATE,
    (p_invoice->>'subtotal')::DECIMAL,
    (p_invoice->>'discount_amount')::DECIMAL,
    (p_invoice->>'total_excl_tax')::DECIMAL,
    (p_invoice->>'tax_amount')::DECIMAL,
    (p_invoice->>'total_incl_tax')::DECIMAL,
    COALESCE(p_invoice->>'currency_code', 'MYR'),
    COALESCE((p_invoice->>'exchange_rate')::DECIMAL, 1.0),
    p_invoice->>'notes',
    COALESCE(p_invoice->>'status', 'draft'),
    'draft',
    p_created_by
  )
  RETURNING id INTO v_invoice_id;

  -- Insert each line item + deduct stock atomically
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    INSERT INTO invoice_line_items (
      invoice_id, org_id, product_id, batch_id,
      description, quantity, unit_price,
      discount_pct, discount_amount,
      subtotal, sst_applicable, sst_rate, sst_amount, line_total
    ) VALUES (
      v_invoice_id, p_org_id,
      (v_line->>'product_id')::UUID,
      NULLIF(v_line->>'batch_id', '')::UUID,
      v_line->>'description',
      (v_line->>'quantity')::DECIMAL,
      (v_line->>'unit_price')::DECIMAL,
      COALESCE((v_line->>'discount_pct')::DECIMAL, 0),
      COALESCE((v_line->>'discount_amount')::DECIMAL, 0),
      (v_line->>'line_total_excl')::DECIMAL,
      (v_line->>'sst_applicable')::BOOLEAN,
      (v_line->>'sst_rate')::DECIMAL,
      (v_line->>'sst_amount')::DECIMAL,
      (v_line->>'line_total_incl')::DECIMAL
    );

    v_batch_id := NULLIF(v_line->>'batch_id', '')::UUID;
    IF v_batch_id IS NOT NULL THEN
      UPDATE stock_batches
      SET
        current_qty = current_qty - (v_line->>'quantity')::DECIMAL,
        status = CASE
          WHEN current_qty - (v_line->>'quantity')::DECIMAL <= 0 THEN 'depleted'
          ELSE status END,
        updated_at = NOW()
      WHERE id = v_batch_id
        AND org_id = p_org_id
        AND current_qty >= (v_line->>'quantity')::DECIMAL;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Insufficient stock in batch %', v_batch_id
          USING ERRCODE = 'P0001';
      END IF;

      INSERT INTO inventory_logs (batch_id, org_id, log_type, qty_change, reason)
      VALUES (
        v_batch_id, p_org_id, 'OUT',
        -(v_line->>'quantity')::DECIMAL,
        'Invoice ' || (p_invoice->>'invoice_number')
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object('invoice_id', v_invoice_id);
END;
$$;
