'use client'

import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Plus, Trash2, Wand2, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { getAuthHeaders } from '@/lib/api'
import type { Customer, Warehouse, Product } from '@/types/database'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

function makeDNNumber(): string {
  const d    = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const rand = String(Math.floor(Math.random() * 9000) + 1000)
  return `DN-${d}-${rand}`
}

interface DNLine {
  _key:            string
  invoice_line_id: string | null
  product_id:      string
  batch_id:        string | null
  description:     string
  quantity:        string
  unit_of_measure: string
}

function newLine(): DNLine {
  return { _key: crypto.randomUUID(), invoice_line_id: null, product_id: '', batch_id: null, description: '', quantity: '', unit_of_measure: 'KG' }
}

export default function NewDeliveryNotePage() {
  const router       = useRouter()
  const searchParams = useSearchParams()
  const invoiceId    = searchParams.get('invoice_id')
  const supabase     = createClient()

  const [customers,  setCustomers]  = useState<Customer[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [products,   setProducts]   = useState<Product[]>([])
  const [booting,    setBooting]    = useState(true)

  const today = new Date().toISOString().split('T')[0]

  const [dnNumber,      setDnNumber]      = useState(makeDNNumber)
  const [customerId,    setCustomerId]    = useState('')
  const [warehouseId,   setWarehouseId]   = useState('')
  const [deliveryDate,  setDeliveryDate]  = useState(today)
  const [driverName,    setDriverName]    = useState('')
  const [vehicleNumber, setVehicleNumber] = useState('')
  const [notes,         setNotes]         = useState('')
  const [lines,         setLines]         = useState<DNLine[]>([newLine()])
  const [saving,        setSaving]        = useState(false)

  useEffect(() => {
    async function boot() {
      const [{ data: c }, { data: w }, { data: p }] = await Promise.all([
        supabase.from('customers').select('*').eq('is_active', true).order('name'),
        supabase.from('warehouses').select('*').eq('is_active', true).order('name'),
        supabase.from('products').select('id,name,sku,unit_of_measure').eq('is_active', true).order('name'),
      ])
      if (c) setCustomers(c as Customer[])
      if (w) setWarehouses(w as Warehouse[])
      if (p) setProducts(p as Product[])

      // Pre-fill from invoice if invoice_id provided
      if (invoiceId) {
        const res = await fetch(`${BACKEND_URL}/api/invoices/${invoiceId}`, {
          headers: await getAuthHeaders(),
        })
        if (res.ok) {
          const inv = await res.json()
          setCustomerId(inv.customer_id ?? '')
          setLines(
            (inv.lines ?? []).map((l: { id: string; product_id: string; batch_id?: string | null; description: string; quantity: number; unit_of_measure?: string }) => ({
              _key:            crypto.randomUUID(),
              invoice_line_id: l.id,
              product_id:      l.product_id,
              batch_id:        l.batch_id ?? null,
              description:     l.description,
              quantity:        String(l.quantity),
              unit_of_measure: l.unit_of_measure ?? 'KG',
            }))
          )
        }
      }
      setBooting(false)
    }
    boot()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function updateLine(key: string, field: keyof DNLine, value: string | null) {
    setLines(prev => prev.map(l => l._key === key ? { ...l, [field]: value } : l))
  }

  function removeLine(key: string) {
    setLines(prev => prev.filter(l => l._key !== key))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!customerId)        { toast.error('Please select a customer');             return }
    if (lines.length === 0) { toast.error('Add at least one line item');           return }
    if (lines.some(l => !l.product_id || !l.quantity || !l.description)) {
      toast.error('Fill in product, description and quantity for all lines')
      return
    }

    setSaving(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/delivery-notes/`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({
          dn_number:      dnNumber,
          invoice_id:     invoiceId || null,
          customer_id:    customerId,
          warehouse_id:   warehouseId || null,
          delivery_date:  deliveryDate,
          driver_name:    driverName || null,
          vehicle_number: vehicleNumber || null,
          notes:          notes || null,
          lines: lines.map((l, i) => ({
            invoice_line_id: l.invoice_line_id,
            product_id:      l.product_id,
            batch_id:        l.batch_id,
            description:     l.description,
            quantity:        parseFloat(l.quantity),
            unit_of_measure: l.unit_of_measure,
            sort_order:      i,
          })),
        }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.detail ?? 'Failed to create delivery note')
      }
      const data = await res.json()
      toast.success(`Delivery note ${dnNumber} created`)
      router.push(`/delivery-notes/${data.id}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create delivery note')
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
        <Link href="/delivery-notes" className="text-gray-400 hover:text-gray-700 transition-colors" aria-label="Back to delivery notes">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">New Delivery Note</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {invoiceId ? `Linked to invoice` : 'Standalone delivery note'}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">

        {/* ── DN Details ── */}
        <div className="card p-6 space-y-4">
          <h2 className="text-base font-semibold text-gray-900">Delivery Details</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

            {/* DN Number */}
            <div>
              <label className="label">DN Number *</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={dnNumber}
                  onChange={e => setDnNumber(e.target.value)}
                  className="input-field flex-1 font-mono"
                  required
                />
                <button
                  type="button"
                  onClick={() => setDnNumber(makeDNNumber())}
                  aria-label="Auto-generate DN number"
                  className="btn-secondary px-3 shrink-0"
                >
                  <Wand2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Customer */}
            <div>
              <label className="label">Customer *</label>
              <select value={customerId} onChange={e => setCustomerId(e.target.value)} className="input-field" required>
                <option value="">— Select customer —</option>
                {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            {/* Warehouse */}
            <div>
              <label className="label">Dispatching Warehouse</label>
              <select value={warehouseId} onChange={e => setWarehouseId(e.target.value)} className="input-field">
                <option value="">— Select warehouse —</option>
                {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>

            {/* Delivery Date */}
            <div>
              <label className="label">Delivery Date *</label>
              <input type="date" value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} className="input-field" required />
            </div>

            {/* Driver */}
            <div>
              <label className="label">Driver Name</label>
              <input type="text" value={driverName} onChange={e => setDriverName(e.target.value)} className="input-field" placeholder="e.g. Ahmad bin Ali" />
            </div>

            {/* Vehicle */}
            <div>
              <label className="label">Vehicle / Plate Number</label>
              <input type="text" value={vehicleNumber} onChange={e => setVehicleNumber(e.target.value)} className="input-field" placeholder="e.g. WXY 1234" />
            </div>

            {/* Notes */}
            <div className="sm:col-span-2">
              <label className="label">Notes</label>
              <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className="input-field" placeholder="Special delivery instructions…" />
            </div>
          </div>
        </div>

        {/* ── Line Items ── */}
        <div className="card overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-900">Items to Deliver</h2>
            <button
              type="button"
              onClick={() => setLines(prev => [...prev, newLine()])}
              className="btn-secondary flex items-center gap-1.5 text-sm"
            >
              <Plus className="h-4 w-4" /> Add Line
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Delivery note line items</caption>
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Product</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Description</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase w-28">Qty</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase w-20">UOM</th>
                  <th className="px-2 py-2.5 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {lines.map(line => {
                  const prod = products.find(p => p.id === line.product_id)
                  return (
                    <tr key={line._key}>
                      <td className="px-4 py-2">
                        <select
                          value={line.product_id}
                          onChange={e => {
                            const p = products.find(x => x.id === e.target.value)
                            updateLine(line._key, 'product_id', e.target.value)
                            if (p) {
                              updateLine(line._key, 'description', p.name)
                              updateLine(line._key, 'unit_of_measure', p.unit_of_measure)
                            }
                          }}
                          className="input-field"
                          required
                        >
                          <option value="">— Select —</option>
                          {products.map(p => <option key={p.id} value={p.id}>{p.sku} – {p.name}</option>)}
                        </select>
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="text"
                          value={line.description}
                          onChange={e => updateLine(line._key, 'description', e.target.value)}
                          className="input-field"
                          placeholder="Item description"
                          required
                        />
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.001"
                          min="0.001"
                          value={line.quantity}
                          onChange={e => updateLine(line._key, 'quantity', e.target.value)}
                          className="input-field w-24"
                          placeholder="0.000"
                          required
                        />
                      </td>
                      <td className="px-4 py-2 text-sm text-gray-500">
                        {prod?.unit_of_measure ?? line.unit_of_measure}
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
            </table>
          </div>
        </div>

        {/* Submit */}
        <div className="flex justify-end gap-3">
          <Link href="/delivery-notes" className="btn-secondary">Cancel</Link>
          <button type="submit" disabled={saving} className="btn-primary min-w-[180px]">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {saving ? 'Creating…' : 'Create Delivery Note'}
          </button>
        </div>

      </form>
    </div>
  )
}
