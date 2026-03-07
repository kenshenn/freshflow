-- FreshFlow — Per-line discount columns for invoice_line_items
-- Run this in Supabase SQL editor BEFORE deploying the updated invoices.py and CreateInvoiceForm.

ALTER TABLE invoice_line_items
  ADD COLUMN IF NOT EXISTS discount_pct    DECIMAL(5,2)  NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0;
