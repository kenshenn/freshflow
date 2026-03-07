'use client'

import { use, useState, useEffect } from 'react'
import Link from 'next/link'
import { ArrowLeft, Send, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { getAuthHeaders } from '@/lib/api'
import { cn, formatCurrency } from '@/lib/utils'
import type { CreditNote } from '@/types/database'
import { createClient } from '@/lib/supabase/client'
import ApplyCreditPanel from '@/components/credit-notes/ApplyCreditPanel'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

const STATUS_STYLES: Record<string, string> = {
  draft:   'bg-gray-100  text-gray-700',
  issued:  'bg-blue-100  text-blue-700',
  applied: 'bg-green-100 text-green-700',
}

const LHDN_STYLES: Record<string, string> = {
  draft:     'bg-gray-100   text-gray-500',
  pending:   'bg-yellow-100 text-yellow-700',
  submitted: 'bg-blue-100   text-blue-700',
  validated: 'bg-green-100  text-green-700',
  rejected:  'bg-red-100    text-red-700',
}

export default function CreditNoteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)

  const [note,            setNote]            = useState<CreditNote | null>(null)
  const [loading,         setLoading]         = useState(true)
  const [submitting,      setSubmitting]      = useState(false)
  const [remainingAmount, setRemainingAmount] = useState(0)

  useEffect(() => {
    getAuthHeaders()
      .then(h => fetch(`${BACKEND_URL}/api/credit-notes/${id}`, { headers: h }))
      .then(r => r.json())
      .then(async (cn: CreditNote) => {
        setNote(cn)
        const supabase = createClient()
        const { data: apps } = await supabase
          .from('credit_applications')
          .select('amount')
          .eq('credit_note_id', id)
        const appliedAmount = (apps ?? []).reduce((s, a) => s + Number(a.amount), 0)
        setRemainingAmount(Math.max(0, Number(cn.total_amount) - appliedAmount))
      })
      .catch(() => toast.error('Failed to load credit note'))
      .finally(() => setLoading(false))
  }, [id])

  async function handleSubmitLHDN() {
    setSubmitting(true)
    try {
      const h = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}/api/credit-notes/${id}/submit`, {
        method: 'POST',
        headers: h,
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail ?? 'Submission failed')
      toast.success(`Credit note submitted to LHDN (${data.status ?? 'submitted'})`)
      setNote(prev => prev ? { ...prev, lhdn_status: data.status ?? 'submitted', lhdn_uuid: data.uuid ?? prev.lhdn_uuid } : prev)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Submission failed')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <div className="py-24 text-center text-sm text-gray-400">Loading…</div>
  }

  if (!note) {
    return (
      <div className="py-24 text-center space-y-3">
        <p className="text-gray-500">Credit note not found.</p>
        <Link href="/credit-notes" className="text-brand-600 hover:underline text-sm">
          ← Back to Credit Notes
        </Link>
      </div>
    )
  }

  const canSubmitLHDN = note.status === 'issued' && note.lhdn_status === 'draft'

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/credit-notes" className="text-gray-400 hover:text-gray-700 transition-colors" aria-label="Back to credit notes">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-mono">{note.credit_note_number}</h1>
              <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS_STYLES[note.status])}>
                {note.status}
              </span>
              <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', LHDN_STYLES[note.lhdn_status])}>
                LHDN: {note.lhdn_status}
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-0.5">
              Issued {note.issue_date}
              {note.original_invoice && (
                <> · Against invoice{' '}
                  <Link href={`/invoices/${note.original_invoice_id}`} className="text-brand-600 hover:underline font-mono">
                    {note.original_invoice.invoice_number}
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>

        {canSubmitLHDN && (
          <button
            onClick={handleSubmitLHDN}
            disabled={submitting}
            className="btn-primary flex items-center gap-2 shrink-0"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {submitting ? 'Submitting…' : 'Submit to LHDN'}
          </button>
        )}
      </div>

      {/* Info cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="card p-5 space-y-1">
          <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold">Customer</p>
          <p className="font-semibold text-gray-900">{note.customer?.name ?? '—'}</p>
        </div>
        <div className="card p-5 space-y-1">
          <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold">Issue Date</p>
          <p className="font-semibold text-gray-900">{note.issue_date}</p>
        </div>
        <div className="card p-5 space-y-1">
          <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold">Total Credit</p>
          <p className="text-xl font-bold text-gray-900">{formatCurrency(note.total_amount)}</p>
        </div>
      </div>

      {/* Reason */}
      <div className="card p-5">
        <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold mb-1">Reason</p>
        <p className="text-sm text-gray-700">{note.reason}</p>
      </div>

      {/* LHDN UUID */}
      {note.lhdn_uuid && (
        <div className="card p-5">
          <p className="text-xs text-gray-500 uppercase tracking-wide font-semibold mb-1">LHDN UUID</p>
          <p className="font-mono text-xs text-gray-700 break-all">{note.lhdn_uuid}</p>
        </div>
      )}

      {/* Line items */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h2 className="text-sm font-semibold text-gray-900">Line Items</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <caption className="sr-only">Credit note line items</caption>
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['Product', 'Description', 'Qty', 'Unit Price (RM)', 'Line Total (RM)', 'Return Stock'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(note.lines ?? []).map(line => (
                <tr key={line.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{line.product?.name ?? '—'}</p>
                    {line.product?.sku && (
                      <p className="text-xs text-gray-400 font-mono">{line.product.sku}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-600 max-w-xs truncate">{line.description}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {line.quantity} {line.product?.unit_of_measure ?? ''}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-right">{formatCurrency(line.unit_price)}</td>
                  <td className="px-4 py-3 tabular-nums text-right font-medium">{formatCurrency(line.line_total)}</td>
                  <td className="px-4 py-3 text-center">
                    {line.return_to_stock ? (
                      <span className="text-xs text-green-700 bg-green-50 rounded-full px-2 py-0.5">Yes</span>
                    ) : (
                      <span className="text-xs text-gray-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-gray-200 bg-gray-50">
              <tr>
                <td colSpan={5} className="px-4 py-3 text-right text-sm font-semibold text-gray-900">
                  Total Credit: {formatCurrency(note.total_amount)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      {note.status === 'issued' && (
        <ApplyCreditPanel
          creditNoteId={note.id}
          customerId={note.customer_id}
          remainingAmount={remainingAmount}
        />
      )}
    </div>
  )
}
