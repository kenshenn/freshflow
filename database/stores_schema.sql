-- FreshFlow IMS — Stores Feature (B2C Retail)
-- Run this in the Supabase SQL editor after schema.sql

-- Optional retail_price override per product (falls back to standard_price × markup)
ALTER TABLE products ADD COLUMN IF NOT EXISTS retail_price DECIMAL(10,4);

-- ── Stores ────────────────────────────────────────────────────────────────
-- Persistent store entity (night market stall, shopfront, kiosk, pop-up)
CREATE TABLE stores (
    id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name                    VARCHAR(200) NOT NULL,
    type                    VARCHAR(30) NOT NULL
                              CHECK (type IN ('night_market','retail_shop','kiosk','pop_up','other')),
    location                VARCHAR(300),
    warehouse_id            UUID REFERENCES warehouses(id),   -- typically a vehicle warehouse
    retail_markup           DECIMAL(5,4)  NOT NULL DEFAULT 1.3000,   -- 1.30 = 30% over standard_price
    shrinkage_tolerance_pct DECIMAL(5,2)  NOT NULL DEFAULT 5.00,     -- % of qty_brought allowed as unaccounted loss
    is_active               BOOLEAN       NOT NULL DEFAULT TRUE,
    notes                   TEXT,
    created_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ── Store Sessions ────────────────────────────────────────────────────────
-- Individual operating day / shift
CREATE TABLE store_sessions (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    store_id      UUID NOT NULL REFERENCES stores(id),
    session_date  DATE NOT NULL DEFAULT CURRENT_DATE,
    status        VARCHAR(20) NOT NULL DEFAULT 'planned'
                    CHECK (status IN ('planned','active','completed','cancelled')),
    notes         TEXT,
    total_revenue DECIMAL(12,2) NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Store Session Items ───────────────────────────────────────────────────
-- Items brought to a session, with reconciliation columns
CREATE TABLE store_session_items (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id      UUID NOT NULL REFERENCES store_sessions(id) ON DELETE CASCADE,
    batch_id        UUID NOT NULL REFERENCES stock_batches(id),
    product_id      UUID NOT NULL REFERENCES products(id),
    qty_brought     DECIMAL(10,3)  NOT NULL,
    qty_sold        DECIMAL(10,3)  NOT NULL DEFAULT 0,
    qty_returned    DECIMAL(10,3)  NOT NULL DEFAULT 0,
    qty_wasted      DECIMAL(10,3)  NOT NULL DEFAULT 0,
    retail_price    DECIMAL(10,4)  NOT NULL,
    discount_pct    DECIMAL(5,2)   NOT NULL DEFAULT 0,    -- percentage discount applied at reconcile
    discount_amount DECIMAL(12,2)  NOT NULL DEFAULT 0,   -- fixed RM discount applied at reconcile
    created_at      TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

-- ── Indexes ───────────────────────────────────────────────────────────────
CREATE INDEX idx_stores_active           ON stores(is_active);
CREATE INDEX idx_store_sessions_store    ON store_sessions(store_id);
CREATE INDEX idx_store_sessions_date     ON store_sessions(session_date DESC);
CREATE INDEX idx_store_session_items_sid ON store_session_items(session_id);

-- ── Row Level Security ────────────────────────────────────────────────────
ALTER TABLE stores              ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_sessions      ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_session_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth_all" ON stores              FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "auth_all" ON store_sessions      FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "auth_all" ON store_session_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
