'use client'

/**
 * FreshFlow — CreateInvoiceForm
 * Full invoice creation with FEFO batch selection, SST calculation,
 * and integrated LHDN MyInvois e-Invoice submission.
 */

import { useState, useEffect, useCallback } from 'react'
import { useForm, useFieldArray, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Trash2, Send, Save, AlertCircle, AlertTriangle, CheckCircle2, Loader2, Wand2 } from 'lucide-react'

import { createClient } from '@/lib/supabase/client'
import { buildLHDNPayload, validateLHDNPayload } from '@/lib/lhdn/builder'
import { formatCurrency, generateInvoiceNumber } from '@/lib/utils'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'
import { UNIT_CODES } from '@/types/lhdn'
import type { Customer, Product, FEFOStockRow } from '@/types/database'
import type { LHDNBuilderInput } from '@/types/lhdn'

import LHDNSubmitButton from './LHDNSubmitButton'
import InvoiceStatusBadge from './InvoiceStatusBadge'

// ─────────────────────────────────────────────────────────────────
// Zod Schema
// ─────────────────────────────────────────────────────────────────

const lineSchema = z.object({
  product_id:       z.string().uuid('Select a product'),
  batch_id:         z.string().uuid().optional(),
  description:      z.string().min(1, 'Description is required'),
  quantity:         z.coerce.number().positive('Must be > 0'),
  unit_of_measure:  z.enum(['KG', 'UNIT', 'CRATE', 'BOX', 'BUNDLE']),
  weight_kg:        z.coerce.number().min(0).optional(),
  unit_price:       z.coerce.number().positive('Must be > 0'),
  discount_pct:     z.coerce.number().min(0).max(100).default(0),
  sst_applicable:   z.boolean(),
  sst_rate:         z.coerce.number().min(0).max(100),
  msic_code:        z.string().length(5).default('46310'),
  classification_code: z.string().default('004'),
})

const invoiceSchema = z.object({
  customer_id:   z.string().uuid('Select a customer'),
  invoice_date:  z.string().min(1),
  due_date:      z.string().optional(),
  notes:         z.string().optional(),
  lines:         z.array(lineSchema).min(1, 'Add at least one line item'),
})

type InvoiceFormValues = z.infer<typeof invoiceSchema>

// ─────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────

interface LineCalculation {
  gross:         number
  discountAmount: number
  subtotal:      number
  sstAmount:     number
  lineTotal:     number
}

interface InvoiceTotals {
  subtotal:       number
  totalDiscount:  number
  totalExclTax:   number
  taxAmount:      number
  totalInclTax:   number
}

// ─────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────

function calcLine(qty: number, unitPrice: number, sstApplicable: boolean, sstRate: number, discountPct = 0): LineCalculation {
  const gross          = parseFloat((qty * unitPrice).toFixed(2))
  const discountAmount = parseFloat((gross * discountPct / 100).toFixed(2))
  const subtotal       = parseFloat((gross - discountAmount).toFixed(2))
  const sstAmount      = sstApplicable ? parseFloat((subtotal * sstRate / 100).toFixed(2)) : 0
  return { gross, discountAmount, subtotal, sstAmount, lineTotal: subtotal + sstAmount }
}

function calcTotals(lines: InvoiceFormValues['lines']): InvoiceTotals {
  let subtotal = 0, totalDiscount = 0, taxAmount = 0
  lines.forEach(l => {
    const c = calcLine(l.quantity, l.unit_price, l.sst_applicable, l.sst_rate, l.discount_pct ?? 0)
    subtotal      += c.subtotal
    totalDiscount += c.discountAmount
    taxAmount     += c.sstAmount
  })
  return {
    subtotal:      parseFloat(subtotal.toFixed(2)),
    totalDiscount: parseFloat(totalDiscount.toFixed(2)),
    totalExclTax:  parseFloat(subtotal.toFixed(2)),
    taxAmount:     parseFloat(taxAmount.toFixed(2)),
    totalInclTax:  parseFloat((subtotal + taxAmount).toFixed(2)),
  }
}

// ─────────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────────

interface CreateInvoiceFormProps {
  /** Pre-populate if editing an existing draft */
  initialData?: Partial<InvoiceFormValues>
  /** Called after successful save */
  onSaved?: (invoiceId: string) => void
  /** Pre-fill first line item with a product (from quick-sell shortcut) */
  prefillProductId?: string
  prefillBatchId?:   string
}

export default function CreateInvoiceForm({ initialData, onSaved, prefillProductId, prefillBatchId }: CreateInvoiceFormProps) {
  const router   = useRouter()
  const supabase = createClient()

  // ── Remote data ──────────────────────────────────────────────
  const [customers, setCustomers]   = useState<Customer[]>([])
  const [products,  setProducts]    = useState<Product[]>([])
  const [fefoStock, setFefoStock]   = useState<FEFOStockRow[]>([])

  // ── UI state ─────────────────────────────────────────────────
  const [isSaving,         setIsSaving]         = useState(false)
  const [lhdnStatus,       setLhdnStatus]       = useState<string>('draft')
  const [savedId,          setSavedId]          = useState<string | null>(null)
  const [lhdnErrors,       setLhdnErrors]       = useState<string[]>([])
  const [priceSuggestions, setPriceSuggestions] = useState<Record<number, { suggested_price: number; reasoning: string; confidence: string }>>({})
  const [fetchingPrice,    setFetchingPrice]    = useState<Record<number, boolean>>({})

  // ── Form ─────────────────────────────────────────────────────
  const today = new Date().toISOString().split('T')[0]

  const form = useForm<InvoiceFormValues>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: {
      invoice_date: today,
      lines: [{
        product_id: '', description: '', quantity: 1,
        unit_of_measure: 'KG', unit_price: 0,
        sst_applicable: false, sst_rate: 0,
        msic_code: '46310', classification_code: '004',
      }],
      ...initialData,
    },
  })

  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'lines' })
  const watchedLines    = form.watch('lines')
  const watchedCustomer = form.watch('customer_id')
  const totals          = calcTotals(watchedLines ?? [])

  // ── Load reference data ───────────────────────────────────────
  useEffect(() => {
    async function loadData() {
      const [{ data: c }, { data: p }, { data: f }] = await Promise.all([
        supabase.from('customers').select('*').eq('is_active', true).order('name'),
        supabase.from('products').select('*').eq('is_active', true).order('name'),
        supabase.from('fefo_stock_view').select('*'),
      ])
      if (c) setCustomers(c as Customer[])
      if (p) setProducts(p as Product[])
      if (f) setFefoStock(f as FEFOStockRow[])
    }
    loadData()
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps

  // ── QW-A7c: Prefill first line from URL params (quick-sell shortcut) ──
  const prefillApplied = useState(false)
  useEffect(() => {
    if (!prefillProductId || products.length === 0 || prefillApplied[0]) return
    prefillApplied[1](true)
    onProductChange(prefillProductId, 0)
    if (prefillBatchId) {
      setTimeout(() => form.setValue('lines.0.batch_id', prefillBatchId), 0)
    }
  }, [products]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── QW-4: Auto-fill due_date from customer payment terms ─────
  const watchedInvoiceDate = form.watch('invoice_date')
  useEffect(() => {
    if (!watchedCustomer) return
    const cust = customers.find(c => c.id === watchedCustomer)
    if (!cust) return
    const base = watchedInvoiceDate ? new Date(watchedInvoiceDate) : new Date()
    base.setDate(base.getDate() + cust.payment_terms_days)
    form.setValue('due_date', base.toISOString().split('T')[0])
  }, [watchedCustomer, watchedInvoiceDate]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Batch options for a given product (FEFO ordered) ─────────
  const batchesForProduct = useCallback(
    (productId: string) =>
      fefoStock.filter(b => b.product_id === productId && b.current_qty > 0),
    [fefoStock],
  )

  // ── QW-8: Ctrl+Enter keyboard shortcut to add a line ─────────
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        append({
          product_id: '', description: '', quantity: 1,
          unit_of_measure: 'KG', unit_price: 0,
          sst_applicable: false, sst_rate: 0,
          msic_code: '46310', classification_code: '004',
        })
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [append])

  // ── Load from template if stored in sessionStorage ───────────
  useEffect(() => {
    const raw = sessionStorage.getItem('invoiceTemplate')
    if (!raw) return
    sessionStorage.removeItem('invoiceTemplate')
    try {
      const data = JSON.parse(raw)
      if (data.customer_id) form.setValue('customer_id', data.customer_id)
      if (data.notes)       form.setValue('notes', data.notes)
      if (data.lines?.length) {
        form.setValue('lines', data.lines.map((l: any) => ({
          product_id:          l.product_id ?? '',
          batch_id:            undefined,
          description:         l.description ?? '',
          quantity:            Number(l.quantity ?? 1),
          unit_of_measure:     l.unit_of_measure ?? 'KG',
          weight_kg:           undefined,
          unit_price:          Number(l.unit_price ?? 0),
          discount_pct:        Number(l.discount_pct ?? 0),
          sst_applicable:      l.sst_applicable ?? false,
          sst_rate:            Number(l.sst_rate ?? 0),
          msic_code:           l.msic_code ?? '46310',
          classification_code: l.classification_code ?? '004',
        })))
      }
    } catch { /* ignore parse errors */ }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Auto-fill product fields when product changes ─────────────
  function onProductChange(productId: string, lineIndex: number) {
    const product = products.find(p => p.id === productId)
    if (!product) return
    form.setValue(`lines.${lineIndex}.description`,     product.name)
    form.setValue(`lines.${lineIndex}.unit_of_measure`, product.unit_of_measure)
    form.setValue(`lines.${lineIndex}.unit_price`,      product.standard_price)
    form.setValue(`lines.${lineIndex}.sst_applicable`,  product.sst_applicable)
    form.setValue(`lines.${lineIndex}.sst_rate`,        product.sst_rate)
    form.setValue(`lines.${lineIndex}.msic_code`,       product.msic_code)
    // Auto-select the FEFO batch (oldest expiry first)
    const batches = batchesForProduct(productId)
    if (batches.length > 0) {
      form.setValue(`lines.${lineIndex}.batch_id`, batches[0].batch_id)
      // MF-2: auto-suggest 10% discount for critical freshness
      if (batches[0].freshness_status === 'critical') {
        form.setValue(`lines.${lineIndex}.discount_pct`, 10)
      }
    }
  }

  // ── MF-3: Fetch AI price suggestion ──────────────────────────
  async function fetchPriceSuggestion(index: number) {
    const line = form.getValues(`lines.${index}`)
    if (!line.product_id) { return }
    setFetchingPrice(prev => ({ ...prev, [index]: true }))
    try {
      const res = await fetch(`${BACKEND_URL}/api/ai/suggest-price`, {
        method:  'POST',
        headers: await getAuthHeaders(),
        body:    JSON.stringify({ product_id: line.product_id, batch_id: line.batch_id || null }),
      })
      if (res.ok) {
        const suggestion = await res.json()
        setPriceSuggestions(prev => ({ ...prev, [index]: suggestion }))
      }
    } catch {
      // silently fail — non-blocking
    } finally {
      setFetchingPrice(prev => ({ ...prev, [index]: false }))
    }
  }

  // ── Save draft (via atomic backend endpoint) ──────────────────
  async function saveDraft(values: InvoiceFormValues, submitToLhdn = false) {
    setIsSaving(true)
    try {
      const invNumber = generateInvoiceNumber()
      const t = calcTotals(values.lines)

      const lines = values.lines.map((l, i) => {
        const c = calcLine(l.quantity, l.unit_price, l.sst_applicable, l.sst_rate, l.discount_pct ?? 0)
        return {
          product_id:           l.product_id,
          batch_id:             l.batch_id || null,
          description:          l.description,
          quantity:             l.quantity,
          unit_of_measure:      l.unit_of_measure,
          weight_kg:            l.weight_kg || null,
          unit_price:           l.unit_price,
          discount_pct:         l.discount_pct ?? 0,
          discount_amount:      c.discountAmount,
          subtotal:             c.subtotal,
          sst_applicable:       l.sst_applicable,
          sst_rate:             l.sst_rate,
          sst_amount:           c.sstAmount,
          msic_code:            l.msic_code,
          classification_code:  l.classification_code,
          line_total:           c.lineTotal,
          sort_order:           i,
        }
      })

      const res = await fetch(`${BACKEND_URL}/api/invoices`, {
        method:  'POST',
        headers: await getAuthHeaders(),
        body:    JSON.stringify({
          invoice_number:  invNumber,
          customer_id:     values.customer_id,
          invoice_date:    values.invoice_date,
          due_date:        values.due_date || null,
          notes:           values.notes || null,
          subtotal:        t.subtotal,
          discount_amount: 0,
          total_excl_tax:  t.totalExclTax,
          tax_amount:      t.taxAmount,
          total_incl_tax:  t.totalInclTax,
          lines,
        }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { detail?: string }).detail ?? 'Save failed')
      }

      const data = await res.json() as { id: string; invoice_number: string }
      setSavedId(data.id)
      toast.success(`Invoice ${invNumber} saved as draft`)
      if (!submitToLhdn) {
        onSaved?.(data.id)
        router.push(`/invoices/${data.id}`)
      }
      return data.id
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed'
      toast.error(msg)
      return null
    } finally {
      setIsSaving(false)
    }
  }

  async function onSubmit(values: InvoiceFormValues) {
    await saveDraft(values, false)
  }

  // ─────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">

      {/* ── Header ─────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div>
          <h1>New Invoice</h1>
          <p className="text-sm text-gray-500 mt-1">
            Fields marked <span className="text-red-500">*</span> are required for LHDN submission.
          </p>
        </div>
        <InvoiceStatusBadge status={lhdnStatus} />
      </div>

      {/* ── Customer & Dates ───────────────────────────────── */}
      <section className="card p-6 space-y-4">
        <h2 className="text-base font-semibold text-gray-900">Invoice Details</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Customer */}
          <div className="md:col-span-2">
            <label className="label">
              Customer <span className="text-red-500">*</span>
            </label>
            <Controller
              control={form.control}
              name="customer_id"
              render={({ field, fieldState }) => (
                <>
                  <select
                    {...field}
                    className="input-field"
                    aria-describedby={fieldState.error ? 'err-customer-id' : undefined}
                  >
                    <option value="">— Select customer —</option>
                    {customers.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.tin_number ? `· TIN: ${c.tin_number}` : '⚠ No TIN'}
                      </option>
                    ))}
                  </select>
                  {fieldState.error && (
                    <p id="err-customer-id" className="text-xs text-red-500 mt-1">{fieldState.error.message}</p>
                  )}
                </>
              )}
            />
            {/* Warn if customer has no TIN — LHDN will reject */}
            {watchedCustomer && (() => {
              const cust = customers.find(c => c.id === watchedCustomer)
              return cust && !cust.tin_number ? (
                <div className="flex items-center gap-2 mt-2 text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  Customer has no TIN number — LHDN submission will fail. Update customer record first.
                </div>
              ) : null
            })()}

            {/* QW-A6: Credit limit warning */}
            {watchedCustomer && (() => {
              const cust  = customers.find(c => c.id === watchedCustomer)
              const limit = Number(cust?.credit_limit ?? 0)
              if (!cust || limit <= 0) return null
              if (totals.totalInclTax <= limit) return null
              return (
                <div className="flex items-start gap-2 mt-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>
                    This invoice ({formatCurrency(totals.totalInclTax)}) exceeds the customer&apos;s
                    credit limit of <strong>{formatCurrency(limit)}</strong>.
                  </span>
                </div>
              )
            })()}
          </div>

          {/* Invoice Date */}
          <div>
            <label className="label">
              Invoice Date <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              {...form.register('invoice_date')}
              className="input-field"
            />
          </div>

          {/* Due Date */}
          <div>
            <label className="label">Due Date</label>
            <input type="date" {...form.register('due_date')} className="input-field" />
          </div>
        </div>
      </section>

      {/* ── Line Items ─────────────────────────────────────── */}
      <section className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900">Line Items</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => append({
                product_id: '', description: '', quantity: 1,
                unit_of_measure: 'KG', unit_price: 0,
                sst_applicable: false, sst_rate: 0,
                msic_code: '46310', classification_code: '004',
              })}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              <Plus className="h-4 w-4" />
              Add Line
            </button>
            <span className="text-xs text-gray-400 hidden sm:inline">Ctrl+Enter</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full">
            <caption className="sr-only">Invoice line items</caption>
            <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 text-left w-48">Product *</th>
                <th className="px-4 py-3 text-left w-48">FEFO Batch</th>
                <th className="px-4 py-3 text-left">Description</th>
                <th className="px-4 py-3 text-right w-24">Qty</th>
                <th className="px-4 py-3 text-left w-24">UoM</th>
                <th className="px-4 py-3 text-right w-28">Unit Price</th>
                <th className="px-4 py-3 text-right w-20">Disc %</th>
                <th className="px-4 py-3 text-center w-20">SST</th>
                <th className="px-4 py-3 text-right w-24">SST %</th>
                <th className="px-4 py-3 text-right w-28">Line Total</th>
                <th className="px-4 py-3 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {fields.map((field, index) => {
                const line = watchedLines?.[index]
                const calc = line
                  ? calcLine(line.quantity, line.unit_price, line.sst_applicable, line.sst_rate, line.discount_pct ?? 0)
                  : null
                const batches = line?.product_id ? batchesForProduct(line.product_id) : []

                return (
                  <tr key={field.id} className="hover:bg-gray-50">
                    {/* Product */}
                    <td className="px-4 py-3">
                      <Controller
                        control={form.control}
                        name={`lines.${index}.product_id`}
                        render={({ field: f, fieldState }) => (
                          <>
                            <select
                              {...f}
                              className="input-field text-xs"
                              aria-describedby={fieldState.error ? `err-product-${index}` : undefined}
                              onChange={e => {
                                f.onChange(e)
                                onProductChange(e.target.value, index)
                              }}
                            >
                              <option value="">Select…</option>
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
                                      <option key={p.id} value={p.id}>{p.sku} – {p.name}</option>
                                    ))}
                                  </optgroup>
                                ))
                              })()}
                            </select>
                            {fieldState.error && (
                              <p id={`err-product-${index}`} className="text-xs text-red-500 mt-0.5">{fieldState.error.message}</p>
                            )}
                          </>
                        )}
                      />
                    </td>

                    {/* FEFO Batch */}
                    <td className="px-4 py-3">
                      <Controller
                        control={form.control}
                        name={`lines.${index}.batch_id`}
                        render={({ field: f }) => (
                          <select {...f} className="input-field text-xs" disabled={batches.length === 0}>
                            <option value="">— No batch —</option>
                            {batches.map(b => (
                              <option key={b.batch_id} value={b.batch_id}>
                                {b.freshness_status === 'critical' ? '🔴 ' :
                                 b.freshness_status === 'warning'  ? '🟡 ' : '🟢 '}
                                {b.batch_number}
                                {b.expiry_date ? ` · exp ${b.expiry_date}` : ''}
                                {` · ${b.current_qty} ${b.unit_of_measure}`}
                                {b.freshness_status === 'critical' ? ' [CRITICAL]' :
                                 b.freshness_status === 'warning'  ? ' [WARNING]'  : ''}
                              </option>
                            ))}
                          </select>
                        )}
                      />
                    </td>

                    {/* Description */}
                    <td className="px-4 py-3">
                      <input
                        {...form.register(`lines.${index}.description`)}
                        className="input-field text-xs"
                        placeholder="Description"
                      />
                    </td>

                    {/* Qty */}
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.001"
                        min="0"
                        {...form.register(`lines.${index}.quantity`)}
                        className="input-field text-xs text-right"
                      />
                      {/* QW-5: warn if qty exceeds batch stock */}
                      {(() => {
                        const selectedBatch = line?.batch_id
                          ? batches.find(b => b.batch_id === line.batch_id)
                          : null
                        const enteredQty = Number(line?.quantity) || 0
                        if (selectedBatch && enteredQty > selectedBatch.current_qty) {
                          return (
                            <p className="text-xs text-red-500 mt-0.5 whitespace-nowrap">
                              Only {selectedBatch.current_qty} available
                            </p>
                          )
                        }
                        return null
                      })()}
                    </td>

                    {/* UoM */}
                    <td className="px-4 py-3">
                      <select
                        {...form.register(`lines.${index}.unit_of_measure`)}
                        className="input-field text-xs"
                      >
                        {['KG', 'UNIT', 'CRATE', 'BOX', 'BUNDLE'].map(u => (
                          <option key={u} value={u}>{u}</option>
                        ))}
                      </select>
                    </td>

                    {/* Unit Price + AI suggestion */}
                    <td className="px-4 py-3">
                      <div className="relative">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.0001"
                          min="0"
                          {...form.register(`lines.${index}.unit_price`)}
                          className="input-field text-xs text-right pr-7"
                        />
                        <button
                          type="button"
                          onClick={() => fetchPriceSuggestion(index)}
                          disabled={!line?.product_id || fetchingPrice[index]}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-300 hover:text-brand-500 disabled:opacity-30 transition-colors"
                          title="AI price suggestion"
                          aria-label="Get AI price suggestion"
                        >
                          {fetchingPrice[index]
                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            : <Wand2 className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      {priceSuggestions[index] && (
                        <div className="mt-1 rounded-lg bg-brand-50 border border-brand-100 p-2 text-xs">
                          <p className="text-brand-700">{priceSuggestions[index].reasoning}</p>
                          <button
                            type="button"
                            onClick={() => {
                              form.setValue(`lines.${index}.unit_price`, priceSuggestions[index].suggested_price)
                              setPriceSuggestions(prev => { const n = { ...prev }; delete n[index]; return n })
                            }}
                            className="mt-1 text-brand-600 font-medium hover:underline"
                          >
                            Apply RM {priceSuggestions[index].suggested_price.toFixed(2)}
                          </button>
                        </div>
                      )}
                    </td>

                    {/* Disc % */}
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        min="0"
                        max="100"
                        {...form.register(`lines.${index}.discount_pct`)}
                        className="input-field text-xs text-right"
                        placeholder="0"
                      />
                    </td>

                    {/* SST toggle */}
                    <td className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        {...form.register(`lines.${index}.sst_applicable`)}
                        className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                      />
                    </td>

                    {/* SST rate */}
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        max="100"
                        {...form.register(`lines.${index}.sst_rate`)}
                        disabled={!line?.sst_applicable}
                        className="input-field text-xs text-right"
                      />
                    </td>

                    {/* Line Total */}
                    <td className="px-4 py-3 text-right text-sm font-medium text-gray-900 tabular-nums">
                      {calc ? formatCurrency(calc.lineTotal) : '—'}
                    </td>

                    {/* Delete */}
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => remove(index)}
                        disabled={fields.length === 1}
                        className="text-gray-400 hover:text-red-500 disabled:opacity-30 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {form.formState.errors.lines?.root && (
          <p className="px-6 py-2 text-sm text-red-500">
            {form.formState.errors.lines.root.message}
          </p>
        )}

        {/* Totals summary */}
        <div className="border-t border-gray-200 px-6 py-4">
          <div className="ml-auto max-w-sm space-y-2 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>Gross (before discount)</span>
              <span className="tabular-nums">{formatCurrency(totals.subtotal + totals.totalDiscount)}</span>
            </div>
            {totals.totalDiscount > 0 && (
              <div className="flex justify-between text-green-700">
                <span>Discount</span>
                <span className="tabular-nums">−{formatCurrency(totals.totalDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between text-gray-600">
              <span>Subtotal (excl. SST)</span>
              <span className="tabular-nums">{formatCurrency(totals.subtotal)}</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>SST</span>
              <span className="tabular-nums">{formatCurrency(totals.taxAmount)}</span>
            </div>
            <div className="flex justify-between font-semibold text-gray-900 border-t border-gray-200 pt-2">
              <span>Total (incl. SST)</span>
              <span className="tabular-nums">{formatCurrency(totals.totalInclTax)}</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── Notes ──────────────────────────────────────────── */}
      <section className="card p-6">
        <label className="label">Internal Notes</label>
        <textarea
          {...form.register('notes')}
          rows={3}
          className="input-field"
          placeholder="Optional notes (not included in e-Invoice)"
        />
      </section>

      {/* ── LHDN validation errors ─────────────────────────── */}
      {lhdnErrors.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-800">LHDN payload validation failed</p>
              <ul className="mt-1 list-disc list-inside text-xs text-red-700 space-y-0.5">
                {lhdnErrors.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ── Actions ────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-4 pt-2">
        <button
          type="button"
          onClick={() => router.back()}
          className="btn-secondary"
        >
          Cancel
        </button>

        <div className="flex items-center gap-3">
          {/* Save Draft */}
          <button
            type="submit"
            disabled={isSaving}
            className="btn-secondary"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Draft
          </button>

          {/* Submit to LHDN */}
          <LHDNSubmitButton
            disabled={isSaving || !form.formState.isValid}
            invoiceId={savedId}
            onPreSubmit={async () => {
              // Save draft first, then submit
              const values = form.getValues()
              const id = await saveDraft(values, true)
              return id
            }}
            onStatusChange={setLhdnStatus}
            onValidationErrors={setLhdnErrors}
          />
        </div>
      </div>
    </form>
  )
}
