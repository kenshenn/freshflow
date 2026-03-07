'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Plus, Trash2, Wand2, Loader2, Sparkles, BarChart2 } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { getAuthHeaders } from '@/lib/api'
import { formatCurrency } from '@/lib/utils'
import type { Supplier, Warehouse, Product } from '@/types/database'
import SupplierComparisonModal from '@/components/purchase-orders/SupplierComparisonModal'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

function makePONumber(): string {
  const d    = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const rand = String(Math.floor(Math.random() * 9000) + 1000)
  return `PO-${d}-${rand}`
}

interface POLine {
  _key:       string
  product_id: string
  ordered_qty: string
  unit_cost:   string
}

function newLine(): POLine {
  return { _key: crypto.randomUUID(), product_id: '', ordered_qty: '', unit_cost: '' }
}

export default function NewPurchaseOrderPage() {
  const router   = useRouter()
  const supabase = createClient()

  const [suppliers,  setSuppliers]  = useState<Supplier[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [products,   setProducts]   = useState<Product[]>([])
  const [booting,    setBooting]    = useState(true)

  const today = new Date().toISOString().split('T')[0]

  const [poNumber,      setPoNumber]      = useState(makePONumber)
  const [supplierId,    setSupplierId]    = useState('')
  const [warehouseId,   setWarehouseId]   = useState('')
  const [orderDate,     setOrderDate]     = useState(today)
  const [expectedDate,  setExpectedDate]  = useState('')
  const [notes,         setNotes]         = useState('')
  const [lines,         setLines]         = useState<POLine[]>([newLine()])
  const [saving,        setSaving]        = useState(false)
  const [aiLoading,     setAiLoading]     = useState(false)
  const [aiSummary,     setAiSummary]     = useState<string | null>(null)
  const [showComparison,    setShowComparison]    = useState(false)
  const [comparisonProduct, setComparisonProduct] = useState<{ id: string; name: string } | null>(null)

  useEffect(() => {
    async function boot() {
      const [{ data: s }, { data: w }, { data: p }] = await Promise.all([
        supabase.from('suppliers').select('*').eq('is_active', true).order('name'),
        supabase.from('warehouses').select('*').eq('is_active', true).order('name'),
        supabase.from('products').select('id,name,sku,unit_of_measure').eq('is_active', true).order('name'),
      ])
      if (s) setSuppliers(s as Supplier[])
      if (w) setWarehouses(w as Warehouse[])
      if (p) setProducts(p as Product[])
      setBooting(false)
    }
    boot()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function updateLine(key: string, field: keyof POLine, value: string) {
    setLines(prev => prev.map(l => l._key === key ? { ...l, [field]: value } : l))
  }

  function removeLine(key: string) {
    setLines(prev => prev.filter(l => l._key !== key))
  }

  const totalAmount = lines.reduce((sum, l) => {
    const qty  = parseFloat(l.ordered_qty) || 0
    const cost = parseFloat(l.unit_cost)   || 0
    return sum + qty * cost
  }, 0)

  async function handleAISuggest() {
    setAiLoading(true)
    setAiSummary(null)
    try {
      const res = await fetch(`${BACKEND_URL}/api/ai/purchase-suggestion`, {
        method:  'POST',
        headers: await getAuthHeaders(),
      })
      if (!res.ok) throw new Error('AI suggestion failed')
      const data = await res.json()

      // Map suggestions → line items
      const suggested: POLine[] = (data.suggestions ?? [])
        .filter((s: { product_id?: string }) => s.product_id)
        .map((s: { product_id: string; suggested_qty: number; estimated_unit_cost?: number | null }) => ({
          _key:        crypto.randomUUID(),
          product_id:  s.product_id,
          ordered_qty: String(s.suggested_qty ?? ''),
          unit_cost:   s.estimated_unit_cost != null ? String(s.estimated_unit_cost) : '',
        }))

      if (suggested.length > 0) {
        setLines(suggested)
        toast.success(`AI suggested ${suggested.length} item${suggested.length !== 1 ? 's' : ''}`)
      } else {
        toast.info('No urgent purchases needed based on current stock levels')
      }
      if (data.summary) setAiSummary(data.summary)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI suggestion failed')
    } finally {
      setAiLoading(false)
    }
  }

  function handleSelectSupplier(supplierId: string, _name: string, avgCost: number | null) {
    setSupplierId(supplierId)
    if (comparisonProduct && avgCost !== null) {
      setLines(prev => prev.map(l =>
        l.product_id === comparisonProduct.id && !l.unit_cost
          ? { ...l, unit_cost: String(avgCost) }
          : l
      ))
    }
    setShowComparison(false)
    setComparisonProduct(null)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!supplierId)          { toast.error('Please select a supplier');   return }
    if (lines.length === 0)   { toast.error('Add at least one line item'); return }
    if (lines.some(l => !l.product_id || !l.ordered_qty)) {
      toast.error('Fill in product and quantity for all lines')
      return
    }

    setSaving(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/purchase-orders/`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({
          po_number:     poNumber,
          supplier_id:   supplierId,
          warehouse_id:  warehouseId || null,
          order_date:    orderDate,
          expected_date: expectedDate || null,
          notes:         notes || null,
          lines: lines.map((l, i) => ({
            product_id:  l.product_id,
            ordered_qty: parseFloat(l.ordered_qty),
            unit_cost:   l.unit_cost ? parseFloat(l.unit_cost) : null,
            sort_order:  i,
          })),
        }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.detail ?? 'Failed to create purchase order')
      }

      const data = await res.json()
      toast.success(`PO ${poNumber} created`)
      router.push(`/purchase-orders/${data.id}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create PO')
    } finally {
      setSaving(false)
    }
  }

  if (booting) {
    return <div className="py-16 text-center text-gray-400 text-sm">Loading…</div>
  }

  return (
    <div className="space-y-6 max-w-4xl">

      {/* Header */}
      <div className="flex items-center gap-3">
        <Link href="/purchase-orders" className="text-gray-400 hover:text-gray-700 transition-colors" aria-label="Back to purchase orders">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">New Purchase Order</h1>
          <p className="text-sm text-gray-500 mt-0.5">Order stock from a supplier</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">

        {/* ── PO Details ──────────────────────────────────────────────── */}
        <div className="card p-6 space-y-4">
          <h2 className="text-base font-semibold text-gray-900">Order Details</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

            {/* PO Number */}
            <div>
              <label className="label">PO Number *</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={poNumber}
                  onChange={e => setPoNumber(e.target.value)}
                  className="input-field flex-1 font-mono"
                  required
                />
                <button
                  type="button"
                  onClick={() => setPoNumber(makePONumber())}
                  aria-label="Auto-generate PO number"
                  className="btn-secondary px-3 shrink-0"
                >
                  <Wand2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Supplier */}
            <div>
              <label className="label">Supplier *</label>
              <select
                value={supplierId}
                onChange={e => setSupplierId(e.target.value)}
                className="input-field"
                required
              >
                <option value="">— Select supplier —</option>
                {suppliers.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => { setComparisonProduct(null); setShowComparison(true) }}
                className="mt-1 text-xs text-brand-600 hover:underline flex items-center gap-1"
              >
                <BarChart2 className="h-3 w-3" /> Compare suppliers
              </button>
            </div>

            {/* Warehouse */}
            <div>
              <label className="label">Deliver to Warehouse</label>
              <select
                value={warehouseId}
                onChange={e => setWarehouseId(e.target.value)}
                className="input-field"
              >
                <option value="">— Select warehouse —</option>
                {warehouses.map(w => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>

            {/* Order Date */}
            <div>
              <label className="label">Order Date *</label>
              <input
                type="date"
                value={orderDate}
                onChange={e => setOrderDate(e.target.value)}
                className="input-field"
                required
              />
            </div>

            {/* Expected Date */}
            <div>
              <label className="label">Expected Delivery Date</label>
              <input
                type="date"
                value={expectedDate}
                onChange={e => setExpectedDate(e.target.value)}
                className="input-field"
              />
            </div>

            {/* Notes */}
            <div className="sm:col-span-2">
              <label className="label">Notes / Remarks</label>
              <textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                rows={2}
                className="input-field"
                placeholder="Delivery instructions, quality requirements…"
              />
            </div>
          </div>
        </div>

        {/* ── AI Summary banner ────────────────────────────────────────── */}
        {aiSummary && (
          <div className="rounded-xl border border-brand-100 bg-brand-50 p-4 flex gap-3">
            <Sparkles className="h-4 w-4 text-brand-500 shrink-0 mt-0.5" />
            <p className="text-sm text-brand-800 leading-relaxed">{aiSummary}</p>
          </div>
        )}

        {/* ── Line Items ───────────────────────────────────────────────── */}
        <div className="card overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-base font-semibold text-gray-900">Line Items</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleAISuggest}
                disabled={aiLoading}
                className="btn-secondary flex items-center gap-1.5 text-sm text-brand-700 border-brand-200 hover:bg-brand-50 disabled:opacity-60"
              >
                {aiLoading
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : <Sparkles className="h-4 w-4" />
                }
                {aiLoading ? 'Analysing…' : 'AI Suggest'}
              </button>
              <button
                type="button"
                onClick={() => setLines(prev => [...prev, newLine()])}
                className="btn-secondary flex items-center gap-1.5 text-sm"
              >
                <Plus className="h-4 w-4" /> Add Line
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Purchase order line items</caption>
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Product</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider w-32">Qty</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider w-36">Unit Cost (MYR)</th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider w-32">Line Total</th>
                  <th className="px-2 py-2.5 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {lines.map((line) => {
                  const lineTotal = (parseFloat(line.ordered_qty) || 0) * (parseFloat(line.unit_cost) || 0)
                  const prod = products.find(p => p.id === line.product_id)
                  return (
                    <tr key={line._key}>
                      <td className="px-4 py-2">
                        <select
                          value={line.product_id}
                          onChange={e => updateLine(line._key, 'product_id', e.target.value)}
                          className="input-field"
                          required
                        >
                          <option value="">— Select product —</option>
                          {(() => {
                            const groups = new Map<string, typeof products>()
                            for (const p of products) {
                              const key = p.category ?? ''
                              if (!groups.has(key)) groups.set(key, [])
                              groups.get(key)!.push(p)
                            }
                            return Array.from(groups.entries()).map(([cat, prods]) => (
                              <optgroup key={cat} label={cat || 'Uncategorized'}>
                                {prods.map(p => (
                                  <option key={p.id} value={p.id}>{p.name}</option>
                                ))}
                              </optgroup>
                            ))
                          })()}
                        </select>
                        {line.product_id && (
                          <button
                            type="button"
                            onClick={() => {
                              const prod = products.find(p => p.id === line.product_id)
                              setComparisonProduct({ id: line.product_id, name: prod?.name ?? '' })
                              setShowComparison(true)
                            }}
                            className="mt-1 text-[10px] text-brand-600 hover:underline flex items-center gap-0.5"
                            title="Compare suppliers for this product"
                          >
                            <BarChart2 className="h-3 w-3" /> Compare
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.001"
                            min="0.001"
                            value={line.ordered_qty}
                            onChange={e => updateLine(line._key, 'ordered_qty', e.target.value)}
                            className="input-field w-24"
                            placeholder="0.000"
                            required
                          />
                          {prod && <span className="text-xs text-gray-400 shrink-0">{prod.unit_of_measure}</span>}
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.0001"
                          min="0"
                          value={line.unit_cost}
                          onChange={e => updateLine(line._key, 'unit_cost', e.target.value)}
                          className="input-field w-28"
                          placeholder="0.0000"
                        />
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums font-medium text-gray-900">
                        {lineTotal > 0 ? formatCurrency(lineTotal) : '—'}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeLine(line._key)}
                          disabled={lines.length === 1}
                          aria-label="Remove line"
                          className="text-gray-300 hover:text-red-500 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="border-t border-gray-200 bg-gray-50">
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-right text-sm font-semibold text-gray-700">
                    Total Order Amount
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums font-bold text-gray-900">
                    {formatCurrency(totalAmount)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Submit */}
        <div className="flex justify-end gap-3">
          <Link href="/purchase-orders" className="btn-secondary">Cancel</Link>
          <button type="submit" disabled={saving} className="btn-primary min-w-[160px]">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {saving ? 'Creating…' : 'Create Purchase Order'}
          </button>
        </div>

      </form>

      {showComparison && (
        <SupplierComparisonModal
          productId={comparisonProduct?.id}
          productName={comparisonProduct?.name}
          onSelect={handleSelectSupplier}
          onClose={() => { setShowComparison(false); setComparisonProduct(null) }}
        />
      )}
    </div>
  )
}
