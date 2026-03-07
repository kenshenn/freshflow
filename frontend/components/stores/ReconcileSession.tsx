'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, CheckCircle2, Loader2, AlertCircle, AlertTriangle } from 'lucide-react'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'
import type { Store, StoreSession, StoreSessionItem, StoreSessionStatus } from '@/types/database'

// ── Helpers ────────────────────────────────────────────────────────────────

/** Revenue for a single reconciliation row, handling both read-only and edit modes */
function calcItemRevenue(
  item:       StoreSessionItem,
  row:        ReconcileRow | undefined,
  isReadOnly: boolean,
): number {
  const sold    = isReadOnly ? Number(item.qty_sold ?? 0)        : (parseFloat(row?.qty_sold    ?? '') || 0)
  const discPct = isReadOnly ? Number(item.discount_pct ?? 0)    : (parseFloat(row?.discount_pct ?? '') || 0)
  const discAmt = isReadOnly ? Number(item.discount_amount ?? 0) : (parseFloat(row?.discount_amount ?? '') || 0)
  return sold * calcEffectivePrice(item.retail_price, discAmt, discPct)
}

const STATUS_COLORS: Record<StoreSessionStatus, string> = {
  planned:   'bg-blue-100 text-blue-700',
  active:    'bg-amber-100 text-amber-700',
  completed: 'bg-green-100 text-green-700',
  cancelled: 'bg-gray-100 text-gray-500',
}

/** Effective per-unit price after discounts */
function calcEffectivePrice(retail: number, discAmt: number, discPct: number): number {
  const afterAmt = Math.max(0, retail - discAmt)
  return Math.max(0, afterAmt * (1 - discPct / 100))
}

// ── Row state ──────────────────────────────────────────────────────────────

type ReconcileRow = {
  qty_sold:        string
  qty_returned:    string
  qty_wasted:      string
  discount_pct:    string
  discount_amount: string
}

type ShrinkageWarning = {
  batch_id:       string
  qty_brought:    number
  gap:            number
  tolerance_qty:  number
  tolerance_pct:  number
}

// ── Component ──────────────────────────────────────────────────────────────

interface Props {
  store:        Store
  session:      StoreSession
  initialItems: StoreSessionItem[]
}

export default function ReconcileSession({ store, session, initialItems }: Props) {
  const router   = useRouter()
  const supabase = createClient()

  const isReadOnly = session.status === 'completed' || session.status === 'cancelled'

  const [rows, setRows] = useState<Record<string, ReconcileRow>>(() => {
    const init: Record<string, ReconcileRow> = {}
    initialItems.forEach(item => {
      init[item.id] = {
        qty_sold:        isReadOnly ? String(item.qty_sold)        : '',
        qty_returned:    isReadOnly ? String(item.qty_returned)    : '',
        qty_wasted:      isReadOnly ? String(item.qty_wasted)      : '',
        discount_pct:    String(item.discount_pct    ?? 0),
        discount_amount: String(item.discount_amount ?? 0),
      }
    })
    return init
  })

  const [saving,            setSaving]            = useState(false)
  const [errors,            setErrors]            = useState<Record<string, string>>({})
  const [shrinkageWarnings, setShrinkageWarnings] = useState<ShrinkageWarning[]>([])

  function update(itemId: string, field: keyof ReconcileRow, val: string) {
    setRows(prev => ({ ...prev, [itemId]: { ...prev[itemId], [field]: val } }))
    setErrors(prev => { const n = { ...prev }; delete n[itemId]; return n })
  }

  // ── Validation ────────────────────────────────────────────────────────
  function validate(): boolean {
    const newErrors: Record<string, string> = {}
    initialItems.forEach(item => {
      const r      = rows[item.id]
      const sold   = parseFloat(r?.qty_sold)     || 0
      const ret    = parseFloat(r?.qty_returned) || 0
      const wasted = parseFloat(r?.qty_wasted)   || 0

      if (sold < 0 || ret < 0 || wasted < 0) {
        newErrors[item.id] = 'Quantities cannot be negative'
      } else if (sold + ret + wasted > item.qty_brought + 1e-6) {
        newErrors[item.id] = `Total ${(sold + ret + wasted).toFixed(3)} exceeds brought ${item.qty_brought}`
      }

      const discPct = parseFloat(r?.discount_pct) || 0
      const discAmt = parseFloat(r?.discount_amount) || 0
      if (discPct < 0 || discPct > 100) {
        newErrors[item.id] = 'Discount % must be 0–100'
      }
      if (discAmt < 0) {
        newErrors[item.id] = 'Discount amount cannot be negative'
      }
    })
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  // ── Live revenue (applying discounts) ─────────────────────────────────
  const liveRevenue = useMemo(() => {
    return initialItems.reduce((sum, item) => {
      const r        = rows[item.id]
      const sold     = parseFloat(r?.qty_sold)        || (isReadOnly ? item.qty_sold     : 0)
      const discPct  = parseFloat(r?.discount_pct)    || (isReadOnly ? item.discount_pct : 0)
      const discAmt  = parseFloat(r?.discount_amount) || (isReadOnly ? item.discount_amount : 0)
      const effPrice = calcEffectivePrice(item.retail_price, discAmt, discPct)
      return sum + sold * effPrice
    }, 0)
  }, [rows, initialItems, isReadOnly])

  // ── Complete session ───────────────────────────────────────────────────
  async function handleComplete() {
    if (!validate()) return

    setSaving(true)
    try {
      // 1. Persist reconcile values (qty + discounts) to Supabase
      for (const item of initialItems) {
        const r = rows[item.id]
        const { error } = await supabase
          .from('store_session_items')
          .update({
            qty_sold:        parseFloat(r?.qty_sold)        || 0,
            qty_returned:    parseFloat(r?.qty_returned)    || 0,
            qty_wasted:      parseFloat(r?.qty_wasted)      || 0,
            discount_pct:    parseFloat(r?.discount_pct)    || 0,
            discount_amount: parseFloat(r?.discount_amount) || 0,
          })
          .eq('id', item.id)
        if (error) throw error
      }

      // 2. Call backend to insert inventory_logs + update stock_batches
      const res = await fetch(`${BACKEND_URL}/api/stores/sessions/${session.id}/complete`, {
        method:  'POST',
        headers: await getAuthHeaders(),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.detail ?? `Backend error: ${res.status}`)
      }

      const result = await res.json()

      if (result.shrinkage_warnings?.length > 0) {
        setShrinkageWarnings(result.shrinkage_warnings)
        toast.warning('Session completed — some items exceeded shrinkage tolerance')
      } else {
        toast.success('Session completed and inventory updated')
      }

      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to complete session')
    } finally {
      setSaving(false)
    }
  }

  const completedRevenue = isReadOnly ? session.total_revenue : liveRevenue

  // ══════════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-8">

      {/* ── Header ── */}
      <div className="flex items-center gap-3">
        <button
          aria-label="Back to session"
          onClick={() => router.push(`/stores/${store.id}`)}
          className="text-gray-400 hover:text-gray-700 transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-gray-900">
              {store.name} — {formatDate(session.session_date)}
            </h1>
            <span className={cn('badge', STATUS_COLORS[session.status])}>
              {session.status}
            </span>
          </div>
          {session.notes && (
            <p className="text-xs text-gray-400 mt-0.5">{session.notes}</p>
          )}
        </div>
      </div>

      {/* ── Completed summary banner ── */}
      {isReadOnly && (
        <div className="rounded-xl bg-green-50 border border-green-200 p-4 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0" />
          <div>
            <p className="font-semibold text-green-800">Session Completed</p>
            <p className="text-sm text-green-700">
              Total revenue: <strong>{formatCurrency(session.total_revenue)}</strong>
              {' · '}Shrinkage tolerance: <strong>{store.shrinkage_tolerance_pct}%</strong>
            </p>
          </div>
        </div>
      )}

      {/* ── Shrinkage warnings ── */}
      {shrinkageWarnings.length > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <p className="font-semibold text-amber-800 text-sm">
              Shrinkage exceeded tolerance ({store.shrinkage_tolerance_pct}%) for {shrinkageWarnings.length} item{shrinkageWarnings.length > 1 ? 's' : ''}
            </p>
          </div>
          {shrinkageWarnings.map((w, i) => (
            <p key={i} className="text-xs text-amber-700 pl-6">
              Batch {w.batch_id.slice(0, 8)}: gap {w.gap.toFixed(3)} vs tolerance {w.tolerance_qty.toFixed(3)} (brought {w.qty_brought})
            </p>
          ))}
        </div>
      )}

      {/* ── Items table ── */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            {isReadOnly ? 'Session Summary' : 'Reconciliation'}
          </h2>
          {!isReadOnly && (
            <p className="text-xs text-gray-400">
              Shrinkage tolerance: <strong>{store.shrinkage_tolerance_pct}%</strong> — unaccounted gap auto-logged as waste
            </p>
          )}
        </div>

        {initialItems.length === 0 ? (
          <div className="py-16 text-center text-gray-400">
            <p>No items in this session</p>
          </div>
        ) : (
          <>
            {/* ── Mobile: one card per item ── */}
            <div className="lg:hidden divide-y divide-gray-100">
              {initialItems.map(item => {
                type JoinedProduct = { name: string; unit_of_measure: string }
                const prod    = item.product as unknown as JoinedProduct | undefined
                const row     = rows[item.id]
                const hasErr  = !!errors[item.id]

                return (
                  <div key={item.id} className="px-5 py-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="font-medium text-gray-900 text-sm">{prod?.name ?? '—'}</p>
                      <span className="text-xs text-gray-500 tabular-nums">
                        Brought: {item.qty_brought} {prod?.unit_of_measure}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      {(['qty_sold', 'qty_returned', 'qty_wasted'] as const).map(field => (
                        <div key={field}>
                          <label className="label capitalize">
                            {field.replace('qty_', '')}
                          </label>
                          {isReadOnly ? (
                            <p className={cn(
                              'text-sm tabular-nums font-medium',
                              field === 'qty_wasted' ? 'text-red-600' : 'text-gray-800',
                            )}>
                              {String(item[field as keyof StoreSessionItem] ?? 0)}
                            </p>
                          ) : (
                            <input
                              type="number"
                              inputMode="decimal"
                              step="0.001"
                              min="0"
                              className={cn('input-field text-center', hasErr && 'border-red-300')}
                              value={row?.[field] ?? ''}
                              onChange={e => update(item.id, field, e.target.value)}
                              placeholder="0"
                            />
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="label">Disc %</label>
                        {isReadOnly ? (
                          <p className="text-sm text-gray-600 tabular-nums">
                            {Number(item.discount_pct) > 0 ? `${item.discount_pct}%` : '—'}
                          </p>
                        ) : (
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            min="0"
                            max="100"
                            className={cn('input-field text-center', hasErr && 'border-red-300')}
                            value={row?.discount_pct ?? ''}
                            onChange={e => update(item.id, 'discount_pct', e.target.value)}
                            placeholder="0"
                          />
                        )}
                      </div>
                      <div className="flex items-end pb-1">
                        <p className="text-sm font-semibold text-gray-900">
                          {formatCurrency(calcItemRevenue(item, row, isReadOnly))}
                        </p>
                      </div>
                    </div>

                    {hasErr && (
                      <p className="text-xs text-red-600 flex items-center gap-1">
                        <AlertCircle className="h-3 w-3" />
                        {errors[item.id]}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>

            {/* ── Desktop: full table ── */}
            <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Session reconciliation — quantities and revenue by product</caption>
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                  <th className="text-left px-5 py-3">Product</th>
                  <th className="text-right px-3 py-3">Brought</th>
                  <th className="text-right px-4 py-3">Sold</th>
                  <th className="text-right px-4 py-3">Returned</th>
                  <th className="text-right px-4 py-3">Wasted</th>
                  <th className="text-right px-4 py-3">Disc %</th>
                  <th className="text-right px-4 py-3">Disc RM</th>
                  <th className="text-right px-5 py-3">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {initialItems.map(item => {
                  type JoinedProduct = { name: string; unit_of_measure: string }
                  type JoinedBatch   = { batch_number: string }
                  const product  = item.product as unknown as JoinedProduct | undefined
                  const batch    = item.batch   as unknown as JoinedBatch   | undefined
                  const row      = rows[item.id]
                  const hasError = !!errors[item.id]

                  const soldVal  = isReadOnly ? item.qty_sold        : (parseFloat(row?.qty_sold)        || 0)
                  const discPct  = isReadOnly ? item.discount_pct    : (parseFloat(row?.discount_pct)    || 0)
                  const discAmt  = isReadOnly ? item.discount_amount : (parseFloat(row?.discount_amount) || 0)
                  const effPrice = calcEffectivePrice(item.retail_price, discAmt, discPct)
                  const itemRevenue = soldVal * effPrice

                  // Shrinkage gap preview (edit mode only)
                  const retVal    = parseFloat(row?.qty_returned) || 0
                  const wasteVal  = parseFloat(row?.qty_wasted)   || 0
                  const gap       = Math.max(0, item.qty_brought - soldVal - retVal - wasteVal)
                  const gapPct    = item.qty_brought > 0 ? (gap / item.qty_brought) * 100 : 0
                  const gapOver   = !isReadOnly && gapPct > store.shrinkage_tolerance_pct + 0.001

                  return (
                    <tr key={item.id} className={cn('transition-colors', hasError ? 'bg-red-50' : 'hover:bg-gray-50')}>

                      {/* Product */}
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-gray-800">{product?.name ?? '—'}</p>
                        <p className="text-xs text-gray-400">
                          {batch?.batch_number ?? '—'} · {formatCurrency(item.retail_price)}/{product?.unit_of_measure}
                        </p>
                        {/* Shrinkage gap preview */}
                        {!isReadOnly && gap > 0.001 && (
                          <p className={cn('text-xs mt-0.5 flex items-center gap-1', gapOver ? 'text-amber-600' : 'text-gray-400')}>
                            {gapOver && <AlertTriangle className="h-3 w-3" />}
                            Shrinkage: {gap.toFixed(3)} ({gapPct.toFixed(1)}%)
                            {gapOver && ' — exceeds tolerance'}
                          </p>
                        )}
                        {hasError && (
                          <p className="text-xs text-red-600 flex items-center gap-1 mt-0.5">
                            <AlertCircle className="h-3 w-3" />
                            {errors[item.id]}
                          </p>
                        )}
                      </td>

                      {/* Brought */}
                      <td className="px-3 py-3.5 text-right tabular-nums font-medium text-gray-700">
                        {item.qty_brought}
                      </td>

                      {/* Sold */}
                      <td className="px-4 py-3.5 text-right">
                        {isReadOnly ? (
                          <span className="tabular-nums font-medium text-gray-800">{item.qty_sold}</span>
                        ) : (
                          <input
                            type="number" inputMode="decimal" step="0.001" min="0" max={item.qty_brought}
                            className={cn('input-field w-20 text-right', hasError && 'border-red-300')}
                            value={row?.qty_sold ?? ''}
                            onChange={e => update(item.id, 'qty_sold', e.target.value)}
                            placeholder="0"
                          />
                        )}
                      </td>

                      {/* Returned */}
                      <td className="px-4 py-3.5 text-right">
                        {isReadOnly ? (
                          <span className="tabular-nums text-gray-600">{item.qty_returned}</span>
                        ) : (
                          <input
                            type="number" inputMode="decimal" step="0.001" min="0" max={item.qty_brought}
                            className={cn('input-field w-20 text-right', hasError && 'border-red-300')}
                            value={row?.qty_returned ?? ''}
                            onChange={e => update(item.id, 'qty_returned', e.target.value)}
                            placeholder="0"
                          />
                        )}
                      </td>

                      {/* Wasted */}
                      <td className="px-4 py-3.5 text-right">
                        {isReadOnly ? (
                          <span className="tabular-nums text-red-600">{item.qty_wasted}</span>
                        ) : (
                          <input
                            type="number" inputMode="decimal" step="0.001" min="0" max={item.qty_brought}
                            className={cn('input-field w-20 text-right', hasError && 'border-red-300')}
                            value={row?.qty_wasted ?? ''}
                            onChange={e => update(item.id, 'qty_wasted', e.target.value)}
                            placeholder="0"
                          />
                        )}
                      </td>

                      {/* Discount % */}
                      <td className="px-4 py-3.5 text-right">
                        {isReadOnly ? (
                          <span className="tabular-nums text-gray-600">
                            {item.discount_pct > 0 ? `${item.discount_pct}%` : '—'}
                          </span>
                        ) : (
                          <input
                            type="number" inputMode="decimal" step="0.1" min="0" max="100"
                            className={cn('input-field w-20 text-right', hasError && 'border-red-300')}
                            value={row?.discount_pct ?? ''}
                            onChange={e => update(item.id, 'discount_pct', e.target.value)}
                            placeholder="0"
                          />
                        )}
                      </td>

                      {/* Discount RM */}
                      <td className="px-4 py-3.5 text-right">
                        {isReadOnly ? (
                          <span className="tabular-nums text-gray-600">
                            {item.discount_amount > 0 ? formatCurrency(item.discount_amount) : '—'}
                          </span>
                        ) : (
                          <input
                            type="number" inputMode="decimal" step="0.01" min="0"
                            className={cn('input-field w-24 text-right', hasError && 'border-red-300')}
                            value={row?.discount_amount ?? ''}
                            onChange={e => update(item.id, 'discount_amount', e.target.value)}
                            placeholder="0.00"
                          />
                        )}
                      </td>

                      {/* Revenue */}
                      <td className="px-5 py-3.5 text-right">
                        <p className="tabular-nums font-medium text-gray-800">
                          {formatCurrency(itemRevenue)}
                        </p>
                        {(discPct > 0 || discAmt > 0) && (
                          <p className="text-xs text-gray-400 tabular-nums">
                            @ {formatCurrency(effPrice)}
                          </p>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </div>
          </>
        )}
      </div>

      {/* ── Footer: total + action ── */}
      <div className="card p-5 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs text-gray-500">
            {isReadOnly ? 'Total Revenue' : 'Estimated Revenue'}
          </p>
          <p className="text-xl font-bold text-gray-900 tabular-nums">
            {formatCurrency(completedRevenue)}
          </p>
        </div>

        {!isReadOnly && (
          <button
            onClick={handleComplete}
            disabled={saving || initialItems.length === 0}
            className="btn-primary min-w-[180px]"
          >
            {saving
              ? <Loader2 className="h-4 w-4 animate-spin" />
              : <CheckCircle2 className="h-4 w-4" />
            }
            {saving ? 'Completing…' : 'Complete Session'}
          </button>
        )}
      </div>
    </div>
  )
}
