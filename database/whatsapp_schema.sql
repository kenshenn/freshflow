-- FreshFlow — WhatsApp Business Cloud API schema
-- Run in Supabase SQL editor AFTER multitenancy.sql

-- ── Per-org WhatsApp Business credentials ─────────────────────────────────
CREATE TABLE IF NOT EXISTS whatsapp_config (
  org_id               UUID PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  access_token         TEXT NOT NULL,
  phone_number_id      TEXT NOT NULL,
  business_account_id  TEXT,
  webhook_verify_token TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
  is_active            BOOLEAN NOT NULL DEFAULT true,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE whatsapp_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY wa_config_org ON whatsapp_config FOR ALL TO authenticated
  USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());

-- ── Outbound message log ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id      UUID REFERENCES invoices(id) ON DELETE SET NULL,
  customer_id     UUID REFERENCES customers(id) ON DELETE SET NULL,
  phone_to        TEXT NOT NULL,
  template_name   TEXT NOT NULL,
  message_sid     TEXT,
  status          TEXT NOT NULL DEFAULT 'sent'
                  CHECK (status IN ('sent','delivered','read','failed')),
  error_message   TEXT,
  sent_by         UUID REFERENCES auth.users(id),
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wa_messages_invoice  ON whatsapp_messages(invoice_id);
CREATE INDEX IF NOT EXISTS idx_wa_messages_customer ON whatsapp_messages(customer_id);
CREATE INDEX IF NOT EXISTS idx_wa_messages_org      ON whatsapp_messages(org_id);

ALTER TABLE whatsapp_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY wa_messages_org ON whatsapp_messages FOR ALL TO authenticated
  USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());
