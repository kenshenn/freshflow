-- ── FreshFlow: Customer Portal Tokens Schema ──────────────────────────────────
-- One-time or time-limited tokens for read-only customer self-service portal.
-- Run in Supabase SQL editor.

-- ── 1. Customer Portal Tokens ──────────────────────────────────────────────────
CREATE TABLE customer_portal_tokens (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id        UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    customer_id   UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    token         VARCHAR(64) NOT NULL UNIQUE,   -- secrets.token_urlsafe(32) hex
    expires_at    TIMESTAMPTZ NOT NULL,           -- typically NOW() + 30 days
    created_by    UUID REFERENCES auth.users(id),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_accessed TIMESTAMPTZ                     -- updated on each portal view
);

-- ── 2. Indexes ─────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_portal_tokens_org      ON customer_portal_tokens(org_id);
CREATE INDEX IF NOT EXISTS idx_portal_tokens_customer ON customer_portal_tokens(customer_id);
CREATE INDEX IF NOT EXISTS idx_portal_tokens_token    ON customer_portal_tokens(token);

-- ── 3. Row Level Security ───────────────────────────────────────────────────────
ALTER TABLE customer_portal_tokens ENABLE ROW LEVEL SECURITY;

-- Org members can manage tokens for their customers
CREATE POLICY org_isolation ON customer_portal_tokens FOR ALL TO authenticated
    USING (org_id = get_my_org_id()) WITH CHECK (org_id = get_my_org_id());

-- Public (anon) can read a single token row for portal access validation
-- (Backend service-role key bypasses RLS for the public endpoint)
