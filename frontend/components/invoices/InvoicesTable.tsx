'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { Plus, Search, FileDown, ExternalLink } from 'lucide-react'
import type { Invoice } from '@/types/database'
import InvoiceStatusBadge from './InvoiceStatusBadge'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import PaginationBar from '@/components/ui/PaginationBar'

const LHDN_STATUS_OPTIONS = [
  { value: '',          label: 'All LHDN statuses' },
  { value: 'draft',     label: 'Draft'             },
  { value: 'pending',   label: 'Pending'           },
  { value: 'submitted', label: 'Submitted'         },
  { value: 'validated', label: 'Validated'         },
  { value: 'rejected',  label: 'Rejected'          },
  { value: 'cancelled', label: 'Cancelled'         },
]

const PAYMENT_STATUS_OPTIONS = [
  { value: '',           label: 'All payment statuses' },
  { value: 'draft',      label: 'Draft'                },
  { value: 'issued',     label: 'Issued'               },
  { value: 'paid',       label: 'Paid'                 },
  { value: 'overdue',    label: 'Overdue'              },
  { value: 'cancelled',  label: 'Cancelled'            },
]

const PAYMENT_BADGE: Record<string, string> = {
  draft:     'text-gray-600 bg-gray-100',
  issued:    'text-brand-700 bg-brand-50',
  paid:      'text-green-700 bg-green-50',
  overdue:   'text-red-700 bg-red-50',
  cancelled: 'text-gray-500 bg-gray-100',
}

interface Props {
  initialInvoices: Invoice[]
  page:     number
  pageSize: number
  total:    number
}

export default function InvoicesTable({ initialInvoices, page, pageSize, total }: Props) {
  const [search,         setSearch]         = useState('')
  const [lhdnFilter,     setLhdnFilter]     = useState('')
  const [paymentFilter,  setPaymentFilter]  = useState('')
  const [fromDate,       setFromDate]       = useState('')
  const [toDate,         setToDate]         = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return initialInvoices.filter(inv => {
      if (q) {
        const matchNum  = inv.invoice_number.toLowerCase().includes(q)
        const matchName = inv.customer?.name?.toLowerCase().includes(q) ?? false
        if (!matchNum && !matchName) return false
      }
      if (lhdnFilter    && inv.lhdn_status !== lhdnFilter)   return false
      if (paymentFilter && inv.status       !== paymentFilter) return false
      if (fromDate && inv.invoice_date < fromDate) return false
      if (toDate   && inv.invoice_date > toDate)   return false
      return true
    })
  }, [initialInvoices, search, lhdnFilter, paymentFilter, fromDate, toDate])

  const stats = useMemo(() => ({
    count:     initialInvoices.length,
    value:     initialInvoices.reduce((s, i) => s + (i.total_incl_tax ?? 0), 0),
    validated: initialInvoices.filter(i => i.lhdn_status === 'validated').length,
    attention: initialInvoices.filter(i =>
      ['pending', 'submitted', 'rejected'].includes(i.lhdn_status),
    ).length,
  }), [initialInvoices])

  function openPdf(id: string) {
    window.open(`/invoices/${id}/print`, '_blank')
  }

  function exportCSV() {
    const cols = ['Invoice #', 'Customer', 'Invoice Date', 'Due Date', 'Amount', 'Currency', 'Payment Status', 'LHDN Status', 'LHDN UIN']
    const rows = filtered.map(inv => [
      inv.invoice_number,
      inv.customer?.name ?? '',
      inv.invoice_date,
      inv.due_date ?? '',
      Number(inv.total_incl_tax).toFixed(2),
      inv.currency_code ?? 'MYR',
      inv.status,
      inv.lhdn_status,
      inv.lhdn_uin ?? '',
    ])
    const csv = [cols, ...rows]
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href     = url
    a.download = `invoices-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">

      {/* ── Page header ── */}
      <div className="flex items-center justify-between">
        <div>
          <h1>Invoices</h1>
          <p className="mt-1 text-sm text-gray-500">{stats.count} total invoices</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCSV}
            className="btn-secondary"
            title="Export filtered invoices as CSV"
          >
            <FileDown className="h-4 w-4" />
            Export CSV
          </button>
          <Link href="/invoices/new" className="btn-primary">
            <Plus className="h-4 w-4" />
            New Invoice
          </Link>
        </div>
      </div>

      {/* ── Summary cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard label="Total Invoices"   value={String(stats.count)}             />
        <StatCard label="Total Value"      value={formatCurrency(stats.value)}     />
        <StatCard label="Validated"        value={String(stats.validated)} color="green" />
        <StatCard label="Needs Attention"  value={String(stats.attention)} color="amber" />
      </div>

      {/* ── Filters ── */}
      <div className="card p-4 flex flex-col sm:flex-row gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search invoice # or customer name…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="input-field pl-9"
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={e => setFromDate(e.target.value)}
            className="input-field sm:w-36"
            aria-label="From date"
          />
          <span className="text-gray-400 text-sm">—</span>
          <input
            type="date"
            value={toDate}
            onChange={e => setToDate(e.target.value)}
            className="input-field sm:w-36"
            aria-label="To date"
          />
        </div>
        <select
          value={paymentFilter}
          onChange={e => setPaymentFilter(e.target.value)}
          className="input-field sm:w-48"
        >
          {PAYMENT_STATUS_OPTIONS.map(o => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <select
          value={lhdnFilter}
          onChange={e => setLhdnFilter(e.target.value)}
          className="input-field sm:w-48"
        >
          {LHDN_STATUS_OPTIONS.map(o => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      {/* ── Table ── */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {['Invoice #', 'Customer', 'Date', 'Due Date', 'Amount', 'Payment', 'LHDN Status', ''].map(h => (
                  <th
                    key={h}
                    className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-14 text-center text-sm text-gray-400">
                    No invoices match your filters.
                  </td>
                </tr>
              ) : (
                filtered.map(inv => (
                  <tr key={inv.id} className="hover:bg-gray-50 transition-colors">

                    {/* Invoice # + UIN */}
                    <td className="px-4 py-3">
                      <span className="font-mono text-sm font-medium text-brand-700">
                        {inv.invoice_number}
                      </span>
                      {inv.lhdn_uin && (
                        <div className="text-xs text-gray-400 font-mono mt-0.5">
                          UIN: {inv.lhdn_uin}
                        </div>
                      )}
                    </td>

                    {/* Customer */}
                    <td className="px-4 py-3">
                      <div className="text-sm text-gray-900">{inv.customer?.name ?? '—'}</div>
                      {inv.customer?.billing_city && (
                        <div className="text-xs text-gray-400">{inv.customer.billing_city}</div>
                      )}
                    </td>

                    {/* Date */}
                    <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">
                      {formatDate(inv.invoice_date)}
                    </td>

                    {/* Due date */}
                    <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">
                      {formatDate(inv.due_date)}
                    </td>

                    {/* Amount */}
                    <td className="px-4 py-3 text-sm font-medium text-gray-900 tabular-nums whitespace-nowrap">
                      {formatCurrency(inv.total_incl_tax, inv.currency_code)}
                    </td>

                    {/* Payment status */}
                    <td className="px-4 py-3">
                      <span className={cn('badge text-xs', PAYMENT_BADGE[inv.status] ?? PAYMENT_BADGE.draft)}>
                        {inv.status}
                      </span>
                    </td>

                    {/* LHDN status */}
                    <td className="px-4 py-3">
                      <InvoiceStatusBadge status={inv.lhdn_status} />
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/invoices/${inv.id}`}
                          className="btn-secondary py-1 px-2.5 text-xs"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          View
                        </Link>
                        <button
                          type="button"
                          onClick={() => openPdf(inv.id)}
                          className="btn-secondary py-1 px-2.5 text-xs"
                          title="Export as PDF"
                        >
                          <FileDown className="h-3.5 w-3.5" />
                          PDF
                        </button>
                      </div>
                    </td>

                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {filtered.length > 0 && (
          <div className="border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500">
            Showing {filtered.length} of {initialInvoices.length} invoices
          </div>
        )}
        <PaginationBar page={page} pageSize={pageSize} total={total} />
      </div>

    </div>
  )
}

/* ─── Stat card helper ─────────────────────────────────────────────────── */
function StatCard({
  label,
  value,
  color,
}: {
  label: string
  value: string
  color?: 'green' | 'amber'
}) {
  return (
    <div className="card p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p
        className={cn(
          'text-xl font-semibold mt-1',
          color === 'green' && 'text-green-600',
          color === 'amber' && 'text-amber-600',
          !color            && 'text-gray-900',
        )}
      >
        {value}
      </p>
    </div>
  )
}
