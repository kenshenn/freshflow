import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import PlanSession from '@/components/stores/PlanSession'
import type { Store, FEFOStockRow, Product } from '@/types/database'

export const metadata: Metadata = { title: 'Plan Session' }

export default async function PlanSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()

  const [{ data: store }, { data: fefoRows }, { data: products }] = await Promise.all([
    supabase
      .from('stores')
      .select('*, warehouse:warehouses(id, name, type)')
      .eq('id', id)
      .single(),
    supabase
      .from('fefo_stock_view')
      .select('*')
      .in('freshness_status', ['critical', 'warning', 'good'])
      .gt('current_qty', 0)
      .order('days_until_expiry', { ascending: true, nullsFirst: false })
      .limit(30),
    supabase
      .from('products')
      .select('id, name, standard_price, retail_price, unit_of_measure')
      .eq('is_active', true),
  ])

  if (!store) notFound()

  return (
    <PlanSession
      store={store as unknown as Store}
      fefoRows={(fefoRows as unknown as FEFOStockRow[]) ?? []}
      products={(products as unknown as Pick<Product, 'id' | 'name' | 'standard_price' | 'retail_price' | 'unit_of_measure'>[]) ?? []}
    />
  )
}
