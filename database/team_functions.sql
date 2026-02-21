-- FreshFlow — Team / member helper SQL functions
-- Run this in the Supabase SQL editor once.

-- ── 1. Look up a Supabase auth user by email ─────────────────────────────────
-- Used by the invite-by-email backend endpoint.
-- SECURITY DEFINER so it can access auth.users.
CREATE OR REPLACE FUNCTION public.get_user_id_by_email(p_email TEXT)
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = auth, public
AS $$
  SELECT id FROM auth.users WHERE email = p_email LIMIT 1;
$$;

-- ── 2. Get emails for a list of user IDs ─────────────────────────────────────
-- Used by list_members endpoint to enrich member records with emails.
CREATE OR REPLACE FUNCTION public.get_users_emails(p_user_ids UUID[])
RETURNS TABLE(id UUID, email TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = auth, public
AS $$
  SELECT id, email::TEXT FROM auth.users WHERE id = ANY(p_user_ids);
$$;
