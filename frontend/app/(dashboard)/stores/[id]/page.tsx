import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import StoreDetail from '@/components/stores/StoreDetail'
import type { Store, StoreSession } from '@/types/database'

export const metadata: Metadata = { title: 'Store Detail' }

export default async function StoreDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()

  const [{ data: store }, { data: sessions }] = await Promise.all([
    supabase
      .from('stores')
      .select('*, warehouse:warehouses(id, name, type)')
      .eq('id', id)
      .single(),
    supabase
      .from('store_sessions')
      .select('*')
      .eq('store_id', id)
      .order('session_date', { ascending: false })
      .limit(100),
  ])

  if (!store) notFound()

  return (
    <StoreDetail
      store={store as unknown as Store}
      initialSessions={(sessions as unknown as StoreSession[]) ?? []}
    />
  )
}
