import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '@/types/supabase-generated'  // generated via `supabase gen types`

/**
 * Browser-side Supabase client.
 * Use inside Client Components ('use client').
 */
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )
}
