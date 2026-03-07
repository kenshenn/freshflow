'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'

interface Props {
  supplierId: string
  poId?:      string
  poNumber?:  string
  maxAmount?: number
  onClose:    () => void
  onSuccess:  () => void
}

export default function SupplierPaymentModal({ supplierId, poId, poNumber, maxAmount, onClose, onSuccess }: Props) {
  const [amount,    setAmount]    = useState(maxAmount?.toFixed(2) ?? '')
  const [date,      setDate]      = useState(new Date().toISOString().slice(0, 10))
  const [method,    setMethod]    = useState('bank_transfer')
  const [reference, setReference] = useState('')
  const [notes,     setNotes]     = useState('')
  const [saving,    setSaving]    = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    const res = await fetch(`${BACKEND_URL}/api/supplier-payments/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
      body: JSON.stringify({
        supplier_id:      supplierId,
        po_id:            poId,
        amount:           parseFloat(amount),
        payment_date:     date,
        payment_method:   method,
        reference_number: reference || undefined,
        notes:            notes || undefined,
      }),
    })
    setSaving(false)
    if (res.ok) { onSuccess(); onClose() }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h3>Record Payment{poNumber ? ` — ${poNumber}` : ''}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="label">Amount (MYR)</label>
            <input type="number" className="input" min="0.01" step="0.01"
              value={amount} onChange={e => setAmount(e.target.value)} required />
          </div>
          <div>
            <label className="label">Payment Date</label>
            <input type="date" className="input" value={date} onChange={e => setDate(e.target.value)} required />
          </div>
          <div>
            <label className="label">Method</label>
            <select className="input" value={method} onChange={e => setMethod(e.target.value)}>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="online">Online Banking</option>
            </select>
          </div>
          <div>
            <label className="label">Reference No. (optional)</label>
            <input type="text" className="input" value={reference} onChange={e => setReference(e.target.value)} />
          </div>
          <div>
            <label className="label">Notes (optional)</label>
            <input type="text" className="input" value={notes} onChange={e => setNotes(e.target.value)} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Record Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
