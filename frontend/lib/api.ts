/**
 * FreshFlow — Backend API helpers
 *
 * Centralises the backend URL and provides `getAuthHeaders()` which
 * attaches the caller's Supabase JWT so the FastAPI backend can
 * resolve the org_id via its `get_current_org_id` dependency.
 */

import { createClient } from '@/lib/supabase/client'

export const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:8000'

/**
 * Returns headers ready to pass to `fetch()` against the FastAPI backend.
 * Includes `Content-Type: application/json` and a valid `Authorization: Bearer <token>`.
 */
export async function getAuthHeaders(): Promise<HeadersInit> {
  const supabase = createClient()
  const { data: { session } } = await supabase.auth.getSession()
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${session?.access_token ?? ''}`,
  }
}
