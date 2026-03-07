-- =============================================================
-- FreshFlow IMS — Supabase PostgreSQL Schema
-- Malaysian Fresh Produce B2B Wholesale
-- LHDN MyInvois 2026 Compliant
-- =============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================
-- REFERENCE / LOOKUP TABLES
-- =============================================================

CREATE TABLE warehouses (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name           VARCHAR(100) NOT NULL,                        -- e.g. 'Cold Room A', 'Van 1'
    type           VARCHAR(30) NOT NULL CHECK (type IN ('cold_room','dry_storage','vehicle','other')),
    capacity_kg    DECIMAL(10,2),
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE suppliers (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name             VARCHAR(200) NOT NULL,
    tin_number       VARCHAR(20),          -- LHDN Tax Identification Number
    brn_ssm          VARCHAR(20),          -- SSM Business Registration
    sst_registration VARCHAR(30),
    phone            VARCHAR(20),
    email            VARCHAR(200),
    address          TEXT,
    city             VARCHAR(100),
    postcode         VARCHAR(10),
    state            VARCHAR(50),
    country          CHAR(2)  NOT NULL DEFAULT 'MY',
    is_active        BOOLEAN  NOT NULL DEFAULT TRUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================
-- PRODUCTS CATALOGUE
-- =============================================================

CREATE TABLE products (
    id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sku               VARCHAR(50)  UNIQUE NOT NULL,
    name              VARCHAR(200) NOT NULL,
    name_bm           VARCHAR(200),                               -- Bahasa Malaysia name
    category          VARCHAR(100),
    msic_code         CHAR(5)      NOT NULL,                     -- Malaysian Standard Industrial Classification
    unit_of_measure   VARCHAR(20)  NOT NULL CHECK (unit_of_measure IN ('KG','UNIT','CRATE','BOX','BUNDLE')),
    is_sold_by_weight BOOLEAN      NOT NULL DEFAULT FALSE,
    standard_price    DECIMAL(10,4) NOT NULL DEFAULT 0,
    sst_applicable    BOOLEAN      NOT NULL DEFAULT FALSE,
    sst_rate          DECIMAL(5,2) NOT NULL DEFAULT 0.00,        -- e.g. 6.00 = 6 %
    shelf_life_days   INTEGER,
    min_stock_alert   DECIMAL(10,3) NOT NULL DEFAULT 0,
    is_active         BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- =============================================================
-- STOCK MANAGEMENT — FEFO CORE
-- =============================================================

CREATE TABLE stock_batches (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    batch_number     VARCHAR(100) UNIQUE NOT NULL,
    product_id       UUID NOT NULL REFERENCES products(id),
    supplier_id      UUID REFERENCES suppliers(id),
    warehouse_id     UUID REFERENCES warehouses(id),
    initial_qty      DECIMAL(10,3) NOT NULL,
    current_qty      DECIMAL(10,3) NOT NULL,
    weight_at_stocking DECIMAL(10,3),                            -- Total KG when received
    current_weight   DECIMAL(10,3),
    unit_cost        DECIMAL(10,4),                              -- Cost per unit/KG at receipt
    stocking_date    DATE NOT NULL,
    expiry_date      DATE,
    notes            TEXT,
    status           VARCHAR(20) NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active','depleted','expired','wasted','quarantine')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by       UUID REFERENCES auth.users(id)
);

-- Immutable audit trail — never UPDATE or DELETE rows
CREATE TABLE inventory_logs (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    batch_id         UUID NOT NULL REFERENCES stock_batches(id),
    log_type         VARCHAR(20) NOT NULL
                        CHECK (log_type IN ('IN','OUT','ADJUST','WASTE','RETURN','TRANSFER')),
    qty_change       DECIMAL(10,3) NOT NULL,  -- positive=IN/RETURN, negative=OUT/WASTE
    weight_change    DECIMAL(10,3),
    unit_price       DECIMAL(10,4),
    reference_id     UUID,                    -- invoice_id, transfer_id, etc.
    reference_type   VARCHAR(50),             -- 'invoice','transfer','adjustment'
    reason           TEXT,
    from_warehouse_id UUID REFERENCES warehouses(id),
    to_warehouse_id   UUID REFERENCES warehouses(id),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    user_id          UUID REFERENCES auth.users(id)
);

-- =============================================================
-- CUSTOMERS
-- =============================================================

CREATE TABLE customers (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_code    VARCHAR(50) UNIQUE,
    name             VARCHAR(200) NOT NULL,
    tin_number       VARCHAR(20),             -- e.g. C1234567890
    brn_ssm          VARCHAR(20),             -- e.g. 202301234567
    sst_registration VARCHAR(30),
    phone            VARCHAR(20),
    email            VARCHAR(200),
    billing_address  TEXT,
    billing_city     VARCHAR(100),
    billing_postcode VARCHAR(10),
    billing_state    VARCHAR(50),
    billing_country  CHAR(2) NOT NULL DEFAULT 'MY',
    payment_terms_days INTEGER NOT NULL DEFAULT 30,
    credit_limit     DECIMAL(12,2) NOT NULL DEFAULT 0,
    is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================
-- INVOICING — LHDN MyInvois 2026
-- =============================================================

CREATE TABLE invoices (
    id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_number        VARCHAR(50) UNIQUE NOT NULL,
    customer_id           UUID NOT NULL REFERENCES customers(id),
    invoice_date          DATE NOT NULL DEFAULT CURRENT_DATE,
    due_date              DATE,

    -- Financial totals
    subtotal              DECIMAL(12,2) NOT NULL DEFAULT 0,
    discount_amount       DECIMAL(12,2) NOT NULL DEFAULT 0,
    total_excl_tax        DECIMAL(12,2) NOT NULL DEFAULT 0,
    tax_amount            DECIMAL(12,2) NOT NULL DEFAULT 0,
    total_incl_tax        DECIMAL(12,2) NOT NULL DEFAULT 0,

    -- LHDN e-Invoice tracking
    lhdn_status           VARCHAR(20) NOT NULL DEFAULT 'draft'
                            CHECK (lhdn_status IN ('draft','pending','submitted','validated','rejected','cancelled')),
    lhdn_uin              VARCHAR(100),         -- Unique Identifier Number from LHDN
    lhdn_uuid             VARCHAR(100),         -- UUID assigned by MyInvois portal
    lhdn_submission_dt    TIMESTAMPTZ,
    lhdn_validation_dt    TIMESTAMPTZ,
    lhdn_rejection_reason TEXT,
    json_payload          JSONB,                -- Full 55-field compliant payload

    -- Metadata
    currency_code         CHAR(3)  NOT NULL DEFAULT 'MYR',
    exchange_rate         DECIMAL(10,6) NOT NULL DEFAULT 1.000000,
    notes                 TEXT,
    status                VARCHAR(20) NOT NULL DEFAULT 'draft'
                            CHECK (status IN ('draft','issued','paid','overdue','cancelled')),
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by            UUID REFERENCES auth.users(id)
);

CREATE TABLE invoice_line_items (
    id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_id        UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    batch_id          UUID REFERENCES stock_batches(id),          -- FEFO batch fulfilled from
    product_id        UUID NOT NULL REFERENCES products(id),

    description       VARCHAR(500) NOT NULL,
    quantity          DECIMAL(10,3) NOT NULL,
    unit_of_measure   VARCHAR(20)   NOT NULL,
    weight_kg         DECIMAL(10,3),                              -- Weight-priced items

    unit_price        DECIMAL(10,4) NOT NULL,
    subtotal          DECIMAL(12,2) NOT NULL,

    -- Tax
    sst_applicable    BOOLEAN      NOT NULL DEFAULT FALSE,
    sst_rate          DECIMAL(5,2) NOT NULL DEFAULT 0,
    sst_amount        DECIMAL(12,2) NOT NULL DEFAULT 0,

    -- LHDN classification
    msic_code         CHAR(5),
    classification_code VARCHAR(20),                              -- MyInvois item class code
    line_total        DECIMAL(12,2) NOT NULL,

    sort_order        SMALLINT NOT NULL DEFAULT 0,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================
-- AI INSIGHTS
-- =============================================================

CREATE TABLE ai_insights (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    insight_type        VARCHAR(30) NOT NULL
                          CHECK (insight_type IN ('anomaly','restock','spoilage_risk','day_end_report','pricing')),
    related_product_id  UUID REFERENCES products(id),
    related_batch_id    UUID REFERENCES stock_batches(id),
    prompt_used         TEXT,
    ai_response         TEXT NOT NULL,
    severity            VARCHAR(20) CHECK (severity IN ('info','warning','critical')),
    is_actioned         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================
-- INDEXES
-- =============================================================

-- FEFO: fastest path is (product_id, expiry_date ASC) for active batches
CREATE INDEX idx_batches_fefo       ON stock_batches(product_id, expiry_date, stocking_date)
    WHERE status = 'active';
CREATE INDEX idx_batches_expiry     ON stock_batches(expiry_date)
    WHERE status = 'active';
CREATE INDEX idx_batches_warehouse  ON stock_batches(warehouse_id);

CREATE INDEX idx_inv_logs_batch     ON inventory_logs(batch_id);
CREATE INDEX idx_inv_logs_created   ON inventory_logs(created_at DESC);
CREATE INDEX idx_inv_logs_user      ON inventory_logs(user_id);
CREATE INDEX idx_inv_logs_ref       ON inventory_logs(reference_id, reference_type);

CREATE INDEX idx_invoices_customer  ON invoices(customer_id);
CREATE INDEX idx_invoices_lhdn      ON invoices(lhdn_status);
CREATE INDEX idx_invoices_date      ON invoices(invoice_date DESC);

CREATE INDEX idx_line_items_invoice ON invoice_line_items(invoice_id);
CREATE INDEX idx_line_items_batch   ON invoice_line_items(batch_id);

-- =============================================================
-- ROW LEVEL SECURITY
-- =============================================================

ALTER TABLE warehouses         ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers          ENABLE ROW LEVEL SECURITY;
ALTER TABLE products           ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_batches      ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_logs     ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers          ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices           ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_line_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_insights        ENABLE ROW LEVEL SECURITY;

-- Temporary open policy — multitenancy.sql will drop this and replace it
-- with org-scoped "org_isolation" policies. Policy is named "auth_all" so
-- multitenancy.sql's DROP POLICY loop matches correctly.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'warehouses','suppliers','products','stock_batches',
    'inventory_logs','customers','invoices','invoice_line_items','ai_insights'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY "auth_all" ON %I FOR ALL USING (auth.role() = ''authenticated'')', t
    );
  END LOOP;
END $$;

-- =============================================================
-- TRIGGERS — auto-maintain updated_at
-- =============================================================

CREATE OR REPLACE FUNCTION _set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

CREATE TRIGGER trg_products_upd    BEFORE UPDATE ON products        FOR EACH ROW EXECUTE FUNCTION _set_updated_at();
CREATE TRIGGER trg_batches_upd     BEFORE UPDATE ON stock_batches   FOR EACH ROW EXECUTE FUNCTION _set_updated_at();
CREATE TRIGGER trg_customers_upd   BEFORE UPDATE ON customers       FOR EACH ROW EXECUTE FUNCTION _set_updated_at();
CREATE TRIGGER trg_invoices_upd    BEFORE UPDATE ON invoices        FOR EACH ROW EXECUTE FUNCTION _set_updated_at();

-- =============================================================
-- VIEWS
-- =============================================================

-- FEFO ordered availability view
-- NOTE: org_id comes from stock_batches (added by multitenancy.sql).
--       The backend filters .eq("org_id", org_id); the frontend relies on RLS.
CREATE OR REPLACE VIEW fefo_stock_view AS
SELECT
    sb.id              AS batch_id,
    sb.batch_number,
    sb.org_id,
    p.id               AS product_id,
    p.sku,
    p.name             AS product_name,
    p.name_bm          AS product_name_bm,
    p.unit_of_measure,
    w.id               AS warehouse_id,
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

-- Spoilage Risk dashboard widget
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

-- Inventory summary (stock-on-hand per product)
CREATE OR REPLACE VIEW inventory_summary AS
SELECT
    p.org_id,
    p.id               AS product_id,
    p.sku,
    p.name,
    p.name_bm,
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
GROUP BY p.org_id, p.id, p.sku, p.name, p.name_bm, p.category, p.unit_of_measure, p.min_stock_alert;
