// Auto-generated types mirroring the Supabase PostgreSQL schema.
// Run `npx supabase gen types typescript` to regenerate after schema changes.

export type UnitOfMeasure    = 'KG' | 'UNIT' | 'CRATE' | 'BOX' | 'BUNDLE'
export type DeliveryStatus    = 'draft' | 'dispatched' | 'delivered' | 'returned'
export type NotificationType  = 'low_stock' | 'expiring_batch' | 'overdue_invoice'
export type NotificationSeverity = 'info' | 'warning' | 'critical'
export type WarehouseType  = 'cold_room' | 'dry_storage' | 'vehicle' | 'other'
export type BatchStatus    = 'active' | 'depleted' | 'expired' | 'wasted' | 'quarantine'
export type LogType        = 'IN' | 'OUT' | 'ADJUST' | 'WASTE' | 'RETURN' | 'TRANSFER'
export type LHDNStatus     = 'draft' | 'pending' | 'submitted' | 'validated' | 'rejected' | 'cancelled'
export type InvoiceStatus  = 'draft' | 'issued' | 'paid' | 'overdue' | 'cancelled'
export type InsightType    = 'anomaly' | 'restock' | 'spoilage_risk' | 'day_end_report' | 'pricing'
export type FreshnessStatus = 'good' | 'warning' | 'critical' | 'expired' | 'no_expiry'

export interface Warehouse {
  id:          string
  name:        string
  type:        WarehouseType
  capacity_kg: number | null
  is_active:   boolean
  created_at:  string
}

export interface Supplier {
  id:               string
  name:             string
  tin_number:       string | null
  brn_ssm:          string | null
  sst_registration: string | null
  phone:            string | null
  email:            string | null
  address:          string | null
  city:             string | null
  postcode:         string | null
  state:            string | null
  country:          string
  is_active:        boolean
  created_at:       string
}

export interface ProductCategory {
  id:         string
  name:       string
  color:      string
  sort_order: number
  created_at: string
}

export interface Product {
  id:                string
  sku:               string
  name:              string
  name_bm:           string | null
  category:          string | null
  category_id:       string | null
  msic_code:         string
  unit_of_measure:   UnitOfMeasure
  is_sold_by_weight: boolean
  standard_price:    number
  retail_price?:     number | null
  sst_applicable:    boolean
  sst_rate:          number
  shelf_life_days:   number | null
  min_stock_alert:   number
  is_active:         boolean
  created_at:        string
  updated_at:        string
}

export interface StockBatch {
  id:                  string
  batch_number:        string
  product_id:          string
  supplier_id:         string | null
  warehouse_id:        string | null
  initial_qty:         number
  current_qty:         number
  weight_at_stocking:  number | null
  current_weight:      number | null
  unit_cost:           number | null
  stocking_date:       string       // ISO date
  expiry_date:         string | null
  notes:               string | null
  status:              BatchStatus
  created_at:          string
  updated_at:          string
  created_by:          string | null
  // Joined fields (from views)
  product?:            Product
  supplier?:           Supplier
  warehouse?:          Warehouse
}

export interface InventoryLog {
  id:                string
  batch_id:          string
  log_type:          LogType
  qty_change:        number
  weight_change:     number | null
  unit_price:        number | null
  reference_id:      string | null
  reference_type:    string | null
  reason:            string | null
  from_warehouse_id: string | null
  to_warehouse_id:   string | null
  created_at:        string
  user_id:           string | null
  // Joined
  batch?:            StockBatch
}

export interface Customer {
  id:                  string
  customer_code:       string | null
  name:                string
  tin_number:          string | null
  brn_ssm:             string | null
  sst_registration:    string | null
  phone:               string | null
  email:               string | null
  billing_address:     string | null
  billing_city:        string | null
  billing_postcode:    string | null
  billing_state:       string | null
  billing_country:     string
  payment_terms_days:  number
  credit_limit:        number
  is_active:           boolean
  created_at:          string
  updated_at:          string
}

export interface InvoiceLineItem {
  id:                  string
  invoice_id:          string
  batch_id:            string | null
  product_id:          string
  description:         string
  quantity:            number
  unit_of_measure:     UnitOfMeasure
  weight_kg:           number | null
  unit_price:          number
  discount_pct:        number
  discount_amount:     number
  subtotal:            number
  sst_applicable:      boolean
  sst_rate:            number
  sst_amount:          number
  msic_code:           string | null
  classification_code: string | null
  line_total:          number
  sort_order:          number
  created_at:          string
  // Joined
  product?:            Product
  batch?:              StockBatch
}

export interface Invoice {
  id:                    string
  invoice_number:        string
  customer_id:           string
  invoice_date:          string
  due_date:              string | null
  subtotal:              number
  discount_amount:       number
  total_excl_tax:        number
  tax_amount:            number
  total_incl_tax:        number
  lhdn_status:           LHDNStatus
  lhdn_uin:              string | null
  lhdn_uuid:             string | null
  lhdn_submission_dt:    string | null
  lhdn_validation_dt:    string | null
  lhdn_rejection_reason: string | null
  json_payload:          LHDNPayload | null
  currency_code:         string
  exchange_rate:         number
  notes:                 string | null
  status:                InvoiceStatus
  created_at:            string
  updated_at:            string
  created_by:            string | null
  // Joined
  customer?:             Customer
  line_items?:           InvoiceLineItem[]
}

export interface LHDNPayload {
  [key: string]: unknown  // Typed fully in types/lhdn.ts
}

// View types
export interface FEFOStockRow {
  batch_id:          string
  batch_number:      string
  product_id:        string
  sku:               string
  product_name:      string
  product_name_bm:   string | null
  unit_of_measure:   UnitOfMeasure
  warehouse_id:      string | null
  warehouse_name:    string | null
  current_qty:       number
  current_weight:    number | null
  stocking_date:     string
  expiry_date:       string | null
  status:            BatchStatus
  freshness_status:  FreshnessStatus
  days_until_expiry: number | null
}

export interface SpoilageRiskRow {
  product_id:      string
  product_name:    string
  category:        string | null
  batch_count:     number
  critical_qty:    number
  warning_qty:     number
  total_qty:       number
  nearest_expiry:  string | null
}

export type InsightSeverity = 'info' | 'warning' | 'critical'

export interface AIInsight {
  id:                 string
  insight_type:       InsightType
  ai_response:        string
  severity:           InsightSeverity
  is_actioned:        boolean
  created_at:         string
  prompt_used:        string | null
  related_product_id: string | null
  related_batch_id:   string | null
}

// ── Stores (B2C Retail) ───────────────────────────────────────────────────
export type StoreType          = 'night_market' | 'retail_shop' | 'kiosk' | 'pop_up' | 'other'
export type StoreSessionStatus = 'planned' | 'active' | 'completed' | 'cancelled'

export interface Store {
  id:                      string
  name:                    string
  type:                    StoreType
  location:                string | null
  warehouse_id:            string | null
  retail_markup:           number
  shrinkage_tolerance_pct: number
  is_active:               boolean
  notes:                   string | null
  created_at:              string
  warehouse?:              Warehouse
}

export interface StoreSession {
  id:            string
  store_id:      string
  session_date:  string
  status:        StoreSessionStatus
  notes:         string | null
  total_revenue: number
  created_at:    string
  updated_at:    string
  store?:        Store
  items?:        StoreSessionItem[]
}

export interface StoreSessionItem {
  id:              string
  session_id:      string
  batch_id:        string
  product_id:      string
  qty_brought:     number
  qty_sold:        number
  qty_returned:    number
  qty_wasted:      number
  retail_price:    number
  discount_pct:    number
  discount_amount: number
  created_at:      string
  batch?:          StockBatch
  product?:        Product
}

// ── Multi-tenancy ──────────────────────────────────────────────────────────

export type OrgPlan    = 'starter' | 'pro' | 'enterprise'
export type MemberRole = 'owner' | 'admin' | 'member'

export interface Organization {
  id:          string
  name:        string
  slug:        string
  tin_number:  string | null
  brn_ssm:     string | null
  sst_reg:     string | null
  msic_code:   string
  phone:       string | null
  email:       string | null
  address:     string | null
  city:        string | null
  postcode:    string | null
  state:       string | null
  country:     string
  plan:        OrgPlan
  is_active:   boolean
  created_at:  string
  updated_at:  string
}

export interface OrgMember {
  id:          string
  org_id:      string
  user_id:     string
  role:        MemberRole
  invited_by:  string | null
  joined_at:   string
  org?:        Organization
}

export interface DeliveryNoteLine {
  id:               string
  delivery_note_id: string
  invoice_line_id:  string | null
  product_id:       string
  batch_id:         string | null
  description:      string
  quantity:         number
  unit_of_measure:  string
  sort_order:       number
  product?: { name: string; sku: string; unit_of_measure: string }
}

export interface DeliveryNote {
  id:             string
  dn_number:      string
  invoice_id:     string | null
  customer_id:    string
  warehouse_id:   string | null
  delivery_date:  string
  status:         DeliveryStatus
  driver_name:    string | null
  vehicle_number: string | null
  notes:          string | null
  created_at:     string
  updated_at:     string
  customer?:      { name: string; phone?: string | null; email?: string | null; billing_address?: string | null; billing_city?: string | null; billing_postcode?: string | null; billing_state?: string | null }
  warehouse?:     { name: string }
  invoice?:       { invoice_number: string } | null
  lines?:         DeliveryNoteLine[]
}

export interface Notification {
  id:         string
  type:       NotificationType
  severity:   NotificationSeverity
  title:      string
  message:    string | null
  link:       string | null
  is_read:    boolean
  related_id: string | null
  created_at: string
}

export type CreditNoteStatus = 'draft' | 'issued' | 'applied'

export interface CreditNoteLine {
  id:               string
  credit_note_id:   string
  original_line_id: string | null
  product_id:       string
  batch_id:         string | null
  description:      string
  quantity:         number
  unit_price:       number
  subtotal:         number
  line_total:       number
  return_to_stock:  boolean
  product?:         { name: string; sku: string; unit_of_measure: string }
}

export interface CreditNote {
  id:                  string
  credit_note_number:  string
  original_invoice_id: string
  customer_id:         string
  issue_date:          string
  reason:              string
  subtotal:            number
  tax_amount:          number
  total_amount:        number
  status:              CreditNoteStatus
  lhdn_status:         LHDNStatus
  lhdn_uuid:           string | null
  lhdn_uin:            string | null
  created_at:          string
  updated_at:          string
  original_invoice?:   { invoice_number: string; lhdn_uuid?: string | null }
  customer?:           { name: string }
  lines?:              CreditNoteLine[]
}

export interface InventorySummaryRow {
  product_id:      string
  sku:             string
  name:            string
  name_bm:         string | null
  category:        string | null
  unit_of_measure: UnitOfMeasure
  min_stock_alert: number
  total_qty:       number
  total_weight_kg: number
  active_batches:  number
  nearest_expiry:  string | null
}
