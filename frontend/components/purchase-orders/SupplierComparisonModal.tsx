'use client'

import { useEffect, useState } from 'react'
import { X, Loader2 } from 'lucide-react'
import { getAuthHeaders } from '@/lib/api'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

interface SupplierRow {
  supplier_id:       string
  supplier_name:     string
  supplier_phone:    string | null
  avg_unit_cost:     number | null
  min_unit_cost:     number | null
  last_batch_date:   string | null
  batch_count:       number
  fill_rate_pct:     number
  avg_lead_days:     number | null
  performance_score: number | null
}

interface Props {
  productId?:   string
  productName?: string
  onSelect: (supplierId: string, supplierName: string, avgCost: number | null) => void
  onClose:  () => void
}

function FillRateBadge({ pct, hasPOHistory }: { pct: number; hasPOHistory: boolean }) {
  if (!hasPOHistory) {
    return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-500">—</span>
  }
  const cls =
    pct >= 90 ? 'bg-green-100 text-green-700' :
    pct >= 70 ? 'bg-amber-100 text-amber-700' :
                'bg-red-100 text-red-700'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${cls}`}>
      {pct.toFixed(1)}%
    </span>
  )
}

function PerfScoreBadge({ score }: { score: number | null }) {
  if (score === null) {
    return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-500">—</span>
  }
  const cls =
    score >= 70 ? 'bg-green-100 text-green-700' :
    score >= 40 ? 'bg-amber-100 text-amber-700' :
                  'bg-red-100 text-red-700'
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${cls}`}>
      {score.toFixed(1)}
    </span>
  )
}

function formatDate(d: string | null): string {
  if (!d) return '—'
  try {
    return new Date(d).toLocaleDateString('en-MY', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return d
  }
}

export default function SupplierComparisonModal({ productId, productName, onSelect, onClose }: Props) {
  const [rows,    setRows]    = useState<SupplierRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const url = new URL(`${BACKEND_URL}/api/purchase-orders/supplier-comparison`)
        if (productId) url.searchParams.set('product_id', productId)
        const res = await fetch(url.toString(), { headers: await getAuthHeaders() })
        if (!res.ok) throw new Error('Failed to load supplier data')
        const data: SupplierRow[] = await res.json()
        if (!cancelled) setRows(data)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unknown error')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [productId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl flex flex-col max-h-[90vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Supplier Comparison</h2>
            {productName && (
              <p className="text-sm text-gray-500 mt-0.5">{productName}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-auto flex-1">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-gray-400">
              <Loader2 className="h-6 w-6 animate-spin mr-2" />
              <span className="text-sm">Loading supplier data…</span>
            </div>
          ) : error ? (
            <div className="py-12 text-center text-red-500 text-sm">{error}</div>
          ) : rows.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-sm">
              {productName
                ? 'No supply history found for this product.'
                : 'No active suppliers found.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-100 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Supplier</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Times Supplied</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Avg Cost</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Last Supplied</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">Fill Rate</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">Lead Time</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">Score</th>
                    <th className="px-4 py-3 w-20" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {rows.map(row => (
                    <tr key={row.supplier_id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-medium text-gray-900">{row.supplier_name}</div>
                        {row.supplier_phone && (
                          <div className="text-xs text-gray-400 mt-0.5">{row.supplier_phone}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                        {row.batch_count}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {row.avg_unit_cost !== null ? (
                          <div>
                            <div className="font-medium text-gray-900">
                              RM {row.avg_unit_cost.toFixed(4)}
                            </div>
                            {row.min_unit_cost !== null && row.min_unit_cost !== row.avg_unit_cost && (
                              <div className="text-xs text-gray-400">
                                low RM {row.min_unit_cost.toFixed(4)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {formatDate(row.last_batch_date)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <FillRateBadge pct={row.fill_rate_pct} hasPOHistory={row.performance_score !== null} />
                      </td>
                      <td className="px-4 py-3 text-center text-gray-700 tabular-nums">
                        {row.avg_lead_days !== null ? `${row.avg_lead_days}d` : '—'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <PerfScoreBadge score={row.performance_score} />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => onSelect(row.supplier_id, row.supplier_name, row.avg_unit_cost)}
                          className="btn-primary py-1 px-3 text-xs"
                        >
                          Select
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-gray-100 shrink-0 flex justify-end">
          <button type="button" onClick={onClose} className="btn-secondary text-sm">
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
