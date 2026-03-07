-- ── FreshFlow: Price History Schema ───────────────────────────────────────────
-- Auto-populated by triggers on stock_batches and invoice_line_items.
-- Run in Supabase SQL editor.
-- Creates: price_history

-- ── 1. Table ────────────────────────────────────────────────────────────────
CREATE TABLE price_history (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id       UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    product_id   UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    price_type   VARCHAR(10) NOT NULL CHECK (price_type IN ('buy', 'sell')),
    price        DECIMAL(10,4) NOT NULL CHECK (price > 0),
    quantity     DECIMAL(10,3),
    source       VARCHAR(30) NOT NULL
                   CHECK (source IN ('batch', 'invoice', 'manual')),
    reference_id UUID,
    recorded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 2. Indexes ──────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_price_history_org        ON price_history(org_id);
CREATE INDEX IF NOT EXISTS idx_price_history_product    ON price_history(product_id);
CREATE INDEX IF NOT EXISTS idx_price_history_type_date  ON price_history(product_id, price_type, recorded_at DESC);

-- ── 3. Row Level Security ───────────────────────────────────────────────────
ALTER TABLE price_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY org_isolation ON price_history FOR ALL TO authenticated
    USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());

-- ── 4. Trigger: auto-record buy price when a stock batch is created ──────────
CREATE OR REPLACE FUNCTION _record_batch_buy_price()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
    IF NEW.unit_cost IS NOT NULL AND NEW.unit_cost > 0 THEN
        INSERT INTO price_history(org_id, product_id, price_type, price, quantity, source, reference_id, recorded_at)
        VALUES (NEW.org_id, NEW.product_id, 'buy', NEW.unit_cost, NEW.initial_qty, 'batch', NEW.id, COALESCE(NEW.stocking_date::TIMESTAMPTZ, NOW()));
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_batch_buy_price
    AFTER INSERT ON stock_batches
    FOR EACH ROW EXECUTE FUNCTION _record_batch_buy_price();

-- ── 5. Trigger: auto-record sell price when an invoice line is created ───────
CREATE OR REPLACE FUNCTION _record_invoice_sell_price()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
    IF NEW.unit_price IS NOT NULL AND NEW.unit_price > 0 AND NEW.product_id IS NOT NULL THEN
        INSERT INTO price_history(org_id, product_id, price_type, price, quantity, source, reference_id, recorded_at)
        VALUES (NEW.org_id, NEW.product_id, 'sell', NEW.unit_price, NEW.quantity, 'invoice', NEW.id, NOW());
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_invoice_sell_price
    AFTER INSERT ON invoice_line_items
    FOR EACH ROW EXECUTE FUNCTION _record_invoice_sell_price();
