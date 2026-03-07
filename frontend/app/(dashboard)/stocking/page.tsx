'use client'

import { useState, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { Loader2, Save, Boxes, Wand2, Package, RefreshCw, AlertTriangle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { getAuthHeaders } from '@/lib/api'
import { cn, formatDate, formatCurrency } from '@/lib/utils'
import type { Product, Supplier, Warehouse, StockBatch, BatchStatus } from '@/types/database'

// ── Zod schema ────────────────────────────────────────────────────────────
const schema = z.object({
  batch_number:       z.string().min(1, 'Batch ID / DO number is required'),
  product_id:         z.string().uuid('Select a product'),
  supplier_id:        z.string().optional(),
  warehouse_id:       z.string().uuid('Select a warehouse'),
  initial_qty:        z.coerce.number().positive('Must be > 0'),
  weight_at_stocking: z.coerce.number().min(0).optional(),
  unit_cost:          z.coerce.number().min(0).optional(),
  stocking_date:      z.string().min(1, 'Date is required'),
  expiry_date:        z.string().optional(),
  notes:              z.string().optional(),
})

type FormValues = z.infer<typeof schema>

// ── Lookup maps ───────────────────────────────────────────────────────────
const WAREHOUSE_ICONS: Record<string, string> = {
  cold_room:   '❄',
  dry_storage: '📦',
  vehicle:     '🚚',
  other:       '•',
}

const STATUS_COLORS: Record<BatchStatus, string> = {
  active:     'text-green-700  bg-green-100',
  depleted:   'text-gray-500   bg-gray-100',
  expired:    'text-red-700    bg-red-100',
  wasted:     'text-orange-700 bg-orange-100',
  quarantine: 'text-purple-700 bg-purple-100',
}

// ── Helpers ───────────────────────────────────────────────────────────────
function makeBatchNumber(): string {
  const d    = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const rand = String(Math.floor(Math.random() * 9000) + 1000)
  return `BATCH-${d}-${rand}`
}

function expiryBadge(iso: string | null): { label: string; cls: string } {
  if (!iso) return { label: '', cls: '' }
  const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000)
  if (days < 0)   return { label: 'Expired',        cls: 'badge text-gray-500  bg-gray-100' }
  if (days === 0) return { label: 'Expires today',   cls: 'badge text-red-700   bg-red-100'  }
  if (days <= 3)  return { label: `${days}d left`,   cls: 'badge text-red-700   bg-red-100'  }
  if (days <= 7)  return { label: `${days}d left`,   cls: 'badge text-amber-700 bg-amber-100'}
  return              { label: `${days}d left`,       cls: 'badge text-green-700 bg-green-100'}
}

function getProductName(product: { name: string; name_bm?: string | null }): string {
  if (typeof document !== 'undefined') {
    const locale = document.cookie.split(';').find(c => c.trim().startsWith('locale='))?.split('=')?.[1]
    if (locale === 'ms' && product.name_bm) return product.name_bm
  }
  return product.name
}

// ════════════════════════════════════════════════════════════════════════
//  StockingPage
// ════════════════════════════════════════════════════════════════════════
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

export default function StockingPage() {
  const supabase      = createClient()
  const searchParams  = useSearchParams()
  const poId          = searchParams.get('po_id')
  const fromPO        = searchParams.get('from_po')

  const [products,      setProducts]      = useState<Product[]>([])
  const [suppliers,     setSuppliers]     = useState<Supplier[]>([])
  const [warehouses,    setWarehouses]    = useState<Warehouse[]>([])
  const [recentBatches, setRecentBatches] = useState<StockBatch[]>([])
  const [isSaving,      setIsSaving]      = useState(false)
  const [isBooting,     setIsBooting]     = useState(true)
  const [orgId,         setOrgId]         = useState<string | null>(null)

  // Quick-add product modal state
  const [showQuickAdd, setShowQuickAdd] = useState(false)
  const [quickName,    setQuickName]    = useState('')
  const [quickUom,     setQuickUom]     = useState('')
  const [quickPrice,   setQuickPrice]   = useState('')
  const [quickSaving,  setQuickSaving]  = useState(false)

  const today = new Date().toISOString().split('T')[0]

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { stocking_date: today, batch_number: makeBatchNumber() },
  })

  const { register, handleSubmit, watch, setValue, reset, formState: { errors } } = form

  const watchedProduct  = watch('product_id')
  const watchedStocking = watch('stocking_date')
  const watchedQty      = watch('initial_qty')
  const watchedCost     = watch('unit_cost')
  const watchedExpiry   = watch('expiry_date')

  const selectedProduct = products.find(p => p.id === watchedProduct) ?? null
  const totalValue      = watchedQty && watchedCost ? watchedQty * watchedCost : null

  const [avgBuyCost, setAvgBuyCost] = useState<number | null>(null)

  useEffect(() => {
    if (!watchedProduct) { setAvgBuyCost(null); return }
    async function fetchAvg() {
      const res = await fetch(
        `${BACKEND_URL}/api/price-history?product_id=${watchedProduct}&price_type=buy&days=7`,
        { headers: await getAuthHeaders() }
      )
      if (res.ok) {
        const data = await res.json()
        setAvgBuyCost(data.avg_buy_7d)
      }
    }
    fetchAvg()
  }, [watchedProduct]) // eslint-disable-line react-hooks/exhaustive-deps

  const costAlert = avgBuyCost !== null && watchedCost
    ? Number(watchedCost) > avgBuyCost * 1.15
    : false

  const shelfDays =
    watchedStocking && watchedExpiry
      ? Math.ceil(
          (new Date(watchedExpiry).getTime() - new Date(watchedStocking).getTime()) /
          86_400_000,
        )
      : null

  // ── Pre-fill from PO (when navigated from PO detail) ────────────────
  useEffect(() => {
    if (!poId) return
    async function prefillFromPO() {
      try {
        const res = await fetch(`${BACKEND_URL}/api/purchase-orders/${poId}`, {
          headers: await getAuthHeaders(),
        })
        if (!res.ok) return
        const po = await res.json()
        if (po.supplier_id) setValue('supplier_id', po.supplier_id)
        if (po.warehouse_id) setValue('warehouse_id', po.warehouse_id, { shouldValidate: true })
        // Pre-fill first unfully-received line's product
        const pending = (po.lines ?? []).find(
          (l: { ordered_qty: number; received_qty: number }) => l.ordered_qty > l.received_qty
        )
        if (pending) {
          setValue('product_id', pending.product_id, { shouldValidate: true })
          if (pending.unit_cost) setValue('unit_cost', pending.unit_cost)
        }
      } catch { /* silent */ }
    }
    prefillFromPO()
  }, [poId]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Pre-fill supplier + warehouse from PO (stock-from-PO shortcut) ──
  useEffect(() => {
    if (!fromPO) return
    async function prefillFromPOShortcut() {
      try {
        const res = await fetch(`${BACKEND_URL}/api/purchase-orders/${fromPO}`, {
          headers: await getAuthHeaders(),
        })
        if (!res.ok) return
        const po = await res.json()
        const supplierId  = po.supplier?.id  ?? po.supplier_id
        const warehouseId = po.warehouse?.id ?? po.warehouse_id
        if (supplierId)  setValue('supplier_id',  supplierId)
        if (warehouseId) setValue('warehouse_id', warehouseId, { shouldValidate: true })
        toast.info(`Pre-filled from PO ${po.po_number}`)
      } catch { /* silent */ }
    }
    prefillFromPOShortcut()
  }, [fromPO]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Load reference data on mount ────────────────────────────────────
  useEffect(() => {
    async function boot() {
      const [{ data: p }, { data: s }, { data: w }, { data: fetchedOrgId }] = await Promise.all([
        supabase.from('products').select('*').eq('is_active', true).order('name'),
        supabase.from('suppliers').select('*').eq('is_active', true).order('name'),
        supabase.from('warehouses').select('*').eq('is_active', true).order('name'),
        supabase.rpc('get_my_org_id'),
      ])
      if (p) setProducts(p as Product[])
      if (s) setSuppliers(s as Supplier[])
      if (w) setWarehouses(w as Warehouse[])
      if (fetchedOrgId) setOrgId(fetchedOrgId)
      setIsBooting(false)
      await refreshBatches()
    }
    boot()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Auto-fill expiry from product shelf life ──────────────────────
  useEffect(() => {
    if (!selectedProduct?.shelf_life_days) return
    const base = watchedStocking ? new Date(watchedStocking) : new Date()
    base.setDate(base.getDate() + selectedProduct.shelf_life_days)
    setValue('expiry_date', base.toISOString().split('T')[0], { shouldValidate: true })
  }, [watchedProduct, watchedStocking]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Refresh recent arrivals ───────────────────────────────────────
  async function refreshBatches() {
    const { data } = await supabase
      .from('stock_batches')
      .select(`
        *,
        product:products(name, unit_of_measure),
        supplier:suppliers(name),
        warehouse:warehouses(name, type)
      `)
      .order('created_at', { ascending: false })
      .limit(12)
    if (data) setRecentBatches(data as unknown as StockBatch[])
  }

  // ── Quick-add product ─────────────────────────────────────────────
  async function handleQuickAddProduct() {
    if (!quickName.trim() || !quickUom.trim() || !quickPrice) return
    if (!orgId) { toast.error('Organisation not loaded — please reload'); return }
    setQuickSaving(true)
    try {
      const { data, error } = await supabase.from('products').insert({
        org_id:          orgId,
        name:            quickName.trim(),
        unit_of_measure: quickUom.trim(),
        standard_price:  parseFloat(quickPrice),
        category:        'General',
      }).select().single()
      if (error) throw error
      setProducts(prev => [...prev, data as Product])
      setValue('product_id', data.id)
      setShowQuickAdd(false)
      setQuickName(''); setQuickUom(''); setQuickPrice('')
      toast.success('Product added')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add product')
    } finally {
      setQuickSaving(false)
    }
  }

  // ── Submit ────────────────────────────────────────────────────────
  async function onSubmit(values: FormValues) {
    setIsSaving(true)
    try {
      const { data: orgId } = await supabase.rpc('get_my_org_id')
      if (!orgId) { toast.error('No organisation found — please reload'); return }

      const { data: batch, error: bErr } = await supabase
        .from('stock_batches')
        .insert({
          batch_number:       values.batch_number,
          product_id:         values.product_id,
          supplier_id:        values.supplier_id || null,
          warehouse_id:       values.warehouse_id,
          initial_qty:        values.initial_qty,
          current_qty:        values.initial_qty,
          weight_at_stocking: values.weight_at_stocking || null,
          current_weight:     values.weight_at_stocking || null,
          unit_cost:          values.unit_cost || null,
          stocking_date:      values.stocking_date,
          expiry_date:        values.expiry_date || null,
          notes:              values.notes || null,
          status:             'active',
          org_id:             orgId,
        })
        .select()
        .single()

      if (bErr) throw bErr

      await supabase.from('inventory_logs').insert({
        batch_id:      batch.id,
        log_type:      'IN',
        qty_change:    values.initial_qty,
        weight_change: values.weight_at_stocking || null,
        reason:        `Stock receipt — ${values.batch_number}`,
        org_id:        orgId,
      })

      toast.success(`Batch ${values.batch_number} received and logged`)
      reset({ stocking_date: today, batch_number: makeBatchNumber() })
      await refreshBatches()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save batch')
    } finally {
      setIsSaving(false)
    }
  }

  // ════════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-8">

      {/* Page header */}
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-brand-50 p-3">
          <Boxes className="h-6 w-6 text-brand-600" />
        </div>
        <div>
          <h1>Receiving &amp; Stocking</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Record a new stock arrival. Each entry creates an immutable&nbsp;
            <code className="text-xs bg-gray-100 rounded px-1 font-mono">IN</code> audit log.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">

        {/* ══ Batch entry form ══════════════════════════════════════════ */}
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="lg:col-span-2 card p-6 space-y-6"
        >
          <h2 className="text-base font-semibold">New Batch Receipt</h2>

          {/* ── Section 1: Batch identity ── */}
          <section className="space-y-4">
            <SectionLabel>Batch Identity</SectionLabel>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

              {/* Batch number + auto-generate */}
              <div className="md:col-span-2">
                <label className="label">Batch ID / DO Number *</label>
                <div className="flex gap-2">
                  <input
                    {...register('batch_number')}
                    className="input-field flex-1 font-mono"
                    placeholder="e.g. DO-2025-001"
                  />
                  <button
                    type="button"
                    onClick={() => setValue('batch_number', makeBatchNumber())}
                    aria-label="Auto-generate batch number"
                    className="btn-secondary px-3 shrink-0"
                    title="Auto-generate batch number"
                  >
                    <Wand2 className="h-4 w-4" />
                  </button>
                </div>
                {errors.batch_number && (
                  <FieldError>{errors.batch_number.message}</FieldError>
                )}
              </div>

              {/* Date received */}
              <div>
                <label className="label">Date Received *</label>
                <input type="date" {...register('stocking_date')} className="input-field" />
                {errors.stocking_date && (
                  <FieldError>{errors.stocking_date.message}</FieldError>
                )}
              </div>

              {/* Expiry date */}
              <div>
                <label className="label">Expiry Date</label>
                <input type="date" {...register('expiry_date')} className="input-field" />
                {shelfDays !== null ? (
                  <p className={cn(
                    'text-xs mt-1 font-medium',
                    shelfDays < 0  ? 'text-red-500'   :
                    shelfDays <= 3 ? 'text-red-500'   :
                    shelfDays <= 7 ? 'text-amber-600' :
                    'text-green-600',
                  )}>
                    {shelfDays < 0
                      ? '⚠ Expiry is before stocking date'
                      : `${shelfDays} day${shelfDays !== 1 ? 's' : ''} shelf life`
                    }
                  </p>
                ) : (
                  <p className="text-xs text-gray-400 mt-1">
                    Auto-filled from product shelf life
                  </p>
                )}
              </div>
            </div>
          </section>

          <Divider />

          {/* ── Section 2: Product & supplier ── */}
          <section className="space-y-4">
            <SectionLabel>Product &amp; Supplier</SectionLabel>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="label">Product *</label>
                <select {...register('product_id')} className="input-field">
                  <option value="">— Select product —</option>
                  {(() => {
                    const groups = new Map<string, Product[]>()
                    for (const p of products) {
                      const key = p.category ?? ''
                      if (!groups.has(key)) groups.set(key, [])
                      groups.get(key)!.push(p)
                    }
                    return Array.from(groups.entries()).map(([cat, prods]) => (
                      <optgroup key={cat} label={cat || 'Uncategorized'}>
                        {prods.map(p => (
                          <option key={p.id} value={p.id}>{p.sku} – {getProductName(p)}</option>
                        ))}
                      </optgroup>
                    ))
                  })()}
                </select>
                {errors.product_id && (
                  <FieldError>{errors.product_id.message}</FieldError>
                )}
                <button
                  type="button"
                  onClick={() => setShowQuickAdd(true)}
                  className="text-xs text-brand-600 hover:underline mt-1"
                >
                  ＋ Add new product
                </button>
              </div>

              <div>
                <label className="label">Supplier</label>
                <select {...register('supplier_id')} className="input-field">
                  <option value="">— Select supplier —</option>
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Product info panel */}
            {selectedProduct && (
              <div className="rounded-xl bg-brand-50 border border-brand-100 p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Package className="h-4 w-4 text-brand-600" />
                  <p className="text-sm font-semibold text-brand-900">
                    {selectedProduct.name}
                    {selectedProduct.name_bm && (
                      <span className="ml-2 font-normal text-brand-500 text-xs">
                        ({selectedProduct.name_bm})
                      </span>
                    )}
                  </p>
                </div>
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2.5 text-xs">
                  <InfoItem label="SKU"          value={selectedProduct.sku}             mono />
                  <InfoItem label="Unit"          value={selectedProduct.unit_of_measure}      />
                  <InfoItem label="Category"      value={selectedProduct.category ?? '—'}      />
                  <InfoItem label="Std. Price"    value={formatCurrency(selectedProduct.standard_price)} />
                  <InfoItem
                    label="SST"
                    value={selectedProduct.sst_applicable ? `${selectedProduct.sst_rate}%` : 'Exempt'}
                  />
                  <InfoItem label="MSIC"          value={selectedProduct.msic_code}       mono />
                  {selectedProduct.shelf_life_days != null && (
                    <InfoItem label="Shelf Life"  value={`${selectedProduct.shelf_life_days} days`} />
                  )}
                  <InfoItem
                    label="Min Stock Alert"
                    value={`${selectedProduct.min_stock_alert} ${selectedProduct.unit_of_measure}`}
                  />
                  {selectedProduct.is_sold_by_weight && (
                    <InfoItem label="Sold by"     value="Weight (KG)" />
                  )}
                </dl>
              </div>
            )}
          </section>

          <Divider />

          {/* ── Section 3: Quantities & cost ── */}
          <section className="space-y-4">
            <SectionLabel>Quantities &amp; Cost</SectionLabel>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

              <div>
                <label className="label">Warehouse / Location *</label>
                <select {...register('warehouse_id')} className="input-field">
                  <option value="">— Select warehouse —</option>
                  {warehouses.map(w => (
                    <option key={w.id} value={w.id}>
                      {WAREHOUSE_ICONS[w.type] ?? '•'} {w.name}
                    </option>
                  ))}
                </select>
                {errors.warehouse_id && (
                  <FieldError>{errors.warehouse_id.message}</FieldError>
                )}
              </div>

              <div>
                <label className="label">
                  Qty{selectedProduct ? ` (${selectedProduct.unit_of_measure})` : ''} *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.001"
                  min="0"
                  {...register('initial_qty')}
                  className="input-field"
                  placeholder="0.000"
                />
                {errors.initial_qty && (
                  <FieldError>{errors.initial_qty.message}</FieldError>
                )}
              </div>

              <div>
                <label className="label">
                  Weight (KG){selectedProduct?.is_sold_by_weight ? ' *' : ''}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.001"
                  min="0"
                  {...register('weight_at_stocking')}
                  className="input-field"
                  placeholder="0.000"
                />
              </div>

              <div>
                <label className="label">Unit Cost (MYR)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.0001"
                  min="0"
                  {...register('unit_cost')}
                  className="input-field"
                  placeholder="0.0000"
                />
                {costAlert && avgBuyCost && (
                  <p className="text-xs text-amber-700 flex items-center gap-1 mt-1">
                    <AlertTriangle className="h-3 w-3" />
                    Cost is {Math.round(((Number(watchedCost) - avgBuyCost) / avgBuyCost) * 100)}% above the 7-day avg (RM {avgBuyCost.toFixed(4)})
                  </p>
                )}
              </div>

              {/* Running total */}
              {totalValue !== null && (
                <div className="md:col-span-2 flex items-end">
                  <div className="w-full rounded-lg border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm">
                    <span className="text-gray-500">Total Stock Value: </span>
                    <span className="font-semibold text-gray-900 tabular-nums">
                      {formatCurrency(totalValue)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </section>

          <Divider />

          {/* Notes */}
          <div>
            <label className="label">Notes / Remarks</label>
            <textarea
              {...register('notes')}
              rows={2}
              className="input-field"
              placeholder="Temperature on arrival, condition, DO reference…"
            />
          </div>

          {/* Submit */}
          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={isSaving || isBooting}
              className="btn-primary min-w-[160px]"
            >
              {isSaving
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <Save className="h-4 w-4" />
              }
              {isSaving ? 'Saving…' : 'Record Arrival'}
            </button>
          </div>
        </form>

        {/* ══ Recent arrivals sidebar ══════════════════════════════════ */}
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Arrivals</h2>
            <button
              type="button"
              onClick={refreshBatches}
              aria-label="Refresh recent arrivals"
              title="Refresh"
              className="text-gray-400 hover:text-gray-600 transition-colors p-1"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentBatches.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-10">No batches recorded yet</p>
          ) : (
            <div className="space-y-2.5">
              {recentBatches.map(b => {
                type JoinedProduct  = { name: string; unit_of_measure: string }
                type JoinedSupplier = { name: string }
                type JoinedWarehouse= { name: string; type: string }

                const prod = b.product   as unknown as JoinedProduct   | undefined
                const supp = b.supplier  as unknown as JoinedSupplier  | undefined
                const wh   = b.warehouse as unknown as JoinedWarehouse | undefined
                const exp  = expiryBadge(b.expiry_date)

                return (
                  <div
                    key={b.id}
                    className="rounded-lg border border-gray-100 p-3 space-y-1.5 hover:border-gray-200 transition-colors"
                  >
                    {/* Batch # + status badge */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-medium text-gray-800 truncate">
                        {b.batch_number}
                      </span>
                      <span className={cn('badge shrink-0', STATUS_COLORS[b.status])}>
                        {b.status}
                      </span>
                    </div>

                    {/* Product name */}
                    <p className="text-xs font-medium text-gray-700 truncate">
                      {prod?.name ?? '—'}
                    </p>

                    {/* Supplier · Warehouse */}
                    <p className="text-xs text-gray-400 truncate">
                      {[
                        supp?.name,
                        wh && `${WAREHOUSE_ICONS[wh.type] ?? ''} ${wh.name}`.trim(),
                      ]
                        .filter(Boolean)
                        .join(' · ')
                      }
                    </p>

                    {/* Date, qty, expiry */}
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-gray-400">{formatDate(b.stocking_date)}</span>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums font-medium text-gray-700">
                          {b.current_qty}
                          {prod?.unit_of_measure && (
                            <span className="text-gray-400 ml-0.5">{prod.unit_of_measure}</span>
                          )}
                        </span>
                        {exp.label && (
                          <span className={exp.cls}>{exp.label}</span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

      </div>

      {/* ── Quick-add product modal ── */}
      {showQuickAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-base font-semibold">Add New Product</h3>

            <div>
              <label className="label">Name *</label>
              <input
                type="text"
                value={quickName}
                onChange={e => setQuickName(e.target.value)}
                className="input-field"
                placeholder="e.g. Red Apple"
                autoFocus
              />
            </div>

            <div>
              <label className="label">Unit of Measure *</label>
              <input
                type="text"
                value={quickUom}
                onChange={e => setQuickUom(e.target.value)}
                className="input-field"
                placeholder="kg / pcs / box"
              />
            </div>

            <div>
              <label className="label">Standard Price (MYR) *</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={quickPrice}
                onChange={e => setQuickPrice(e.target.value)}
                className="input-field"
                placeholder="0.00"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => { setShowQuickAdd(false); setQuickName(''); setQuickUom(''); setQuickPrice('') }}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleQuickAddProduct}
                disabled={quickSaving || !quickName.trim() || !quickUom.trim() || !quickPrice}
                className="btn-primary"
              >
                {quickSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Product
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* ─── Tiny layout helpers (used only in this file) ───────────────────── */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">{children}</p>
  )
}

function Divider() {
  return <hr className="border-gray-100" />
}

function FieldError({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-red-500 mt-1">{children}</p>
}

function InfoItem({
  label,
  value,
  mono,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div>
      <dt className="text-brand-600 font-medium">{label}</dt>
      <dd className={cn('text-brand-900 mt-0.5', mono && 'font-mono')}>{value}</dd>
    </div>
  )
}
