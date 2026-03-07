'use client'

import { useState, useEffect } from 'react'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'
import { formatCurrency, formatDate } from '@/lib/utils'

interface Invoice {
  id: string
  invoice_number: string
  invoice_date: string
  due_date: string | null
  total_incl_tax: number
  status: string
}

interface Props {
  creditNoteId:    string
  customerId:      string
  remainingAmount: number
}

export default function ApplyCreditPanel({ creditNoteId, customerId, remainingAmount }: Props) {
  const [invoices,   setInvoices]   = useState<Invoice[]>([])
  const [loading,    setLoading]    = useState(true)
  const [selectedId, setSelectedId] = useState('')
  const [amount,     setAmount]     = useState('')
  const [notes,      setNotes]      = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [message,    setMessage]    = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(
          `${BACKEND_URL}/api/invoices/?customer_id=${customerId}&status=issued,overdue`,
          { headers: await getAuthHeaders() }
        )
        if (res.ok) {
          const data = await res.json()
          setInvoices(data.filter((i: Invoice) => ['issued', 'overdue'].includes(i.status)))
        }
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [customerId])

  async function handleApply(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setMessage(null)
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/credit-notes/${creditNoteId}/apply`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
          body: JSON.stringify({
            invoice_id: selectedId,
            amount:     parseFloat(amount),
            notes:      notes || undefined,
          }),
        }
      )
      if (res.ok) {
        setMessage({ type: 'ok', text: 'Credit applied successfully. Refresh to see updated balances.' })
        setSelectedId('')
        setAmount('')
        setNotes('')
      } else {
        const err = await res.json()
        setMessage({ type: 'err', text: err.detail ?? 'Failed to apply credit.' })
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (remainingAmount <= 0) {
    return (
      <div className="card p-4 text-sm text-gray-500">
        This credit note has been fully applied.
      </div>
    )
  }

  return (
    <div className="card p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h3>Apply to Invoice</h3>
        <span className="text-sm text-green-700 font-semibold">
          Available: {formatCurrency(remainingAmount)}
        </span>
      </div>

      {loading ? (
        <p className="text-sm text-gray-400">Loading invoices…</p>
      ) : invoices.length === 0 ? (
        <p className="text-sm text-gray-400">No outstanding invoices for this customer.</p>
      ) : (
        <form onSubmit={handleApply} className="space-y-3">
          <div>
            <label className="label">Invoice</label>
            <select
              className="input"
              value={selectedId}
              onChange={e => setSelectedId(e.target.value)}
              required
            >
              <option value="">Select invoice…</option>
              {invoices.map(inv => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoice_number} — {formatCurrency(inv.total_incl_tax)} ({formatDate(inv.invoice_date)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Amount to Apply (MYR)</label>
            <input
              type="number"
              className="input"
              min="0.01"
              max={remainingAmount}
              step="0.01"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              required
              placeholder={`Max ${remainingAmount.toFixed(2)}`}
            />
          </div>

          <div>
            <label className="label">Notes (optional)</label>
            <input
              type="text"
              className="input"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Reason or reference…"
            />
          </div>

          {message && (
            <p className={`text-sm ${message.type === 'ok' ? 'text-green-700' : 'text-red-600'}`}>
              {message.text}
            </p>
          )}

          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Applying…' : 'Apply Credit'}
          </button>
        </form>
      )}
    </div>
  )
}
