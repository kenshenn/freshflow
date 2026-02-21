'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Store as StoreIcon, Plus, MapPin, TrendingUp, CalendarDays, X, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn, formatCurrency } from '@/lib/utils'
import type { Store, StoreType, Warehouse } from '@/types/database'

// ── Types ──────────────────────────────────────────────────────────────────

type SessionSummary = {
  id:            string
  store_id:      string
  status:        string
  total_revenue: number
  session_date:  string
}

interface Props {
  initialStores:   Store[]
  initialSessions: SessionSummary[]
}

// ── Helpers ────────────────────────────────────────────────────────────────

const STORE_TYPE_LABELS: Record<StoreType, string> = {
  night_market: 'Night Market',
  retail_shop:  'Retail Shop',
  kiosk:        'Kiosk',
  pop_up:       'Pop-Up',
  other:        'Other',
}

const STORE_TYPE_COLORS: Record<StoreType, string> = {
  night_market: 'bg-indigo-100 text-indigo-700',
  retail_shop:  'bg-emerald-100 text-emerald-700',
  kiosk:        'bg-amber-100 text-amber-700',
  pop_up:       'bg-pink-100 text-pink-700',
  other:        'bg-gray-100 text-gray-600',
}

const STORE_TYPES: StoreType[] = ['night_market', 'retail_shop', 'kiosk', 'pop_up', 'other']

// ── Component ──────────────────────────────────────────────────────────────

export default function StoreList({ initialStores, initialSessions }: Props) {
  const router   = useRouter()
  const supabase = createClient()

  const [stores,   setStores]   = useState<Store[]>(initialStores)
  const [sessions, setSessions] = useState<SessionSummary[]>(initialSessions)
  const [showForm, setShowForm] = useState(false)
  const [saving,   setSaving]   = useState(false)
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])

  // Form state
  const [form, setForm] = useState({
    name:                    '',
    type:                    'night_market' as StoreType,
    location:                '',
    warehouse_id:            '',
    retail_markup:           '1.30',
    shrinkage_tolerance_pct: '3.00',
    notes:                   '',
  })

  // ── KPI helpers ───────────────────────────────────────────────────────
  const totalStores   = stores.length
  const sessionsMonth = sessions.length
  const revenueMonth  = sessions.reduce((s, x) => s + (x.total_revenue ?? 0), 0)

  // ── Open form → load warehouses ───────────────────────────────────────
  async function openForm() {
    if (warehouses.length === 0) {
      const { data } = await supabase
        .from('warehouses')
        .select('*')
        .eq('is_active', true)
        .order('name')
      if (data) setWarehouses(data as Warehouse[])
    }
    setShowForm(true)
  }

  // ── Create store ──────────────────────────────────────────────────────
  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) { toast.error('Store name is required'); return }

    setSaving(true)
    try {
      const payload = {
        name:                    form.name.trim(),
        type:                    form.type,
        location:                form.location.trim() || null,
        warehouse_id:            form.warehouse_id || null,
        retail_markup:           parseFloat(form.retail_markup) || 1.3,
        shrinkage_tolerance_pct: parseFloat(form.shrinkage_tolerance_pct) || 3.0,
        notes:                   form.notes.trim() || null,
        is_active:               true,
      }
      const { data, error } = await supabase
        .from('stores')
        .insert(payload)
        .select('*, warehouse:warehouses(id, name, type)')
        .single()

      if (error) throw error

      setStores(prev => [...prev, data as unknown as Store].sort((a, b) => a.name.localeCompare(b.name)))
      setShowForm(false)
      setForm({ name: '', type: 'night_market', location: '', warehouse_id: '', retail_markup: '1.30', shrinkage_tolerance_pct: '3.00', notes: '' })
      toast.success(`Store "${data.name}" created`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create store')
    } finally {
      setSaving(false)
    }
  }

  // ── Per-store session stats ───────────────────────────────────────────
  function storeStats(storeId: string) {
    const s = sessions.filter(x => x.store_id === storeId)
    return {
      count:   s.length,
      revenue: s.reduce((t, x) => t + (x.total_revenue ?? 0), 0),
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-8">

      {/* ── Page header ── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-50 p-3">
            <StoreIcon className="h-6 w-6 text-brand-600" />
          </div>
          <div>
            <h1>Stores</h1>
            <p className="text-sm text-gray-500 mt-0.5">Manage B2C retail outlets and session reconciliation</p>
          </div>
        </div>
        <button onClick={openForm} className="btn-primary">
          <Plus className="h-4 w-4" />
          New Store
        </button>
      </div>

      {/* ── KPI cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard label="Total Stores"          value={totalStores}                  icon={<StoreIcon className="h-5 w-5 text-brand-500" />} />
        <KpiCard label="Sessions This Month"   value={sessionsMonth}                icon={<CalendarDays className="h-5 w-5 text-indigo-500" />} />
        <KpiCard label="B2C Revenue This Month" value={formatCurrency(revenueMonth)} icon={<TrendingUp className="h-5 w-5 text-emerald-500" />} isText />
      </div>

      {/* ── Inline create form ── */}
      {showForm && (
        <div className="card p-6 space-y-4 border-brand-200">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">New Store</h2>
            <button onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600">
              <X className="h-5 w-5" />
            </button>
          </div>
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="label">Store Name *</label>
              <input
                className="input-field"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Pasar Malam Taman Jaya"
              />
            </div>
            <div>
              <label className="label">Type *</label>
              <select
                className="input-field"
                value={form.type}
                onChange={e => setForm(f => ({ ...f, type: e.target.value as StoreType }))}
              >
                {STORE_TYPES.map(t => (
                  <option key={t} value={t}>{STORE_TYPE_LABELS[t]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Location</label>
              <input
                className="input-field"
                value={form.location}
                onChange={e => setForm(f => ({ ...f, location: e.target.value }))}
                placeholder="e.g. Taman Jaya, Petaling Jaya"
              />
            </div>
            <div>
              <label className="label">Assigned Warehouse (Vehicle)</label>
              <select
                className="input-field"
                value={form.warehouse_id}
                onChange={e => setForm(f => ({ ...f, warehouse_id: e.target.value }))}
              >
                <option value="">— None —</option>
                {warehouses.map(w => (
                  <option key={w.id} value={w.id}>{w.name} ({w.type})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Retail Markup (e.g. 1.30 = 30%)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                max="5"
                className="input-field"
                value={form.retail_markup}
                onChange={e => setForm(f => ({ ...f, retail_markup: e.target.value }))}
              />
            </div>
            <div>
              <label className="label">Shrinkage Tolerance %</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="50"
                className="input-field"
                value={form.shrinkage_tolerance_pct}
                onChange={e => setForm(f => ({ ...f, shrinkage_tolerance_pct: e.target.value }))}
                placeholder="3.0"
              />
              <p className="text-xs text-gray-400 mt-1">
                Unaccounted weight gap up to this % is auto-logged as natural shrinkage
              </p>
            </div>
            <div>
              <label className="label">Notes</label>
              <input
                className="input-field"
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Optional notes…"
              />
            </div>
            <div className="md:col-span-2 flex justify-end gap-3">
              <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary min-w-[120px]">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {saving ? 'Creating…' : 'Create Store'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Store cards grid ── */}
      {stores.length === 0 ? (
        <div className="card p-16 text-center text-gray-400">
          <StoreIcon className="h-12 w-12 mx-auto mb-3 text-gray-200" />
          <p className="font-medium">No stores yet</p>
          <p className="text-sm mt-1">Click "New Store" to get started</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {stores.map(store => {
            const stats = storeStats(store.id)
            type JoinedWarehouse = { name: string; type: string }
            const wh = store.warehouse as unknown as JoinedWarehouse | undefined

            return (
              <button
                key={store.id}
                onClick={() => router.push(`/stores/${store.id}`)}
                className="card p-5 text-left hover:border-brand-300 hover:shadow-sm transition-all group"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-gray-900 group-hover:text-brand-700 transition-colors truncate">
                        {store.name}
                      </h3>
                      <span className={cn('badge text-xs', STORE_TYPE_COLORS[store.type])}>
                        {STORE_TYPE_LABELS[store.type]}
                      </span>
                    </div>

                    {store.location && (
                      <p className="flex items-center gap-1 text-xs text-gray-500 mt-1">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {store.location}
                      </p>
                    )}

                    {wh && (
                      <p className="text-xs text-gray-400 mt-0.5">
                        Warehouse: {wh.name}
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-xs text-gray-400">Markup</p>
                    <p className="font-semibold text-sm text-gray-800">
                      {((store.retail_markup - 1) * 100).toFixed(0)}%
                    </p>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                  <span className="flex items-center gap-1">
                    <CalendarDays className="h-3 w-3" />
                    {stats.count} session{stats.count !== 1 ? 's' : ''} this month
                  </span>
                  <span className="font-medium text-gray-800">
                    {formatCurrency(stats.revenue)}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── KPI Card helper ────────────────────────────────────────────────────────

function KpiCard({
  label,
  value,
  icon,
  isText = false,
}: {
  label:   string
  value:   string | number
  icon:    React.ReactNode
  isText?: boolean
}) {
  return (
    <div className="card p-5 flex items-center gap-4">
      <div className="rounded-lg bg-gray-50 p-2.5">{icon}</div>
      <div>
        <p className="text-xs text-gray-500">{label}</p>
        <p className={cn('font-bold text-gray-900', isText ? 'text-base' : 'text-xl tabular-nums')}>
          {value}
        </p>
      </div>
    </div>
  )
}
