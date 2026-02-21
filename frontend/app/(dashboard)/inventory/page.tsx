import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import InventoryList from '@/components/inventory/InventoryList'
import type { InventorySummaryRow, FEFOStockRow } from '@/types/database'

export const metadata: Metadata = { title: 'Inventory' }

export default async function InventoryPage() {
  const supabase = await createClient()

  const [{ data: summary }, { data: batches }] = await Promise.all([
    supabase
      .from('inventory_summary')
      .select('*')
      .order('name'),
    supabase
      .from('fefo_stock_view')
      .select('*')
      // FEFO: earliest expiry first; null (no-expiry) pushed to end
      .order('days_until_expiry', { ascending: true, nullsFirst: false }),
  ])

  return (
    <InventoryList
      summary={(summary as InventorySummaryRow[]) ?? []}
      batches={(batches  as FEFOStockRow[])        ?? []}
    />
  )
}
