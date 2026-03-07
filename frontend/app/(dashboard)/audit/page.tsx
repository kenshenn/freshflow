import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { History } from 'lucide-react'
import AuditTable from '@/components/reports/AuditTable'

export const metadata: Metadata = { title: 'Audit Trail' }

interface SearchParams { product?: string; type?: string }

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const supabase = await createClient()
  const sp = await searchParams

  let query = supabase
    .from('inventory_logs')
    .select(`
      *,
      batch:stock_batches(
        batch_number,
        product:products(sku, name)
      )
    `)
    .order('created_at', { ascending: false })
    .limit(100)

  if (sp.type) query = query.eq('log_type', sp.type)

  if (sp.product?.trim()) {
    const term = sp.product.trim()

    const { data: matchedProducts } = await supabase
      .from('products')
      .select('id')
      .or(`sku.ilike.%${term}%,name.ilike.%${term}%`)

    const productIds = matchedProducts?.map(p => p.id) ?? []

    let batchOr = `batch_number.ilike.%${term}%`
    if (productIds.length > 0) batchOr += `,product_id.in.(${productIds.join(',')})`

    const { data: matchedBatches } = await supabase
      .from('stock_batches')
      .select('id')
      .or(batchOr)

    const batchIds = matchedBatches?.map(b => b.id) ?? []

    query = batchIds.length > 0
      ? query.in('batch_id', batchIds)
      : query.eq('batch_id', '00000000-0000-0000-0000-000000000000')
  }

  const { data: logs } = await query

  const LOG_TYPES = ['IN', 'OUT', 'ADJUST', 'WASTE', 'RETURN', 'TRANSFER']

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-brand-50 p-3">
          <History className="h-6 w-6 text-brand-600" />
        </div>
        <div>
          <h1>Audit Trail</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Immutable inventory movement log. Every entry is permanent.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="card px-5 py-4">
        <form className="flex flex-wrap gap-3">
          <div className="flex-1 min-w-48">
            <label className="label text-xs">Product / Batch</label>
            <input
              name="product"
              defaultValue={sp.product}
              placeholder="Search SKU or batch number…"
              className="input-field text-sm"
            />
          </div>
          <div>
            <label className="label text-xs">Log Type</label>
            <select name="type" defaultValue={sp.type} className="input-field text-sm">
              <option value="">All types</option>
              {LOG_TYPES.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn-secondary text-sm">Filter</button>
          </div>
        </form>
      </div>

      {/* Table + export */}
      <AuditTable logs={logs ?? []} />
    </div>
  )
}
