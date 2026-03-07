import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge'
import PrintButton from '@/components/customers/PrintButton'
import PortalLinkButton from '@/components/customers/PortalLinkButton'

export const metadata: Metadata = { title: 'Customer Statement' }

const PAYMENT_BADGE: Record<string, string> = {
  draft:     'text-gray-600 bg-gray-100',
  issued:    'text-brand-700 bg-brand-50',
  paid:      'text-green-700 bg-green-50',
  overdue:   'text-red-700 bg-red-50',
  cancelled: 'text-gray-500 bg-gray-100',
}

export default async function CustomerStatementPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()

  // Fetch customer
  const { data: customer } = await supabase
    .from('customers')
    .select('*')
    .eq('id', id)
    .single()

  if (!customer) notFound()

  // Fetch invoices (exclude draft + cancelled)
  const { data: invoices } = await supabase
    .from('invoices')
    .select('id, invoice_number, invoice_date, due_date, total_incl_tax, status, lhdn_status, currency_code')
    .eq('customer_id', id)
    .not('status', 'in', '("draft","cancelled")')
    .order('invoice_date', { ascending: false })

  const invoiceList = invoices ?? []
  const invoiceIds  = invoiceList.map(i => i.id)

  // Fetch all payments for these invoices
  const { data: payments } = invoiceIds.length
    ? await supabase.from('payments').select('invoice_id, amount').in('invoice_id', invoiceIds)
    : { data: [] }

  // Map payments by invoice_id
  const paidByInvoice = new Map<string, number>()
  for (const p of payments ?? []) {
    paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) ?? 0) + Number(p.amount))
  }

  // Compute per-invoice outstanding
  const rows = invoiceList.map(inv => {
    const paid        = paidByInvoice.get(inv.id) ?? 0
    const outstanding = Math.max(0, Number(inv.total_incl_tax) - paid)
    return { ...inv, paid, outstanding }
  })

  const totalInvoiced    = rows.reduce((s, r) => s + Number(r.total_incl_tax), 0)
  const totalPaid        = rows.reduce((s, r) => s + r.paid, 0)
  const totalOutstanding = rows.reduce((s, r) => s + r.outstanding, 0)

  const { data: creditNotes } = await supabase
    .from('credit_notes')
    .select('id, total_amount')
    .eq('customer_id', id)
    .eq('status', 'issued')

  const cnIds = (creditNotes ?? []).map(cn => cn.id)

  const { data: creditApps } = cnIds.length
    ? await supabase
        .from('credit_applications')
        .select('credit_note_id, amount')
        .in('credit_note_id', cnIds)
    : { data: [] }

  const appliedByCn = new Map<string, number>()
  for (const app of creditApps ?? []) {
    appliedByCn.set(app.credit_note_id, (appliedByCn.get(app.credit_note_id) ?? 0) + Number(app.amount))
  }

  const availableCredit = (creditNotes ?? []).reduce((s, cn) => {
    const applied = appliedByCn.get(cn.id) ?? 0
    return s + Math.max(0, Number(cn.total_amount) - applied)
  }, 0)

  const today  = new Date().toLocaleDateString('en-MY', { day: '2-digit', month: 'long', year: 'numeric' })

  return (
    <div className="space-y-6">

      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-gray-500">
        <Link href="/customers" className="flex items-center gap-1 hover:text-gray-800 transition-colors">
          <ArrowLeft className="h-3.5 w-3.5" />
          Customers
        </Link>
        <span>/</span>
        <span className="font-medium text-gray-900">{customer.name}</span>
        <span>/</span>
        <span>Statement</span>
      </nav>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1>Statement of Account</h1>
          <p className="text-sm text-gray-500 mt-1">
            As of {today} · {customer.name}
          </p>
        </div>
        <div className="flex gap-2">
          <PortalLinkButton customerId={customer.id} />
          <PrintButton />
        </div>
      </div>

      {/* Customer details + summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Customer info */}
        <div className="card p-4 sm:col-span-2 lg:col-span-1 space-y-1">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Customer</p>
          <p className="font-semibold text-gray-900">{customer.name}</p>
          {customer.customer_code && (
            <p className="text-xs text-gray-400 font-mono">{customer.customer_code}</p>
          )}
          {customer.tin_number && (
            <p className="text-xs text-gray-500">TIN: <span className="font-mono">{customer.tin_number}</span></p>
          )}
          {customer.phone && <p className="text-xs text-gray-500">{customer.phone}</p>}
          {customer.email && <p className="text-xs text-gray-500">{customer.email}</p>}
          {customer.billing_city && (
            <p className="text-xs text-gray-500">{[customer.billing_postcode, customer.billing_city].filter(Boolean).join(' ')}</p>
          )}
          <p className="text-xs text-gray-400 mt-2">
            Terms: {customer.payment_terms_days}d · Limit: {formatCurrency(customer.credit_limit)}
          </p>
        </div>

        {/* Summary KPIs */}
        <div className="card p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Total Invoiced</p>
          <p className="text-xl font-bold text-gray-900 tabular-nums">{formatCurrency(totalInvoiced)}</p>
          <p className="text-xs text-gray-400 mt-1">{rows.length} invoice{rows.length !== 1 ? 's' : ''}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Total Paid</p>
          <p className="text-xl font-bold text-green-600 tabular-nums">{formatCurrency(totalPaid)}</p>
          <p className="text-xs text-gray-400 mt-1">across all invoices</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Outstanding</p>
          <p className={cn(
            'text-xl font-bold tabular-nums',
            totalOutstanding > 0 ? 'text-red-600' : 'text-gray-400',
          )}>
            {formatCurrency(totalOutstanding)}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {totalOutstanding > 0 ? 'balance due' : 'fully settled'}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Available Credit</p>
          <p className={cn(
            'text-xl font-bold tabular-nums',
            availableCredit > 0 ? 'text-green-600' : 'text-gray-400',
          )}>
            {formatCurrency(availableCredit)}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {availableCredit > 0 ? 'from credit notes' : 'no credit notes'}
          </p>
        </div>
      </div>

      {/* Invoice table */}
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100">
          <h3>Invoice History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <caption className="sr-only">Statement of account for {customer.name}</caption>
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['Invoice #', 'Date', 'Due Date', 'Total', 'Paid', 'Outstanding', 'Status', 'LHDN'].map(h => (
                  <th
                    key={h}
                    className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-gray-400">
                    No invoices found for this customer.
                  </td>
                </tr>
              ) : (
                rows.map(row => (
                  <tr key={row.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <Link
                        href={`/invoices/${row.id}`}
                        className="font-mono text-brand-600 hover:underline text-xs font-medium"
                      >
                        {row.invoice_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap tabular-nums">
                      {formatDate(row.invoice_date)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      <span className={cn(
                        'text-sm',
                        row.outstanding > 0 && row.due_date && row.due_date < new Date().toISOString().slice(0, 10)
                          ? 'text-red-600 font-medium'
                          : 'text-gray-600',
                      )}>
                        {row.due_date ? formatDate(row.due_date) : '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium tabular-nums text-right text-gray-900">
                      {formatCurrency(row.total_incl_tax, row.currency_code ?? 'MYR')}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-right text-green-700">
                      {row.paid > 0 ? formatCurrency(row.paid, row.currency_code ?? 'MYR') : '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-right font-semibold">
                      <span className={row.outstanding > 0 ? 'text-red-600' : 'text-gray-400'}>
                        {row.outstanding > 0
                          ? formatCurrency(row.outstanding, row.currency_code ?? 'MYR')
                          : '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('badge text-xs', PAYMENT_BADGE[row.status] ?? PAYMENT_BADGE.draft)}>
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <InvoiceStatusBadge status={row.lhdn_status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-sm font-semibold text-gray-700 text-right">
                    Totals
                  </td>
                  <td className="px-4 py-3 font-bold tabular-nums text-right text-gray-900">
                    {formatCurrency(totalInvoiced)}
                  </td>
                  <td className="px-4 py-3 font-bold tabular-nums text-right text-green-700">
                    {formatCurrency(totalPaid)}
                  </td>
                  <td className="px-4 py-3 font-bold tabular-nums text-right text-red-600">
                    {formatCurrency(totalOutstanding)}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

    </div>
  )
}
