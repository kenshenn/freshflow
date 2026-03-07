'use client'

import { useState, useEffect } from 'react'
import { Loader2, X, Package } from 'lucide-react'
import { toast } from 'sonner'
import { getAuthHeaders } from '@/lib/api'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

function makeBatchNumber(): string {
  const d    = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const rand = String(Math.floor(Math.random() * 9000) + 1000)
  return `BATCH-${d}-${rand}`
}

export interface POLineForReceiving {
  id:            string
  product_id:    string
  ordered_qty:   number
  received_qty:  number
  unit_cost:     number | null
  product:       { name: string; sku: string; unit_of_measure: string } | null
}

interface ReceiveFormLine {
  po_line_id:   string
  product_name: string
  unit_of_measure: string
  ordered_qty:  number
  already_received: number
  remaining:    number
  received_qty: string
  unit_cost:    string
  expiry_date:  string
  batch_number: string
  notes:        string
}

interface Props {
  poId:     string
  poNumber: string
  lines:    POLineForReceiving[]
  onClose:  () => void
  onDone:   () => void
}

interface Warehouse {
  id: string
  name: string
}

export default function ReceiveGoodsModal({ poId, poNumber, lines, onClose, onDone }: Props) {
  const today = new Date().toISOString().split('T')[0]

  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [warehouseId, setWarehouseId] = useState<string>('')

  useEffect(() => {
    const supabase = createClient()
    supabase
      .from('warehouses')
      .select('id, name')
      .eq('is_active', true)
      .order('name')
      .then(({ data, error }) => {
        if (error) {
          toast.error('Failed to load warehouses')
          return
        }
        const rows = data ?? []
        setWarehouses(rows)
        if (rows.length > 0) setWarehouseId(rows[0].id)
      })
  }, [])

  const [receivedDate, setReceivedDate] = useState(today)
  const [formLines, setFormLines] = useState<ReceiveFormLine[]>(
    lines
      .filter(l => l.ordered_qty > l.received_qty)          // only incomplete lines
      .map(l => {
        const remaining = Math.max(0, l.ordered_qty - l.received_qty)
        return {
          po_line_id:       l.id,
          product_name:     l.product?.name ?? '—',
          unit_of_measure:  l.product?.unit_of_measure ?? '',
          ordered_qty:      l.ordered_qty,
          already_received: l.received_qty,
          remaining,
          received_qty:     String(remaining),
          unit_cost:        l.unit_cost != null ? String(l.unit_cost) : '',
          expiry_date:      '',
          batch_number:     makeBatchNumber(),
          notes:            '',
        }
      })
  )
  const [saving, setSaving] = useState(false)

  function updateLine(idx: number, field: keyof ReceiveFormLine, value: string) {
    setFormLines(prev => prev.map((l, i) => i === idx ? { ...l, [field]: value } : l))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const payloadLines = formLines
      .filter(l => parseFloat(l.received_qty) > 0)
      .map(l => ({
        po_line_id:   l.po_line_id,
        received_qty: parseFloat(l.received_qty),
        unit_cost:    l.unit_cost ? parseFloat(l.unit_cost) : null,
        expiry_date:  l.expiry_date || null,
        batch_number: l.batch_number,
        notes:        l.notes || null,
      }))

    if (payloadLines.length === 0) {
      toast.error('Enter received quantity for at least one line')
      return
    }
    if (payloadLines.some(l => !l.batch_number)) {
      toast.error('Batch number is required for each received line')
      return
    }

    setSaving(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/purchase-orders/${poId}/receive`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({ received_date: receivedDate, warehouse_id: warehouseId || null, lines: payloadLines }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.detail ?? 'Receiving failed')
      }
      const data = await res.json()
      toast.success(
        `${data.count} batch${data.count !== 1 ? 'es' : ''} received — PO is now ${data.status}`
      )
      onDone()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Receiving failed')
    } finally {
      setSaving(false)
    }
  }

  if (formLines.length === 0) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="w-full max-w-sm rounded-2xl bg-white p-6 space-y-4 shadow-xl text-center">
          <Package className="h-10 w-10 text-green-500 mx-auto" />
          <p className="font-semibold text-gray-900">All lines fully received!</p>
          <p className="text-sm text-gray-500">This PO has no remaining stock to receive.</p>
          <button onClick={onClose} className="btn-primary w-full">Close</button>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white shadow-xl overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Receive Goods</h2>
            <p className="text-xs text-gray-500 mt-0.5">PO {poNumber}</p>
          </div>
          <button onClick={onClose} aria-label="Close modal" className="text-gray-400 hover:text-gray-700 transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="overflow-y-auto flex-1 px-6 py-4 space-y-6">

            {/* Top row: date + warehouse */}
            <div className="flex flex-wrap gap-4">
              <div className="w-48">
                <label className="label">Date Received *</label>
                <input
                  type="date"
                  value={receivedDate}
                  onChange={e => setReceivedDate(e.target.value)}
                  className="input-field"
                  required
                />
              </div>

              <div className="flex-1 min-w-[180px]">
                <label className="label">Destination Warehouse *</label>
                <select
                  value={warehouseId}
                  onChange={e => setWarehouseId(e.target.value)}
                  className="input-field"
                  required
                  disabled={warehouses.length === 0}
                >
                  {warehouses.length === 0 && (
                    <option value="">Loading warehouses…</option>
                  )}
                  {warehouses.map(w => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Lines */}
            {formLines.map((line, idx) => (
              <div key={line.po_line_id} className="rounded-xl border border-gray-200 p-4 space-y-3">

                {/* Product name + remaining */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="font-medium text-gray-900 text-sm">{line.product_name}</p>
                  <div className="flex items-center gap-3 text-xs text-gray-500">
                    <span>Ordered: <strong>{line.ordered_qty}</strong> {line.unit_of_measure}</span>
                    {line.already_received > 0 && (
                      <span>Already received: <strong>{line.already_received}</strong></span>
                    )}
                    <span className="text-brand-600 font-medium">
                      Remaining: {line.remaining} {line.unit_of_measure}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {/* Received qty */}
                  <div>
                    <label className="label">Received Qty *</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.001"
                      min="0"
                      max={line.remaining}
                      value={line.received_qty}
                      onChange={e => updateLine(idx, 'received_qty', e.target.value)}
                      className="input-field"
                      required
                    />
                  </div>

                  {/* Unit cost */}
                  <div>
                    <label className="label">Unit Cost (MYR)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.0001"
                      min="0"
                      value={line.unit_cost}
                      onChange={e => updateLine(idx, 'unit_cost', e.target.value)}
                      className="input-field"
                      placeholder="0.0000"
                    />
                  </div>

                  {/* Expiry date */}
                  <div>
                    <label className="label">Expiry Date</label>
                    <input
                      type="date"
                      value={line.expiry_date}
                      onChange={e => updateLine(idx, 'expiry_date', e.target.value)}
                      className="input-field"
                    />
                  </div>

                  {/* Batch number */}
                  <div>
                    <label className="label">Batch Number *</label>
                    <input
                      type="text"
                      value={line.batch_number}
                      onChange={e => updateLine(idx, 'batch_number', e.target.value)}
                      className={cn('input-field font-mono text-xs')}
                      required
                    />
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="label">Notes (optional)</label>
                  <input
                    type="text"
                    value={line.notes}
                    onChange={e => updateLine(idx, 'notes', e.target.value)}
                    className="input-field"
                    placeholder="Condition, temperature on arrival…"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="border-t border-gray-100 px-6 py-4 flex justify-end gap-3 shrink-0">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary min-w-[160px]">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {saving ? 'Receiving…' : 'Confirm Receipt'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
