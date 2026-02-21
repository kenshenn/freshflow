'use client'

import { useState, useMemo } from 'react'
import { Search, PackageSearch, AlertTriangle, Boxes, Clock } from 'lucide-react'
import type { InventorySummaryRow, FEFOStockRow, FreshnessStatus } from '@/types/database'
import { cn, formatDate } from '@/lib/utils'

// ── Freshness helpers ─────────────────────────────────────────────────────

const FRESHNESS_LABEL: Record<FreshnessStatus, string> = {
  good:      'Fresh',
  warning:   'Expiring Soon',
  critical:  'Critical',
  expired:   'Expired',
  no_expiry: 'No Expiry',
}

const FRESHNESS_CLS: Record<FreshnessStatus, string> = {
  good:      'text-green-700  bg-green-100',
  warning:   'text-amber-700  bg-amber-100',
  critical:  'text-red-700    bg-red-100',
  expired:   'text-gray-500   bg-gray-200',
  no_expiry: 'text-gray-400   bg-gray-100',
}

// Priority dot shown in the FEFO table first column
const FRESHNESS_DOT: Record<FreshnessStatus, string> = {
  good:      'bg-green-400',
  warning:   'bg-amber-400',
  critical:  'bg-red-500',
  expired:   'bg-gray-400',
  no_expiry: 'bg-gray-200',
}

/** Derive freshness from nearest_expiry date (used for summary rows) */
function computeFreshness(nearestExpiry: string | null): FreshnessStatus {
  if (!nearestExpiry) return 'no_expiry'
  const days = Math.ceil((new Date(nearestExpiry).getTime() - Date.now()) / 86_400_000)
  if (days < 0)  return 'expired'
  if (days <= 3) return 'critical'
  if (days <= 7) return 'warning'
  return 'good'
}

function daysLabel(days: number | null): string {
  if (days === null) return '—'
  if (days < 0)  return 'Expired'
  if (days === 0) return 'Today'
  return `${days}d`
}

// ── Props ─────────────────────────────────────────────────────────────────
interface Props {
  summary: InventorySummaryRow[]
  batches: FEFOStockRow[]
}

type Tab = 'summary' | 'fefo'

const FRESHNESS_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '',          label: 'All freshness'  },
  { value: 'critical',  label: '🔴 Critical'    },
  { value: 'warning',   label: '🟡 Expiring'    },
  { value: 'good',      label: '🟢 Fresh'       },
  { value: 'expired',   label: '⚫ Expired'     },
  { value: 'no_expiry', label: '⚪ No Expiry'   },
]

// ════════════════════════════════════════════════════════════════════════
//  InventoryList
// ════════════════════════════════════════════════════════════════════════
export default function InventoryList({ summary, batches }: Props) {
  const [tab,             setTab]             = useState<Tab>('summary')
  const [search,          setSearch]          = useState('')
  const [freshnessFilter, setFreshnessFilter] = useState('')
  const [categoryFilter,  setCategoryFilter]  = useState('')
  const [warehouseFilter, setWarehouseFilter] = useState('')
  const [lowStockOnly,    setLowStockOnly]    = useState(false)

  // ── Derived KPI values ──────────────────────────────────────────────
  const kpis = useMemo(() => {
    const critical  = batches.filter(b => b.freshness_status === 'critical').length
    const expired   = batches.filter(b => b.freshness_status === 'expired').length
    const lowStock  = summary.filter(r => r.total_qty <= r.min_stock_alert).length
    const totalBatches = summary.reduce((s, r) => s + r.active_batches, 0)
    return { products: summary.length, critical, expired, lowStock, totalBatches }
  }, [summary, batches])

  // ── Unique filter options ─────────────────────────────────────────
  const categories = useMemo(() => {
    const cats = [...new Set(summary.map(r => r.category).filter(Boolean))] as string[]
    return cats.sort()
  }, [summary])

  const warehouses = useMemo(() => {
    const whs = [...new Set(batches.map(b => b.warehouse_name).filter(Boolean))] as string[]
    return whs.sort()
  }, [batches])

  // ── Filtered summary rows ─────────────────────────────────────────
  const filteredSummary = useMemo(() => {
    const q = search.trim().toLowerCase()
    return summary.filter(row => {
      if (q && !row.name.toLowerCase().includes(q) && !row.sku.toLowerCase().includes(q)) return false
      if (categoryFilter && row.category !== categoryFilter) return false
      if (freshnessFilter) {
        const fs = computeFreshness(row.nearest_expiry)
        if (fs !== freshnessFilter) return false
      }
      if (lowStockOnly && row.total_qty > row.min_stock_alert) return false
      return true
    })
  }, [summary, search, categoryFilter, freshnessFilter, lowStockOnly])

  // ── Filtered FEFO batch rows ──────────────────────────────────────
  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase()
    return batches.filter(b => {
      if (q) {
        const matches =
          b.product_name.toLowerCase().includes(q) ||
          b.batch_number.toLowerCase().includes(q)  ||
          b.sku.toLowerCase().includes(q)
        if (!matches) return false
      }
      if (freshnessFilter && b.freshness_status !== freshnessFilter) return false
      if (warehouseFilter && b.warehouse_name !== warehouseFilter)   return false
      return true
    })
  }, [batches, search, freshnessFilter, warehouseFilter])

  // ── Reset tab-specific filters on tab switch ──────────────────────
  function switchTab(t: Tab) {
    setTab(t)
    setSearch('')
    setFreshnessFilter('')
    setCategoryFilter('')
    setWarehouseFilter('')
    setLowStockOnly(false)
  }

  return (
    <div className="space-y-6">

      {/* ── Page header ── */}
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-brand-50 p-3">
          <PackageSearch className="h-6 w-6 text-brand-600" />
        </div>
        <div>
          <h1>Inventory</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {kpis.products} products · {kpis.totalBatches} active batches
          </p>
        </div>
      </div>

      {/* ── KPI cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <KpiCard
          label="Active Products"
          value={kpis.products}
          icon={<Boxes className="h-5 w-5" />}
          color="text-blue-600 bg-blue-50"
        />
        <KpiCard
          label="Active Batches"
          value={kpis.totalBatches}
          icon={<Boxes className="h-5 w-5" />}
          color="text-brand-600 bg-brand-50"
        />
        <KpiCard
          label="Critical (≤3 days)"
          value={kpis.critical}
          icon={<AlertTriangle className="h-5 w-5" />}
          color={kpis.critical > 0 ? 'text-red-600 bg-red-50' : 'text-gray-400 bg-gray-50'}
        />
        <KpiCard
          label="Low Stock"
          value={kpis.lowStock}
          icon={<Clock className="h-5 w-5" />}
          color={kpis.lowStock > 0 ? 'text-amber-600 bg-amber-50' : 'text-gray-400 bg-gray-50'}
        />
      </div>

      {/* ── Tab switcher ── */}
      <div className="border-b border-gray-200 flex gap-0">
        {([
          { key: 'summary', label: 'By Product'      },
          { key: 'fefo',    label: 'By Batch (FEFO)' },
        ] as const).map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => switchTab(key)}
            className={cn(
              'px-5 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors',
              tab === key
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-gray-500 hover:text-gray-800 hover:border-gray-300',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ── Filter bar ── */}
      <div className="card p-4 flex flex-col sm:flex-row gap-3 flex-wrap">
        {/* Search */}
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={tab === 'summary'
              ? 'Search product name or SKU…'
              : 'Search product, SKU or batch #…'}
            className="input-field pl-9"
          />
        </div>

        {/* Freshness */}
        <select
          value={freshnessFilter}
          onChange={e => setFreshnessFilter(e.target.value)}
          className="input-field sm:w-44"
        >
          {FRESHNESS_FILTER_OPTIONS.map(o => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>

        {/* Category (summary tab only) */}
        {tab === 'summary' && (
          <>
            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className="input-field sm:w-40"
            >
              <option value="">All categories</option>
              {categories.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={e => setLowStockOnly(e.target.checked)}
                className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
              />
              Low stock only
            </label>
          </>
        )}

        {/* Warehouse (fefo tab only) */}
        {tab === 'fefo' && warehouses.length > 0 && (
          <select
            value={warehouseFilter}
            onChange={e => setWarehouseFilter(e.target.value)}
            className="input-field sm:w-44"
          >
            <option value="">All warehouses</option>
            {warehouses.map(w => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>
        )}
      </div>

      {/* ════════════════════════════════════════════════════════════
          Tab content
      ════════════════════════════════════════════════════════════ */}

      {tab === 'summary' ? (
        /* ── By Product table ── */
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  {['Product', 'Category', 'Qty', 'Weight (KG)', 'Batches', 'Min Alert', 'Nearest Expiry', 'Freshness'].map(h => (
                    <th
                      key={h}
                      className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {filteredSummary.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-14 text-center text-sm text-gray-400">
                      No products match your filters.
                    </td>
                  </tr>
                ) : filteredSummary.map(row => {
                  const freshness  = computeFreshness(row.nearest_expiry)
                  const isLowStock = row.total_qty <= row.min_stock_alert

                  return (
                    <tr key={row.product_id} className={cn(
                      'hover:bg-gray-50 transition-colors',
                      isLowStock && 'bg-amber-50/40',
                    )}>

                      {/* Product */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {isLowStock && (
                            <span title="Low stock">
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                            </span>
                          )}
                          <div>
                            <p className="text-sm font-medium text-gray-900">{row.name}</p>
                            <p className="text-xs text-gray-400 font-mono">{row.sku}</p>
                          </div>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {row.category ?? <span className="text-gray-300">—</span>}
                      </td>

                      {/* Qty */}
                      <td className="px-4 py-3 text-sm tabular-nums">
                        <span className={cn('font-medium', isLowStock && 'text-amber-700')}>
                          {row.total_qty.toLocaleString()}
                        </span>
                        <span className="ml-1 text-xs text-gray-400">{row.unit_of_measure}</span>
                      </td>

                      {/* Weight */}
                      <td className="px-4 py-3 text-sm text-gray-600 tabular-nums">
                        {row.total_weight_kg > 0 ? row.total_weight_kg.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—'}
                      </td>

                      {/* Batches */}
                      <td className="px-4 py-3 text-sm text-gray-700 tabular-nums text-center">
                        {row.active_batches}
                      </td>

                      {/* Min Alert */}
                      <td className="px-4 py-3 text-sm text-gray-500 tabular-nums">
                        {row.min_stock_alert}
                        <span className="ml-1 text-xs text-gray-400">{row.unit_of_measure}</span>
                      </td>

                      {/* Nearest Expiry */}
                      <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">
                        {formatDate(row.nearest_expiry)}
                      </td>

                      {/* Freshness badge */}
                      <td className="px-4 py-3">
                        <span className={cn('badge', FRESHNESS_CLS[freshness])}>
                          {FRESHNESS_LABEL[freshness]}
                        </span>
                      </td>

                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {filteredSummary.length > 0 && (
            <div className="border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500">
              Showing {filteredSummary.length} of {summary.length} products
            </div>
          )}
        </div>

      ) : (
        /* ── FEFO Batch table ── */
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  {['', 'Batch #', 'Product', 'Warehouse', 'Qty', 'Weight', 'Stocked', 'Expiry', 'Days Left', 'Status'].map((h, i) => (
                    <th
                      key={i}
                      className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {filteredBatches.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-14 text-center text-sm text-gray-400">
                      No batches match your filters.
                    </td>
                  </tr>
                ) : filteredBatches.map((b, idx) => {
                  const isUrgent = b.freshness_status === 'critical' || b.freshness_status === 'expired'

                  return (
                    <tr
                      key={b.batch_id}
                      className={cn(
                        'hover:bg-gray-50 transition-colors',
                        b.freshness_status === 'critical' && 'bg-red-50/30',
                        b.freshness_status === 'expired'  && 'bg-gray-50',
                      )}
                    >
                      {/* Priority dot */}
                      <td className="px-3 py-3 w-8">
                        <div className="flex items-center justify-center">
                          <div
                            className={cn(
                              'h-2.5 w-2.5 rounded-full',
                              FRESHNESS_DOT[b.freshness_status],
                            )}
                            title={FRESHNESS_LABEL[b.freshness_status]}
                          />
                        </div>
                      </td>

                      {/* Batch # */}
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs font-medium text-gray-800">
                          {b.batch_number}
                        </span>
                        <div className="text-xs text-gray-400 mt-0.5 font-mono">{b.sku}</div>
                      </td>

                      {/* Product */}
                      <td className="px-4 py-3 text-sm text-gray-900">
                        {b.product_name}
                      </td>

                      {/* Warehouse */}
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {b.warehouse_name ?? <span className="text-gray-300">—</span>}
                      </td>

                      {/* Qty */}
                      <td className="px-4 py-3 text-sm tabular-nums">
                        <span className="font-medium">{b.current_qty.toLocaleString()}</span>
                        <span className="ml-1 text-xs text-gray-400">{b.unit_of_measure}</span>
                      </td>

                      {/* Weight */}
                      <td className="px-4 py-3 text-sm text-gray-600 tabular-nums">
                        {b.current_weight != null
                          ? `${b.current_weight.toLocaleString(undefined, { maximumFractionDigits: 2 })} KG`
                          : '—'}
                      </td>

                      {/* Stocked */}
                      <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">
                        {formatDate(b.stocking_date)}
                      </td>

                      {/* Expiry */}
                      <td className="px-4 py-3 text-sm whitespace-nowrap">
                        {b.expiry_date
                          ? <span className={cn(isUrgent && 'text-red-700 font-medium')}>
                              {formatDate(b.expiry_date)}
                            </span>
                          : <span className="text-gray-300">No expiry</span>
                        }
                      </td>

                      {/* Days left */}
                      <td className="px-4 py-3">
                        <span className={cn(
                          'badge tabular-nums',
                          FRESHNESS_CLS[b.freshness_status],
                        )}>
                          {daysLabel(b.days_until_expiry)}
                        </span>
                      </td>

                      {/* Batch status */}
                      <td className="px-4 py-3">
                        <span className={cn(
                          'badge capitalize',
                          b.status === 'active'     && 'text-green-700  bg-green-100',
                          b.status === 'depleted'   && 'text-gray-500   bg-gray-100',
                          b.status === 'expired'    && 'text-red-700    bg-red-100',
                          b.status === 'wasted'     && 'text-orange-700 bg-orange-100',
                          b.status === 'quarantine' && 'text-purple-700 bg-purple-100',
                        )}>
                          {b.status}
                        </span>
                      </td>

                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {filteredBatches.length > 0 && (
            <div className="border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500">
              Showing {filteredBatches.length} of {batches.length} batches
              {freshnessFilter === '' && (
                <span className="ml-3 text-gray-400">· ordered by FEFO (nearest expiry first)</span>
              )}
            </div>
          )}
        </div>
      )}

    </div>
  )
}

/* ─── KPI Card helper ─────────────────────────────────────────────────── */
function KpiCard({
  label,
  value,
  icon,
  color,
}: {
  label: string
  value: number
  icon: React.ReactNode
  color: string
}) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-medium text-gray-600">{label}</p>
        <div className={cn('rounded-lg p-2', color)}>
          {icon}
        </div>
      </div>
      <p className="text-2xl font-bold text-gray-900 tabular-nums">{value}</p>
    </div>
  )
}
