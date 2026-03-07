'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { Loader2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'

interface Warehouse {
  id:   string
  name: string
}

interface Props {
  batch: {
    id:             string
    batch_number:   string
    product_name:   string
    current_qty:    number
    unit_of_measure: string
    warehouse_id:   string | null
  }
  onClose:       () => void
  onTransferred: () => void
}

export default function TransferModal({ batch, onClose, onTransferred }: Props) {
  const supabase = createClient()

  const [warehouses,      setWarehouses]      = useState<Warehouse[]>([])
  const [toWarehouseId,   setToWarehouseId]   = useState('')
  const [qty,             setQty]             = useState<string>(String(batch.current_qty))
  const [saving,          setSaving]          = useState(false)
  const [loadingWh,       setLoadingWh]       = useState(true)

  useEffect(() => {
    supabase
      .from('warehouses')
      .select('id, name')
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => {
        // Exclude the source warehouse
        setWarehouses((data ?? []).filter(w => w.id !== batch.warehouse_id))
        setLoadingWh(false)
      })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const qtyNum = parseFloat(qty)
    if (!toWarehouseId) { toast.error('Select a destination warehouse'); return }
    if (!qtyNum || qtyNum <= 0) { toast.error('Enter a valid quantity'); return }
    if (qtyNum > batch.current_qty) { toast.error(`Max transferable: ${batch.current_qty} ${batch.unit_of_measure}`); return }

    setSaving(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/batches/transfer`, {
        method:  'POST',
        headers: await getAuthHeaders(),
        body:    JSON.stringify({
          batch_id:        batch.id,
          to_warehouse_id: toWarehouseId,
          qty:             qtyNum,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { detail?: string }).detail ?? 'Transfer failed')
      }
      toast.success(`Transferred ${qtyNum} ${batch.unit_of_measure} of ${batch.product_name}`)
      onTransferred()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Transfer failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 className="text-base font-semibold text-gray-900">Transfer Stock</h2>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {/* Batch info */}
          <div className="rounded-lg bg-gray-50 px-4 py-3 text-sm space-y-1">
            <p className="font-medium text-gray-900">{batch.product_name}</p>
            <p className="text-gray-500">
              Batch <span className="font-mono">{batch.batch_number}</span>
              {' · '}{batch.current_qty} {batch.unit_of_measure} available
            </p>
          </div>

          {/* Quantity */}
          <div>
            <label className="label">Quantity to Transfer</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.001"
              min="0.001"
              max={batch.current_qty}
              value={qty}
              onChange={e => setQty(e.target.value)}
              className="input-field"
              required
            />
          </div>

          {/* Destination warehouse */}
          <div>
            <label className="label">Destination Warehouse</label>
            {loadingWh ? (
              <div className="flex items-center gap-2 text-sm text-gray-400 py-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading warehouses…
              </div>
            ) : warehouses.length === 0 ? (
              <p className="text-sm text-gray-400 py-2">No other active warehouses available.</p>
            ) : (
              <select
                value={toWarehouseId}
                onChange={e => setToWarehouseId(e.target.value)}
                className="input-field"
                required
              >
                <option value="">— Select destination —</option>
                {warehouses.map(w => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || loadingWh || warehouses.length === 0}
              className="btn-primary flex-1"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Transfer
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
