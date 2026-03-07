'use client'

import { useState, useMemo } from 'react'
import { X, Loader2, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { getAuthHeaders } from '@/lib/api'
import { cn, formatCurrency } from '@/lib/utils'
import type { InvoiceLineItem } from '@/types/database'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

function makeCNNumber(): string {
  const d    = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const rand = String(Math.floor(Math.random() * 9000) + 1000)
  return `CN-${d}-${rand}`
}

interface CreditLine {
  original_line_id: string
  product_id:       string
  batch_id:         string | null
  description:      string
  unit_price:       number
  max_qty:          number
  unit_of_measure:  string
  // user-editable
  selected:         boolean
  qty:              string
  return_to_stock:  boolean
}

interface Props {
  invoiceId:   string
  invoiceNumber: string
  lineItems:   InvoiceLineItem[]
  currency:    string
  onClose:     () => void
  onCreated:   (cnNumber: string) => void
}

export default function CreditNoteModal({
  invoiceId, invoiceNumber, lineItems, currency, onClose, onCreated,
}: Props) {
  const today = new Date().toISOString().split('T')[0]

  const [cnNumber,   setCnNumber]   = useState(makeCNNumber)
  const [issueDate,  setIssueDate]  = useState(today)
  const [reason,     setReason]     = useState('')
  const [saving,     setSaving]     = useState(false)

  const [lines, setLines] = useState<CreditLine[]>(
    lineItems.map(li => ({
      original_line_id: li.id,
      product_id:       li.product_id,
      batch_id:         li.batch_id ?? null,
      description:      li.description,
      unit_price:       Number(li.unit_price),
      max_qty:          Number(li.quantity),
      unit_of_measure:  li.unit_of_measure,
      selected:         true,
      qty:              String(li.quantity),
      return_to_stock:  !!li.batch_id,
    }))
  )

  function updateLine(idx: number, field: keyof CreditLine, value: string | boolean) {
    setLines(prev => prev.map((l, i) => i === idx ? { ...l, [field]: value } : l))
  }

  const totalCredit = useMemo(() =>
    lines
      .filter(l => l.selected)
      .reduce((sum, l) => sum + (parseFloat(l.qty) || 0) * l.unit_price, 0),
    [lines]
  )

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    if (!reason.trim())         { toast.error('Reason is required');                    return }
    const selected = lines.filter(l => l.selected)
    if (selected.length === 0)  { toast.error('Select at least one line to credit');    return }
    if (selected.some(l => !parseFloat(l.qty) || parseFloat(l.qty) <= 0)) {
      toast.error('Enter a valid quantity for each selected line')
      return
    }

    setSaving(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/credit-notes/`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({
          credit_note_number:  cnNumber,
          original_invoice_id: invoiceId,
          issue_date:          issueDate,
          reason:              reason.trim(),
          lines: selected.map(l => ({
            original_line_id: l.original_line_id,
            product_id:       l.product_id,
            batch_id:         l.batch_id || null,
            description:      l.description,
            quantity:         parseFloat(l.qty),
            unit_price:       l.unit_price,
            return_to_stock:  l.return_to_stock,
          })),
        }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.detail ?? 'Failed to create credit note')
      }

      const data = await res.json()
      toast.success(`Credit note ${data.credit_note_number} issued`)
      onCreated(data.credit_note_number)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create credit note')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white shadow-xl overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Issue Credit Note</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Against invoice <span className="font-mono font-medium">{invoiceNumber}</span>
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-700 transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">

            {/* Top fields row */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Credit Note Number *</label>
                <input
                  type="text"
                  value={cnNumber}
                  onChange={e => setCnNumber(e.target.value)}
                  className="input-field font-mono"
                  required
                />
              </div>
              <div>
                <label className="label">Issue Date *</label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={e => setIssueDate(e.target.value)}
                  className="input-field"
                  required
                />
              </div>
            </div>

            <div>
              <label className="label">Reason for Credit Note *</label>
              <textarea
                value={reason}
                onChange={e => setReason(e.target.value)}
                rows={2}
                className="input-field"
                placeholder="Goods returned — wilted / wrong item / short delivery…"
                required
              />
            </div>

            {/* Line selection */}
            <div>
              <p className="label mb-2">Select Lines to Credit</p>
              <div className="space-y-2">
                {lines.map((line, idx) => (
                  <div
                    key={line.original_line_id}
                    className={cn(
                      'rounded-xl border p-3 transition-colors',
                      line.selected ? 'border-brand-200 bg-brand-50' : 'border-gray-200 bg-white',
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={line.selected}
                        onChange={e => updateLine(idx, 'selected', e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-600"
                        aria-label={`Select ${line.description}`}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{line.description}</p>
                        <p className="text-xs text-gray-500">
                          {formatCurrency(line.unit_price, currency)} × max {line.max_qty} {line.unit_of_measure}
                        </p>
                      </div>
                    </div>

                    {line.selected && (
                      <div className="mt-3 pl-7 flex items-center gap-4 flex-wrap">
                        <div className="flex items-center gap-2">
                          <label className="text-xs text-gray-500 shrink-0">Credit Qty</label>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.001"
                            min="0.001"
                            max={line.max_qty}
                            value={line.qty}
                            onChange={e => updateLine(idx, 'qty', e.target.value)}
                            className="input-field w-24 text-sm"
                          />
                          <span className="text-xs text-gray-400">{line.unit_of_measure}</span>
                        </div>

                        {line.batch_id && (
                          <label className="flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={line.return_to_stock}
                              onChange={e => updateLine(idx, 'return_to_stock', e.target.checked)}
                              className="h-3.5 w-3.5 rounded"
                            />
                            <RotateCcw className="h-3 w-3 text-green-600" />
                            Return to stock
                          </label>
                        )}

                        <span className="text-xs font-medium text-gray-700 ml-auto tabular-nums">
                          = {formatCurrency((parseFloat(line.qty) || 0) * line.unit_price, currency)}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

          </div>

          {/* Footer */}
          <div className="border-t border-gray-100 px-6 py-4 flex items-center justify-between gap-3 shrink-0">
            <div className="text-sm">
              <span className="text-gray-500">Total credit: </span>
              <span className="font-bold text-gray-900 tabular-nums">
                {formatCurrency(totalCredit, currency)}
              </span>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={saving} className="btn-primary min-w-[140px]">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {saving ? 'Issuing…' : 'Issue Credit Note'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
