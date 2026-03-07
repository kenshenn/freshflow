'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, CalendarDays, Loader2, Save, AlertTriangle, Clock } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn, formatCurrency } from '@/lib/utils'
import type { Store, FEFOStockRow } from '@/types/database'

// ── Types ──────────────────────────────────────────────────────────────────

type ProductLookup = {
  id:             string
  name:           string
  standard_price: number
  retail_price?:  number | null
  unit_of_measure: string
}

interface RowState {
  qty_brought:  string
  retail_price: string
  included:     boolean
}

interface Props {
  store:    Store
  fefoRows: FEFOStockRow[]
  products: ProductLookup[]
}

// ── Helpers ────────────────────────────────────────────────────────────────

function freshnessDot(status: string) {
  switch (status) {
    case 'critical': return 'bg-red-500'
    case 'warning':  return 'bg-amber-400'
    default:         return 'bg-green-400'
  }
}

function daysLabel(days: number | null) {
  if (days === null) return '—'
  if (days < 0)  return 'Expired'
  if (days === 0) return 'Today'
  return `${days}d`
}

// ── Component ──────────────────────────────────────────────────────────────

export default function PlanSession({ store, fefoRows, products }: Props) {
  const router   = useRouter()
  const supabase = createClient()

  const today = new Date().toISOString().split('T')[0]
  const [sessionDate, setSessionDate] = useState(today)
  const [notes,       setNotes]       = useState('')
  const [saving,      setSaving]      = useState(false)

  const productMap = useMemo(
    () => Object.fromEntries(products.map(p => [p.id, p])),
    [products],
  )

  // Build default retail prices using product.retail_price or standard_price × markup
  const defaultPrice = (productId: string): string => {
    const p = productMap[productId]
    if (!p) return '0.00'
    const base = p.retail_price != null ? p.retail_price : p.standard_price * store.retail_markup
    return base.toFixed(4)
  }

  // Row state: keyed by fefoRow index
  const [rows, setRows] = useState<Record<number, RowState>>(() => {
    const init: Record<number, RowState> = {}
    fefoRows.forEach((row, i) => {
      init[i] = {
        qty_brought:  '',
        retail_price: defaultPrice(row.product_id),
        included:     false,
      }
    })
    return init
  })

  function updateRow(i: number, field: keyof RowState, value: string | boolean) {
    setRows(prev => ({
      ...prev,
      [i]: { ...prev[i], [field]: value },
    }))
  }

  // Toggle include when qty_brought > 0
  function handleQtyChange(i: number, val: string) {
    const num = parseFloat(val)
    updateRow(i, 'qty_brought', val)
    if (!isNaN(num) && num > 0) {
      setRows(prev => ({ ...prev, [i]: { ...prev[i], qty_brought: val, included: true } }))
    }
  }

  // ── Estimated revenue ─────────────────────────────────────────────────
  const estRevenue = useMemo(() => {
    return fefoRows.reduce((sum, row, i) => {
      const r   = rows[i]
      if (!r?.included) return sum
      const qty = parseFloat(r.qty_brought) || 0
      const prc = parseFloat(r.retail_price) || 0
      return sum + qty * prc
    }, 0)
  }, [rows, fefoRows])

  // ── Submit ─────────────────────────────────────────────────────────────
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const included = fefoRows
      .map((row, i) => ({ row, state: rows[i] }))
      .filter(x => x.state?.included && parseFloat(x.state.qty_brought) > 0)

    if (included.length === 0) {
      toast.error('Add at least one item to bring')
      return
    }

    setSaving(true)
    try {
      // 1. Create session
      const { data: session, error: sErr } = await supabase
        .from('store_sessions')
        .insert({
          store_id:     store.id,
          session_date: sessionDate,
          status:       'planned',
          notes:        notes.trim() || null,
        })
        .select()
        .single()

      if (sErr) throw sErr

      // 2. Insert session items
      const items = included.map(({ row, state }) => ({
        session_id:  session.id,
        batch_id:    row.batch_id,
        product_id:  row.product_id,
        qty_brought: parseFloat(state.qty_brought),
        retail_price: parseFloat(state.retail_price),
        qty_sold:    0,
        qty_returned: 0,
        qty_wasted:  0,
      }))

      const { error: iErr } = await supabase.from('store_session_items').insert(items)
      if (iErr) throw iErr

      toast.success('Session planned successfully')
      router.push(`/stores/${store.id}/sessions/${session.id}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create session')
    } finally {
      setSaving(false)
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-8">

      {/* ── Header ── */}
      <div className="flex items-center gap-3">
        <button
          aria-label="Back to store"
          onClick={() => router.push(`/stores/${store.id}`)}
          className="text-gray-400 hover:text-gray-700 transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1>Plan Session</h1>
          <p className="text-sm text-gray-500 mt-0.5">{store.name}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">

        {/* ── Session meta ── */}
        <div className="card p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="label">Session Date *</label>
            <div className="relative">
              <CalendarDays className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
              <input
                type="date"
                className="input-field pl-9"
                value={sessionDate}
                onChange={e => setSessionDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div>
            <label className="label">Notes</label>
            <input
              className="input-field"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Optional session notes…"
            />
          </div>
        </div>

        {/* ── FEFO suggestion table ── */}
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold">FEFO Stock Suggestions</h2>
            <span className="text-xs text-gray-400">Select items to bring</span>
          </div>

          {fefoRows.length === 0 ? (
            <div className="py-16 text-center text-gray-400">
              <p>No items with critical or warning freshness status</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">FEFO stock suggestions for session planning</caption>
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                    <th className="w-8 px-4 py-3"></th>
                    <th className="text-left px-4 py-3">Product</th>
                    <th className="text-left px-4 py-3">Batch</th>
                    <th className="text-center px-3 py-3">Days Left</th>
                    <th className="text-right px-3 py-3">In Stock</th>
                    <th className="text-right px-4 py-3">Qty to Bring</th>
                    <th className="text-right px-4 py-3">Retail Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {fefoRows.map((row, i) => {
                    const state   = rows[i]
                    const product = productMap[row.product_id]
                    const isIncluded = state?.included

                    return (
                      <tr
                        key={row.batch_id}
                        className={cn(
                          'transition-colors',
                          isIncluded ? 'bg-brand-50' : 'hover:bg-gray-50',
                        )}
                      >
                        {/* Freshness dot */}
                        <td className="px-4 py-3 text-center">
                          <span className={cn('inline-block h-2.5 w-2.5 rounded-full', freshnessDot(row.freshness_status))} />
                        </td>

                        {/* Product name */}
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-800">{row.product_name}</p>
                          <p className="text-xs text-gray-400">{row.unit_of_measure}</p>
                        </td>

                        {/* Batch # */}
                        <td className="px-4 py-3">
                          <span className="font-mono text-xs text-gray-600">{row.batch_number}</span>
                          {row.warehouse_name && (
                            <p className="text-xs text-gray-400">{row.warehouse_name}</p>
                          )}
                        </td>

                        {/* Days left */}
                        <td className="px-3 py-3 text-center">
                          <span className={cn(
                            'font-medium text-xs',
                            row.freshness_status === 'critical' ? 'text-red-600' :
                            row.freshness_status === 'warning'  ? 'text-amber-600' :
                            'text-gray-600',
                          )}>
                            {row.freshness_status === 'critical' && (
                              <AlertTriangle className="inline h-3 w-3 mr-0.5" />
                            )}
                            {row.freshness_status === 'warning' && (
                              <Clock className="inline h-3 w-3 mr-0.5" />
                            )}
                            {daysLabel(row.days_until_expiry)}
                          </span>
                        </td>

                        {/* In stock */}
                        <td className="px-3 py-3 text-right tabular-nums text-gray-700 font-medium">
                          {row.current_qty}
                        </td>

                        {/* Qty to bring */}
                        <td className="px-4 py-3 text-right">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.001"
                            min="0"
                            max={row.current_qty}
                            className="input-field w-24 text-right"
                            value={state?.qty_brought ?? ''}
                            onChange={e => handleQtyChange(i, e.target.value)}
                            placeholder="0"
                          />
                        </td>

                        {/* Retail price */}
                        <td className="px-4 py-3 text-right">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.0001"
                            min="0"
                            className="input-field w-28 text-right"
                            value={state?.retail_price ?? ''}
                            onChange={e => updateRow(i, 'retail_price', e.target.value)}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ── Footer: revenue + submit ── */}
        <div className="card p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-gray-500">Estimated Revenue</p>
            <p className="text-xl font-bold text-gray-900 tabular-nums">
              {formatCurrency(estRevenue)}
            </p>
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => router.push(`/stores/${store.id}`)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary min-w-[140px]"
            >
              {saving
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <Save className="h-4 w-4" />
              }
              {saving ? 'Saving…' : 'Plan Session'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
