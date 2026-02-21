import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import ReconcileSession from '@/components/stores/ReconcileSession'
import type { Store, StoreSession, StoreSessionItem } from '@/types/database'

export const metadata: Metadata = { title: 'Session' }

export default async function SessionPage({
  params,
}: {
  params: Promise<{ id: string; sid: string }>
}) {
  const { id, sid } = await params
  const supabase    = await createClient()

  const [{ data: store }, { data: session }, { data: items }] = await Promise.all([
    supabase
      .from('stores')
      .select('*')
      .eq('id', id)
      .single(),
    supabase
      .from('store_sessions')
      .select('*')
      .eq('id', sid)
      .single(),
    supabase
      .from('store_session_items')
      .select(`
        *,
        product:products(id, name, unit_of_measure, standard_price),
        batch:stock_batches(id, batch_number)
      `)
      .eq('session_id', sid)
      .order('created_at'),
  ])

  if (!store || !session) notFound()

  return (
    <ReconcileSession
      store={store as unknown as Store}
      session={session as unknown as StoreSession}
      initialItems={(items as unknown as StoreSessionItem[]) ?? []}
    />
  )
}
