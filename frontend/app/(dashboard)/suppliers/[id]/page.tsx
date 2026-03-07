import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import PrintButton from '@/components/customers/PrintButton'
import SupplierPaymentButton from '@/components/suppliers/SupplierPaymentButton'

export const metadata: Metadata = { title: 'Supplier Statement' }

const PO_BADGE: Record<string, string> = {
  draft:    'text-gray-600 bg-gray-100',
  ordered:  'text-blue-700 bg-blue-50',
  partial:  'text-amber-700 bg-amber-50',
  received: 'text-green-700 bg-green-50',
}

export default async function SupplierStatementPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()

  const { data: supplier } = await supabase
    .from('suppliers')
    .select('*')
    .eq('id', id)
    .single()

  if (!supplier) notFound()

  const { data: pos } = await supabase
    .from('purchase_orders')
    .select('id, po_number, order_date, expected_date, status, total_amount, currency_code')
    .eq('supplier_id', id)
    .not('status', 'eq', 'cancelled')
    .order('order_date', { ascending: false })

  const poList = pos ?? []

  const { data: supplierPayments } = await supabase
    .from('supplier_payments')
    .select('id, amount, payment_date, payment_method, reference_number, po_id')
    .eq('supplier_id', id)
    .order('payment_date', { ascending: false })

  const totalPaid = (supplierPayments ?? []).reduce((s, p) => s + Number(p.amount), 0)

  const totalOrdered     = poList.reduce((s, p) => s + Number(p.total_amount ?? 0), 0)
  const totalReceived    = poList.filter(p => p.status === 'received')
                                 .reduce((s, p) => s + Number(p.total_amount ?? 0), 0)
  const totalOutstanding = totalOrdered - totalReceived
  const today = new Date().toLocaleDateString('en-MY', { day: '2-digit', month: 'long', year: 'numeric' })

  return (
    <div className="space-y-6">

      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-gray-500">
        <Link href="/suppliers" className="flex items-center gap-1 hover:text-gray-800 transition-colors">
          <ArrowLeft className="h-3.5 w-3.5" />
          Suppliers
        </Link>
        <span>/</span>
        <span className="font-medium text-gray-900">{supplier.name}</span>
        <span>/</span>
        <span>Statement</span>
      </nav>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1>Purchase Statement</h1>
          <p className="text-sm text-gray-500 mt-1">
            As of {today} · {supplier.name}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SupplierPaymentButton supplierId={supplier.id} />
          <PrintButton />
        </div>
      </div>

      {/* Supplier details + KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Supplier info */}
        <div className="card p-4 space-y-1">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Supplier</p>
          <p className="font-semibold text-gray-900">{supplier.name}</p>
          {supplier.tin_number && (
            <p className="text-xs text-gray-500">TIN: <span className="font-mono">{supplier.tin_number}</span></p>
          )}
          {supplier.brn_ssm && (
            <p className="text-xs text-gray-500">BRN: <span className="font-mono">{supplier.brn_ssm}</span></p>
          )}
          {supplier.phone && <p className="text-xs text-gray-500">{supplier.phone}</p>}
          {supplier.email && <p className="text-xs text-gray-500">{supplier.email}</p>}
          {supplier.city && (
            <p className="text-xs text-gray-500">
              {[supplier.postcode, supplier.city].filter(Boolean).join(' ')}
            </p>
          )}
        </div>

        {/* KPI cards */}
        <div className="card p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Total Ordered</p>
          <p className="text-xl font-bold text-gray-900 tabular-nums">{formatCurrency(totalOrdered)}</p>
          <p className="text-xs text-gray-400 mt-1">{poList.length} purchase order{poList.length !== 1 ? 's' : ''}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Received</p>
          <p className="text-xl font-bold text-green-600 tabular-nums">{formatCurrency(totalReceived)}</p>
          <p className="text-xs text-gray-400 mt-1">fully received POs</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Outstanding</p>
          <p className={cn(
            'text-xl font-bold tabular-nums',
            totalOutstanding > 0 ? 'text-amber-600' : 'text-gray-400',
          )}>
            {formatCurrency(totalOutstanding)}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            {totalOutstanding > 0 ? 'pending delivery' : 'all received'}
          </p>
        </div>
      </div>

      {/* PO table */}
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100">
          <h3>Purchase Order History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <caption className="sr-only">Purchase order history for {supplier.name}</caption>
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['PO #', 'Order Date', 'Expected Date', 'Amount', 'Status'].map(h => (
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
              {poList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-sm text-gray-400">
                    No purchase orders found for this supplier.
                  </td>
                </tr>
              ) : (
                poList.map(po => (
                  <tr key={po.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <Link
                        href={`/purchase-orders/${po.id}`}
                        className="font-mono text-brand-600 hover:underline text-xs font-medium"
                      >
                        {po.po_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap tabular-nums">
                      {formatDate(po.order_date)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      <span className={cn(
                        'text-sm',
                        po.status === 'ordered' && po.expected_date && po.expected_date < new Date().toISOString().slice(0, 10)
                          ? 'text-red-600 font-medium'
                          : 'text-gray-600',
                      )}>
                        {po.expected_date ? formatDate(po.expected_date) : '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium tabular-nums text-right text-gray-900">
                      {formatCurrency(po.total_amount ?? 0, po.currency_code ?? 'MYR')}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('badge text-xs', PO_BADGE[po.status] ?? PO_BADGE.draft)}>
                        {po.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {poList.length > 0 && (
              <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-sm font-semibold text-gray-700 text-right">
                    Total
                  </td>
                  <td className="px-4 py-3 font-bold tabular-nums text-right text-gray-900">
                    {formatCurrency(totalOrdered)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Payments */}
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <h3>Payment History</h3>
          <span className="text-sm font-semibold text-green-600">{formatCurrency(totalPaid)} total paid</span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['Date', 'Amount', 'Method', 'Reference', 'PO'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(supplierPayments ?? []).length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-400">No payments recorded yet.</td></tr>
              ) : (supplierPayments ?? []).map(p => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{formatDate(p.payment_date)}</td>
                  <td className="px-4 py-3 font-semibold tabular-nums text-green-700">{formatCurrency(p.amount)}</td>
                  <td className="px-4 py-3 text-gray-500 capitalize">{p.payment_method?.replace('_', ' ')}</td>
                  <td className="px-4 py-3 text-gray-500 font-mono text-xs">{p.reference_number ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-500 font-mono text-xs">{p.po_id?.slice(0, 8) ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  )
}
