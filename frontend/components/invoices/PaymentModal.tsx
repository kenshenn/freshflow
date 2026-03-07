'use client'

import { useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'

interface Props {
  invoiceId:        string
  outstandingAmount: number
  onPaymentRecorded: () => void
  onClose:          () => void
}

const PAYMENT_METHODS = [
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cash',          label: 'Cash' },
  { value: 'cheque',        label: 'Cheque' },
  { value: 'e_wallet',      label: 'E-Wallet' },
  { value: 'other',         label: 'Other' },
]

export default function PaymentModal({ invoiceId, outstandingAmount, onPaymentRecorded, onClose }: Props) {
  const today = new Date().toISOString().split('T')[0]

  const [paymentDate,     setPaymentDate]     = useState(today)
  const [amount,          setAmount]          = useState(outstandingAmount > 0 ? outstandingAmount.toFixed(2) : '')
  const [paymentMethod,   setPaymentMethod]   = useState('bank_transfer')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [notes,           setNotes]           = useState('')
  const [saving,          setSaving]          = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const amt = parseFloat(amount)
    if (!amt || amt <= 0) {
      toast.error('Amount must be greater than 0')
      return
    }

    setSaving(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/payments`, {
        method:  'POST',
        headers: {
          ...await getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          invoice_id:       invoiceId,
          payment_date:     paymentDate,
          amount:           amt,
          payment_method:   paymentMethod,
          reference_number: referenceNumber.trim() || null,
          notes:            notes.trim() || null,
        }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { detail?: string }).detail ?? 'Failed to record payment')
      }

      toast.success('Payment recorded successfully')
      onPaymentRecorded()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to record payment')
    } finally {
      setSaving(false)
    }
  }

  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      {/* Modal card */}
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 className="text-base font-semibold text-gray-900">Record Payment</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="rounded-lg p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {/* Payment Date */}
          <div>
            <label className="label">Payment Date *</label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={e => setPaymentDate(e.target.value)}
              className="input-field"
            />
          </div>

          {/* Amount */}
          <div>
            <label className="label">Amount (MYR) *</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={e => setAmount(e.target.value)}
              className="input-field"
              placeholder="0.00"
            />
            {outstandingAmount > 0 && (
              <p className="text-xs text-gray-500 mt-1">
                Outstanding: MYR {outstandingAmount.toFixed(2)}
              </p>
            )}
          </div>

          {/* Payment Method */}
          <div>
            <label className="label">Payment Method</label>
            <select
              value={paymentMethod}
              onChange={e => setPaymentMethod(e.target.value)}
              className="input-field"
            >
              {PAYMENT_METHODS.map(m => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </div>

          {/* Reference Number */}
          <div>
            <label className="label">Reference Number</label>
            <input
              type="text"
              value={referenceNumber}
              onChange={e => setReferenceNumber(e.target.value)}
              className="input-field"
              placeholder="Cheque no., transaction ID…"
            />
          </div>

          {/* Notes */}
          <div>
            <label className="label">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="input-field"
              placeholder="Optional payment notes"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary min-w-[130px]"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {saving ? 'Saving…' : 'Record Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
