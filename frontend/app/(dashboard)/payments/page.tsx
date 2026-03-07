'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { Banknote, Search } from 'lucide-react'
import { getAuthHeaders } from '@/lib/api'
import { cn, formatCurrency } from '@/lib/utils'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

const METHOD_STYLES: Record<string, string> = {
  bank_transfer: 'bg-blue-100   text-blue-700',
  cash:          'bg-green-100  text-green-700',
  cheque:        'bg-gray-100   text-gray-700',
  e_wallet:      'bg-purple-100 text-purple-700',
  other:         'bg-gray-100   text-gray-500',
}
const METHOD_LABELS: Record<string, string> = {
  bank_transfer: 'Bank Transfer',
  cash:          'Cash',
  cheque:        'Cheque',
  e_wallet:      'E-Wallet',
  other:         'Other',
}

interface Payment {
  id:               string
  invoice_id:       string
  payment_date:     string
  amount:           number
  payment_method:   string
  reference_number: string | null
  notes:            string | null
  created_at:       string
  invoice?: {
    invoice_number: string
    customer?: { name: string }
  }
}

export default function PaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading,  setLoading]  = useState(true)
  const [search,   setSearch]   = useState('')

  useEffect(() => {
    getAuthHeaders()
      .then(h => fetch(`${BACKEND_URL}/api/payments/all`, { headers: h }))
      .then(r => r.json())
      .then(setPayments)
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const today      = new Date().toISOString().slice(0, 7)  // YYYY-MM
  const thisMonth  = payments.filter(p => p.payment_date.startsWith(today))
  const monthTotal = thisMonth.reduce((s, p) => s + Number(p.amount), 0)
  const totalAll   = payments.reduce((s, p) => s + Number(p.amount), 0)

  const filtered = useMemo(() => {
    if (!search) return payments
    const q = search.toLowerCase()
    return payments.filter(p =>
      (p.invoice?.invoice_number ?? '').toLowerCase().includes(q) ||
      (p.invoice?.customer?.name ?? '').toLowerCase().includes(q) ||
      (p.reference_number ?? '').toLowerCase().includes(q)
    )
  }, [payments, search])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1>Payments</h1>
        <p className="text-sm text-gray-500 mt-1">
          All recorded payments across all invoices.
        </p>
      </div>

      {/* Summary bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">This Month</p>
            <div className="rounded-lg p-2 bg-green-50">
              <Banknote className="h-4 w-4 text-green-600" />
            </div>
          </div>
          <p className="text-xl font-bold text-gray-900 tabular-nums">{formatCurrency(monthTotal)}</p>
          <p className="text-xs text-gray-400 mt-1">{thisMonth.length} payment{thisMonth.length !== 1 ? 's' : ''}</p>
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">All Time</p>
            <div className="rounded-lg p-2 bg-blue-50">
              <Banknote className="h-4 w-4 text-blue-600" />
            </div>
          </div>
          <p className="text-xl font-bold text-gray-900 tabular-nums">{formatCurrency(totalAll)}</p>
          <p className="text-xs text-gray-400 mt-1">{payments.length} total payment{payments.length !== 1 ? 's' : ''}</p>
        </div>
      </div>

      {/* Search */}
      <div className="card p-4">
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            type="search"
            placeholder="Search invoice, customer or reference…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="input-field pl-9"
          />
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-sm text-gray-400">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <Banknote className="h-10 w-10 mx-auto text-gray-200" />
            <p className="text-sm text-gray-400">
              {search ? 'No payments match your search.' : 'No payments recorded yet.'}
            </p>
            <p className="text-xs text-gray-400">
              Record payments from the Invoice detail page.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <caption className="sr-only">All payments</caption>
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  {['Date', 'Invoice', 'Customer', 'Method', 'Reference', 'Amount (RM)'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(p => (
                  <tr key={p.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 tabular-nums text-gray-600 whitespace-nowrap">
                      {p.payment_date}
                    </td>
                    <td className="px-4 py-3">
                      {p.invoice ? (
                        <Link
                          href={`/invoices/${p.invoice_id}`}
                          className="font-mono text-brand-600 hover:underline text-xs"
                        >
                          {p.invoice.invoice_number}
                        </Link>
                      ) : (
                        <span className="text-gray-300 font-mono text-xs">{p.invoice_id.slice(0, 8)}…</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-900 font-medium">
                      {p.invoice?.customer?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', METHOD_STYLES[p.payment_method] ?? 'bg-gray-100 text-gray-500')}>
                        {METHOD_LABELS[p.payment_method] ?? p.payment_method}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs font-mono">
                      {p.reference_number ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-semibold tabular-nums text-right text-gray-900">
                      {formatCurrency(p.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                <tr>
                  <td colSpan={5} className="px-4 py-3 text-sm font-semibold text-gray-700 text-right">
                    {search ? `Showing ${filtered.length} of ${payments.length} · Subtotal:` : 'Total:'}
                  </td>
                  <td className="px-4 py-3 font-bold tabular-nums text-right text-gray-900">
                    {formatCurrency(filtered.reduce((s, p) => s + Number(p.amount), 0))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
