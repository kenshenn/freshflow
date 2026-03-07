'use client'

import { useState } from 'react'
import { X, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { getAuthHeaders } from '@/lib/api'
import { cn } from '@/lib/utils'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

type LogType = 'ADJUST' | 'WASTE' | 'RETURN'

const LOG_TYPE_OPTIONS: { value: LogType; label: string; hint: string; cls: string }[] = [
  { value: 'ADJUST', label: 'Adjustment',  hint: 'Correction after stock count (positive or negative)', cls: 'bg-blue-50  border-blue-200  text-blue-800'  },
  { value: 'WASTE',  label: 'Waste / Loss', hint: 'Spoilage, damage or shrinkage (negative only)',       cls: 'bg-red-50   border-red-200   text-red-800'   },
  { value: 'RETURN', label: 'Return',       hint: 'Customer or supplier return (positive only)',          cls: 'bg-green-50 border-green-200 text-green-800' },
]

interface BatchInfo {
  id:              string
  batch_number:    string
  product_name:    string
  current_qty:     number
  unit_of_measure: string
}

interface Props {
  batch:        BatchInfo
  onClose:      () => void
  onAdjusted:   () => void
}

export default function AdjustmentModal({ batch, onClose, onAdjusted }: Props) {
  const [logType,  setLogType]  = useState<LogType>('ADJUST')
  const [qty,      setQty]      = useState('')
  const [reason,   setReason]   = useState('')
  const [saving,   setSaving]   = useState(false)

  const qtyNum    = parseFloat(qty) || 0
  const newQty    = logType === 'RETURN'
    ? batch.current_qty + Math.abs(qtyNum)
    : batch.current_qty - Math.abs(qtyNum)
  const qtyChange = logType === 'RETURN' ? Math.abs(qtyNum) : -Math.abs(qtyNum)

  const selected  = LOG_TYPE_OPTIONS.find(o => o.value === logType)!

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!qty || qtyNum <= 0) { toast.error('Enter a positive quantity'); return }
    if (!reason.trim())      { toast.error('Reason is required'); return }
    if (newQty < 0) {
      toast.error(`Cannot reduce below 0. Current: ${batch.current_qty} ${batch.unit_of_measure}`)
      return
    }

    setSaving(true)
    try {
      const h   = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}/api/batches/adjust`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...h },
        body: JSON.stringify({
          batch_id:   batch.id,
          log_type:   logType,
          qty_change: qtyChange,
          reason:     reason.trim(),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail ?? 'Adjustment failed')
      toast.success(`Stock adjusted — new qty: ${Number(data.new_qty).toFixed(3)} ${batch.unit_of_measure}`)
      onAdjusted()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Adjustment failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white shadow-xl overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Stock Adjustment</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Batch <span className="font-mono font-medium">{batch.batch_number}</span>
              {' · '}{batch.product_name}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-700 transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">

          {/* Current qty info */}
          <div className="rounded-xl bg-gray-50 px-4 py-3 text-sm">
            <span className="text-gray-500">Current quantity: </span>
            <span className="font-semibold text-gray-900">
              {batch.current_qty} {batch.unit_of_measure}
            </span>
          </div>

          {/* Log type selector */}
          <div>
            <label className="label">Adjustment Type *</label>
            <div className="grid grid-cols-3 gap-2 mt-1">
              {LOG_TYPE_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setLogType(opt.value)}
                  className={cn(
                    'rounded-lg border px-3 py-2 text-xs font-medium text-left transition-colors',
                    logType === opt.value
                      ? opt.cls
                      : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-500 mt-1.5">{selected.hint}</p>
          </div>

          {/* Qty */}
          <div>
            <label className="label">
              Quantity ({batch.unit_of_measure}) *
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.001"
              min="0.001"
              value={qty}
              onChange={e => setQty(e.target.value)}
              className="input-field"
              placeholder="e.g. 5"
              required
            />
            {qty && qtyNum > 0 && (
              <p className={cn(
                'text-xs mt-1.5 font-medium',
                newQty < 0 ? 'text-red-600' : 'text-gray-500'
              )}>
                New quantity will be:{' '}
                <span className={newQty < 0 ? 'text-red-700' : 'text-gray-900'}>
                  {newQty.toFixed(3)} {batch.unit_of_measure}
                </span>
                {newQty < 0 && ' — cannot go below 0'}
              </p>
            )}
          </div>

          {/* Reason */}
          <div>
            <label className="label">Reason *</label>
            <textarea
              value={reason}
              onChange={e => setReason(e.target.value)}
              rows={2}
              className="input-field"
              placeholder="e.g. Cycle count correction, damaged goods, customer return…"
              required
            />
          </div>

          {/* Footer buttons */}
          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || newQty < 0}
              className="btn-primary min-w-[130px] flex items-center justify-center gap-2"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving ? 'Adjusting…' : 'Confirm Adjustment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
