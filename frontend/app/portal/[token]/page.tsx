import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cn, formatCurrency, formatDate } from '@/lib/utils'

export const metadata: Metadata = { title: 'Account Statement' }

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'http://localhost:8000'

const STATUS_BADGE: Record<string, string> = {
  issued:    'text-brand-700 bg-brand-50',
  paid:      'text-green-700 bg-green-50',
  overdue:   'text-red-700 bg-red-50',
  cancelled: 'text-gray-500 bg-gray-100',
}

export default async function PortalPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params

  const res = await fetch(`${BACKEND_URL}/api/portal/${token}`, {
    cache: 'no-store',
  })

  if (res.status === 404 || res.status === 410) notFound()
  if (!res.ok) notFound()

  const { customer, org, invoices } = await res.json()

  const totalInvoiced    = invoices.reduce((s: number, i: any) => s + Number(i.total_incl_tax), 0)
  const totalPaid        = invoices.reduce((s: number, i: any) => s + Number(i.paid), 0)
  const totalOutstanding = invoices.reduce((s: number, i: any) => s + Number(i.outstanding), 0)

  const today = new Date().toLocaleDateString('en-MY', { day: '2-digit', month: 'long', year: 'numeric' })

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Statement of Account</h1>
            <p className="text-sm text-gray-500 mt-1">As of {today}</p>
            {org && <p className="text-xs text-gray-400 mt-1">Issued by {org.name}</p>}
          </div>
        </div>

        {/* KPI cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-lg border border-gray-200 p-4">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Total Invoiced</p>
            <p className="text-xl font-bold text-gray-900 tabular-nums">{formatCurrency(totalInvoiced)}</p>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 p-4">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Total Paid</p>
            <p className="text-xl font-bold text-green-600 tabular-nums">{formatCurrency(totalPaid)}</p>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 p-4">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Outstanding</p>
            <p className={cn('text-xl font-bold tabular-nums', totalOutstanding > 0 ? 'text-red-600' : 'text-gray-400')}>
              {formatCurrency(totalOutstanding)}
            </p>
          </div>
        </div>

        {/* Invoice table */}
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100">
            <h2 className="font-semibold text-gray-900">Invoice History — {customer?.name}</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  {['Invoice #', 'Date', 'Due Date', 'Total', 'Paid', 'Outstanding', 'Status'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {invoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-sm text-gray-400">
                      No invoices found.
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv: any) => (
                    <tr key={inv.id}>
                      <td className="px-4 py-3 font-mono text-xs font-medium text-gray-900">{inv.invoice_number}</td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap tabular-nums">{formatDate(inv.invoice_date)}</td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums text-gray-600">
                        {inv.due_date ? formatDate(inv.due_date) : '—'}
                      </td>
                      <td className="px-4 py-3 font-medium tabular-nums text-right text-gray-900">
                        {formatCurrency(inv.total_incl_tax, inv.currency_code ?? 'MYR')}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-right text-green-700">
                        {inv.paid > 0 ? formatCurrency(inv.paid, inv.currency_code ?? 'MYR') : '—'}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-right font-semibold">
                        <span className={inv.outstanding > 0 ? 'text-red-600' : 'text-gray-400'}>
                          {inv.outstanding > 0 ? formatCurrency(inv.outstanding, inv.currency_code ?? 'MYR') : '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={cn('badge text-xs', STATUS_BADGE[inv.status] ?? 'text-gray-500 bg-gray-100')}>
                          {inv.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {invoices.length > 0 && (
                <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                  <tr>
                    <td colSpan={3} className="px-4 py-3 text-sm font-semibold text-gray-700 text-right">Totals</td>
                    <td className="px-4 py-3 font-bold tabular-nums text-right text-gray-900">{formatCurrency(totalInvoiced)}</td>
                    <td className="px-4 py-3 font-bold tabular-nums text-right text-green-700">{formatCurrency(totalPaid)}</td>
                    <td className="px-4 py-3 font-bold tabular-nums text-right text-red-600">{formatCurrency(totalOutstanding)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        <p className="text-center text-xs text-gray-400">
          This statement was generated automatically. For queries, contact {org?.name ?? 'your supplier'}.
        </p>
      </div>
    </div>
  )
}
