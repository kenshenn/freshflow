-- =============================================================
-- FreshFlow IMS — Seed Data (Development / Demo)
-- =============================================================

-- Warehouses
INSERT INTO warehouses (id, name, type, capacity_kg) VALUES
  ('11111111-0000-0000-0000-000000000001', 'Cold Room A',     'cold_room',    5000),
  ('11111111-0000-0000-0000-000000000002', 'Main Warehouse',  'dry_storage',  20000),
  ('11111111-0000-0000-0000-000000000003', 'Van 1',           'vehicle',      800);

-- Suppliers
INSERT INTO suppliers (id, name, tin_number, brn_ssm, phone, city, state) VALUES
  ('22222222-0000-0000-0000-000000000001', 'Buah-Buahan Segar Sdn Bhd', 'C1234567890', '202301000001', '+60123456789', 'Kuala Lumpur', '14'),
  ('22222222-0000-0000-0000-000000000002', 'Pasar Borong Selayang',      'C9876543210', '202301000002', '+60198765432', 'Selayang',     '10');

-- Products
-- MSIC 46310: Wholesale of fruit and vegetables
INSERT INTO products (id, sku, name, name_bm, category, msic_code, unit_of_measure, is_sold_by_weight, standard_price, sst_applicable, sst_rate, shelf_life_days, min_stock_alert) VALUES
  ('33333333-0000-0000-0000-000000000001', 'FRU-DUR-001', 'Durian Musang King', 'Durian Musang King', 'Fruits',      '46310', 'KG',    TRUE,  45.00, FALSE, 0,   7,  50),
  ('33333333-0000-0000-0000-000000000002', 'FRU-MNG-001', 'Mango Harum Manis',  'Mangga Harum Manis', 'Fruits',      '46310', 'KG',    TRUE,  8.50,  FALSE, 0,   14, 100),
  ('33333333-0000-0000-0000-000000000003', 'VEG-KAI-001', 'Kai Lan',            'Kailan',             'Vegetables',  '46310', 'KG',    TRUE,  4.20,  FALSE, 0,   5,  80),
  ('33333333-0000-0000-0000-000000000004', 'VEG-CAB-001', 'Chinese Cabbage',    'Kobis Cina',         'Vegetables',  '46310', 'KG',    TRUE,  2.80,  FALSE, 0,   7,  200),
  ('33333333-0000-0000-0000-000000000005', 'FRU-WML-001', 'Watermelon',         'Tembikai',           'Fruits',      '46310', 'UNIT',  FALSE, 12.00, FALSE, 0,   14, 30);

-- Customers
INSERT INTO customers (id, customer_code, name, tin_number, brn_ssm, phone, email, billing_city, billing_postcode, billing_state) VALUES
  ('44444444-0000-0000-0000-000000000001', 'CUST-001', 'Restoran Nasi Lemak Antarabangsa', 'C2345678901', '202201000001', '+60112345678', 'restaurant@example.com', 'Kuala Lumpur', '50480', '14'),
  ('44444444-0000-0000-0000-000000000002', 'CUST-002', 'Fresh Mart Puchong',                'C3456789012', '202201000002', '+60123456780', 'freshmart@example.com',  'Puchong',      '47100', '10'),
  ('44444444-0000-0000-0000-000000000003', 'CUST-003', 'Hotel Bintang Lima Sdn Bhd',        'C4567890123', '202201000003', '+60198765431', 'hotel@example.com',      'Kuala Lumpur', '50088', '14');

-- Stock Batches (some nearing expiry for spoilage chart demo)
INSERT INTO stock_batches (id, batch_number, product_id, supplier_id, warehouse_id, initial_qty, current_qty, weight_at_stocking, current_weight, unit_cost, stocking_date, expiry_date, status) VALUES
  ('55555555-0000-0000-0000-000000000001', 'BATCH-2025-DUR-001', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 200, 120, 200, 120, 32.00, CURRENT_DATE - 5, CURRENT_DATE + 2,  'active'),  -- CRITICAL
  ('55555555-0000-0000-0000-000000000002', 'BATCH-2025-DUR-002', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 300, 300, 300, 300, 30.00, CURRENT_DATE - 1, CURRENT_DATE + 6,  'active'),  -- WARNING
  ('55555555-0000-0000-0000-000000000003', 'BATCH-2025-MNG-001', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 500, 480, 500, 480, 6.00,  CURRENT_DATE - 3, CURRENT_DATE + 11, 'active'),  -- GOOD
  ('55555555-0000-0000-0000-000000000004', 'BATCH-2025-KAI-001', '33333333-0000-0000-0000-000000000003', '22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 150, 80,  150, 80,  2.80,  CURRENT_DATE - 4, CURRENT_DATE + 1,  'active'),  -- CRITICAL
  ('55555555-0000-0000-0000-000000000005', 'BATCH-2025-CAB-001', '33333333-0000-0000-0000-000000000004', '22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000002', 400, 350, 400, 350, 1.80,  CURRENT_DATE - 2, CURRENT_DATE + 5,  'active');  -- WARNING

-- Inventory Logs
INSERT INTO inventory_logs (batch_id, log_type, qty_change, weight_change, reason) VALUES
  ('55555555-0000-0000-0000-000000000001', 'IN',     200,   200,  'Initial stock receipt'),
  ('55555555-0000-0000-0000-000000000001', 'OUT',    -80,   -80,  'Sold to CUST-001'),
  ('55555555-0000-0000-0000-000000000002', 'IN',     300,   300,  'Initial stock receipt'),
  ('55555555-0000-0000-0000-000000000003', 'IN',     500,   500,  'Initial stock receipt'),
  ('55555555-0000-0000-0000-000000000003', 'OUT',    -20,   -20,  'Sold to CUST-002'),
  ('55555555-0000-0000-0000-000000000004', 'IN',     150,   150,  'Initial stock receipt'),
  ('55555555-0000-0000-0000-000000000004', 'OUT',    -70,   -70,  'Sold to CUST-003'),
  ('55555555-0000-0000-0000-000000000005', 'IN',     400,   400,  'Initial stock receipt'),
  ('55555555-0000-0000-0000-000000000005', 'OUT',    -50,   -50,  'Sold to CUST-002');
