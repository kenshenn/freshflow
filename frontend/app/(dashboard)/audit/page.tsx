import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { formatDateTime } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { History, ArrowUpCircle, ArrowDownCircle, RefreshCw, Trash2, RotateCcw, ArrowRightLeft } from 'lucide-react'

export const metadata: Metadata = { title: 'Audit Trail' }

const LOG_META: Record<string, { label: string; color: string; Icon: React.ElementType }> = {
  IN:       { label: 'Stock In',    color: 'text-green-700 bg-green-100', Icon: ArrowUpCircle     },
  OUT:      { label: 'Sale / Out',  color: 'text-red-700   bg-red-100',   Icon: ArrowDownCircle   },
  ADJUST:   { label: 'Adjustment', color: 'text-blue-700  bg-blue-100',  Icon: RefreshCw          },
  WASTE:    { label: 'Waste',       color: 'text-gray-600  bg-gray-100',  Icon: Trash2             },
  RETURN:   { label: 'Return',      color: 'text-amber-700 bg-amber-100', Icon: RotateCcw          },
  TRANSFER: { label: 'Transfer',    color: 'text-purple-700 bg-purple-100', Icon: ArrowRightLeft   },
}

interface SearchParams { product?: string; batch?: string; type?: string }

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

  // QW-6: Text search — resolve batch IDs matching the term, then filter logs
  if (sp.product?.trim()) {
    const term = sp.product.trim()

    // Find product IDs matching SKU or name
    const { data: matchedProducts } = await supabase
      .from('products')
      .select('id')
      .or(`sku.ilike.%${term}%,name.ilike.%${term}%`)

    const productIds = matchedProducts?.map(p => p.id) ?? []

    // Find batch IDs by batch_number OR by those products
    let batchOr = `batch_number.ilike.%${term}%`
    if (productIds.length > 0) batchOr += `,product_id.in.(${productIds.join(',')})`

    const { data: matchedBatches } = await supabase
      .from('stock_batches')
      .select('id')
      .or(batchOr)

    const batchIds = matchedBatches?.map(b => b.id) ?? []

    if (batchIds.length > 0) {
      query = query.in('batch_id', batchIds)
    } else {
      // Force empty result — nothing matched
      query = query.eq('batch_id', '00000000-0000-0000-0000-000000000000')
    }
  }

  const { data: logs } = await query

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
              {Object.keys(LOG_META).map(t => (
                <option key={t} value={t}>{LOG_META[t].label}</option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn-secondary text-sm">Filter</button>
          </div>
        </form>
      </div>

      {/* Timeline */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 text-left">Timestamp</th>
                <th className="px-4 py-3 text-left">Type</th>
                <th className="px-4 py-3 text-left">Batch</th>
                <th className="px-4 py-3 text-left">Product</th>
                <th className="px-4 py-3 text-right">Qty Change</th>
                <th className="px-4 py-3 text-right">Weight (KG)</th>
                <th className="px-4 py-3 text-left">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(logs ?? []).map(log => {
                const meta   = LOG_META[log.log_type] ?? LOG_META.ADJUST
                const batch  = log.batch as { batch_number: string; product: { sku: string; name: string } } | null
                return (
                  <tr key={log.id} className="hover:bg-gray-50 text-sm">
                    <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('badge text-xs gap-1.5', meta.color)}>
                        <meta.Icon className="h-3 w-3" />
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">
                      {batch?.batch_number ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-gray-500">{batch?.product.sku}</span>
                      {' '}
                      <span className="text-sm text-gray-800">{batch?.product.name ?? '—'}</span>
                    </td>
                    <td className={cn(
                      'px-4 py-3 text-right font-medium tabular-nums text-sm',
                      log.qty_change > 0 ? 'text-green-700' : 'text-red-700',
                    )}>
                      {log.qty_change > 0 ? '+' : ''}{log.qty_change}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-gray-500 tabular-nums">
                      {log.weight_change !== null
                        ? `${log.weight_change > 0 ? '+' : ''}${log.weight_change}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 max-w-xs truncate">
                      {log.reason ?? '—'}
                    </td>
                  </tr>
                )
              })}
              {(logs ?? []).length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-gray-400">
                    No inventory movements recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
