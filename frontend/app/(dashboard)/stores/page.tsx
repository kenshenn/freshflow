import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import StoreList from '@/components/stores/StoreList'
import type { Store, StoreSession } from '@/types/database'

export const metadata: Metadata = { title: 'Stores' }

export default async function StoresPage() {
  const supabase = await createClient()

  // Current month bounds
  const now       = new Date()
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`

  const [{ data: stores }, { data: sessions }] = await Promise.all([
    supabase
      .from('stores')
      .select('*, warehouse:warehouses(id, name, type)')
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('store_sessions')
      .select('id, store_id, status, total_revenue, session_date')
      .gte('session_date', monthStart),
  ])

  return (
    <StoreList
      initialStores={(stores as unknown as Store[]) ?? []}
      initialSessions={(sessions as unknown as Pick<StoreSession, 'id' | 'store_id' | 'status' | 'total_revenue' | 'session_date'>[]) ?? []}
    />
  )
}
