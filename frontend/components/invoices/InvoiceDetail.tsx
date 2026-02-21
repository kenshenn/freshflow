'use client'

import { useState } from 'react'
import Link from 'next/link'
import QRCode from 'react-qr-code'
import {
  ArrowLeft,
  FileDown,
  ReceiptText,
  User,
  CalendarDays,
  ShieldCheck,
  CheckCircle2,
  Loader2,
} from 'lucide-react'
import { toast } from 'sonner'
import type { Invoice, InvoiceLineItem, LHDNStatus, InvoiceStatus } from '@/types/database'
import InvoiceStatusBadge from './InvoiceStatusBadge'
import LHDNSubmitButton from './LHDNSubmitButton'
import { cn, formatCurrency, formatDate, formatDateTime } from '@/lib/utils'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'

/* LHDN MyInvois portal base URL for QR code verification */
const LHDN_PORTAL = 'https://myinvois.hasil.gov.my'

/* ════════════════════════════════════════════════════════════════════════
   InvoiceDetail — full invoice detail page (client component)
════════════════════════════════════════════════════════════════════════ */
interface Props {
  invoice: Invoice
}

export default function InvoiceDetail({ invoice }: Props) {
  const [lhdnStatus,    setLhdnStatus]    = useState(invoice.lhdn_status)
  const [paymentStatus, setPaymentStatus] = useState<InvoiceStatus>(invoice.status)
  const [markingPaid,   setMarkingPaid]   = useState(false)

  const currency  = invoice.currency_code ?? 'MYR'
  const lineItems = (invoice.line_items ?? []) as InvoiceLineItem[]

  const canSubmit   = ['draft', 'rejected'].includes(lhdnStatus)
  const isValidated = lhdnStatus === 'validated'
  const canMarkPaid = !['paid', 'cancelled'].includes(paymentStatus)

  async function handleMarkPaid() {
    setMarkingPaid(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/invoices/${invoice.id}/status`, {
        method:  'PATCH',
        headers: await getAuthHeaders(),
        body:    JSON.stringify({ status: 'paid' }),
      })
      if (!res.ok) throw new Error('Failed to update status')
      setPaymentStatus('paid')
      toast.success('Invoice marked as paid')
    } catch {
      toast.error('Could not update invoice status')
    } finally {
      setMarkingPaid(false)
    }
  }

  // QR code value: LHDN verification URL when UUID is present, else invoice number
  const qrValue = invoice.lhdn_uuid
    ? `${LHDN_PORTAL}/${invoice.lhdn_uuid}/share/${invoice.lhdn_uuid}`
    : invoice.invoice_number

  return (
    <div className="space-y-6">

      {/* ── Breadcrumb ────────────────────────────────────────────── */}
      <nav className="flex items-center gap-2 text-sm text-gray-500">
        <Link href="/invoices" className="flex items-center gap-1 hover:text-gray-800 transition-colors">
          <ArrowLeft className="h-3.5 w-3.5" />
          Invoices
        </Link>
        <span>/</span>
        <span className="font-mono font-medium text-gray-900">{invoice.invoice_number}</span>
      </nav>

      {/* ── Page header ──────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1 className="font-mono">{invoice.invoice_number}</h1>
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <InvoiceStatusBadge status={lhdnStatus} />
            <span className={cn(
              'badge',
              paymentStatus === 'issued'    && 'text-brand-700 bg-brand-50',
              paymentStatus === 'paid'      && 'text-green-700 bg-green-50',
              paymentStatus === 'overdue'   && 'text-red-700 bg-red-50',
              paymentStatus === 'cancelled' && 'text-gray-500 bg-gray-100',
              paymentStatus === 'draft'     && 'text-gray-600 bg-gray-100',
            )}>
              {paymentStatus}
            </span>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => window.open(`/invoices/${invoice.id}/print`, '_blank')}
            className="btn-secondary"
          >
            <FileDown className="h-4 w-4" />
            Export PDF
          </button>
          {canMarkPaid && (
            <button
              type="button"
              onClick={handleMarkPaid}
              disabled={markingPaid}
              className="btn-secondary text-green-700 border-green-300 hover:bg-green-50"
            >
              {markingPaid
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <CheckCircle2 className="h-4 w-4" />}
              Mark as Paid
            </button>
          )}
          <LHDNSubmitButton
            invoiceId={invoice.id}
            disabled={!canSubmit}
            onStatusChange={s => setLhdnStatus(s as LHDNStatus)}
          />
        </div>
      </div>

      {/* ── Content grid ─────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">

        {/* ── Main column: line items + notes ── */}
        <div className="lg:col-span-2 space-y-6">

          {/* Line items card */}
          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2">
              <ReceiptText className="h-4 w-4 text-gray-400" />
              <h3>Line Items</h3>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    {['#', 'Description', 'Qty', 'UoM', 'Unit Price', 'SST%', 'SST Amt', 'Total'].map(h => (
                      <th
                        key={h}
                        className="px-3 py-2.5 text-left text-xs font-medium text-gray-500 uppercase whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {lineItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-3 py-8 text-center text-sm text-gray-400">
                        No line items.
                      </td>
                    </tr>
                  ) : (
                    lineItems.map((item, i) => (
                      <tr key={item.id} className="hover:bg-gray-50">
                        <td className="px-3 py-2.5 text-gray-400 tabular-nums">{i + 1}</td>
                        <td className="px-3 py-2.5 text-gray-900">
                          {item.description}
                          {item.product?.sku && (
                            <span className="ml-2 text-xs text-gray-400 font-mono">
                              [{item.product.sku}]
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{item.quantity}</td>
                        <td className="px-3 py-2.5 text-gray-500">{item.unit_of_measure}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {formatCurrency(item.unit_price, currency)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {item.sst_applicable ? `${item.sst_rate}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {item.sst_applicable ? formatCurrency(item.sst_amount, currency) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                          {formatCurrency(item.line_total, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Totals footer */}
            <div className="border-t border-gray-100 px-4 py-4 flex justify-end">
              <div className="w-64 text-sm space-y-1.5">
                <TotalRow label="Subtotal"      value={formatCurrency(invoice.subtotal, currency)} />
                {invoice.discount_amount > 0 && (
                  <TotalRow
                    label="Discount"
                    value={`(${formatCurrency(invoice.discount_amount, currency)})`}
                  />
                )}
                <TotalRow label="Tax Exclusive" value={formatCurrency(invoice.total_excl_tax, currency)} />
                <TotalRow label="SST / Tax"     value={formatCurrency(invoice.tax_amount, currency)} />
                <div className="border-t border-gray-300 pt-2">
                  <TotalRow
                    label="Total Payable"
                    value={formatCurrency(invoice.total_incl_tax, currency)}
                    bold
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Notes */}
          {invoice.notes && (
            <div className="card p-4">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Notes</p>
              <p className="text-sm text-gray-700 whitespace-pre-line">{invoice.notes}</p>
            </div>
          )}
        </div>

        {/* ── Sidebar ────────────────────────────────────────────── */}
        <div className="space-y-4">

          {/* Customer */}
          <div className="card p-4 space-y-2">
            <div className="flex items-center gap-2 mb-1">
              <User className="h-4 w-4 text-gray-400" />
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Customer</p>
            </div>
            <p className="font-semibold text-gray-900">{invoice.customer?.name ?? '—'}</p>
            {invoice.customer?.billing_address && (
              <p className="text-sm text-gray-600 whitespace-pre-line">
                {invoice.customer.billing_address}
              </p>
            )}
            {(invoice.customer?.billing_city || invoice.customer?.billing_postcode) && (
              <p className="text-sm text-gray-600">
                {[invoice.customer.billing_postcode, invoice.customer.billing_city]
                  .filter(Boolean)
                  .join(' ')}
              </p>
            )}
            {invoice.customer?.tin_number && (
              <p className="text-sm text-gray-600">
                TIN: <span className="font-mono">{invoice.customer.tin_number}</span>
              </p>
            )}
            {invoice.customer?.brn_ssm && (
              <p className="text-sm text-gray-600">
                BRN: <span className="font-mono">{invoice.customer.brn_ssm}</span>
              </p>
            )}
            {invoice.customer?.phone && (
              <p className="text-sm text-gray-600">{invoice.customer.phone}</p>
            )}
            {invoice.customer?.email && (
              <p className="text-sm text-gray-600">{invoice.customer.email}</p>
            )}
          </div>

          {/* Invoice details */}
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-3">
              <CalendarDays className="h-4 w-4 text-gray-400" />
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Details</p>
            </div>
            <dl className="text-sm space-y-2">
              <MetaDL label="Invoice Date"  value={formatDate(invoice.invoice_date)} />
              <MetaDL label="Due Date"      value={formatDate(invoice.due_date)} />
              <MetaDL label="Currency"      value={invoice.currency_code ?? 'MYR'} />
              {invoice.exchange_rate !== 1 && (
                <MetaDL label="FX Rate"     value={String(invoice.exchange_rate)} />
              )}
              <MetaDL label="Created"       value={formatDateTime(invoice.created_at)} />
              {invoice.updated_at !== invoice.created_at && (
                <MetaDL label="Updated"     value={formatDateTime(invoice.updated_at)} />
              )}
            </dl>
          </div>

          {/* LHDN status + QR code */}
          <div className={cn(
            'card p-4 space-y-3',
            isValidated                    && 'border-green-300',
            lhdnStatus === 'rejected'      && 'border-red-300',
            lhdnStatus === 'pending'       && 'border-amber-300',
            lhdnStatus === 'submitted'     && 'border-blue-300',
          )}>
            <div className="flex items-center gap-2">
              <ShieldCheck className={cn(
                'h-4 w-4',
                isValidated               ? 'text-green-600' :
                lhdnStatus === 'rejected' ? 'text-red-500'   :
                'text-gray-400',
              )} />
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">LHDN MyInvois</p>
            </div>

            <dl className="text-sm space-y-2">
              <MetaDL label="Status"  value={lhdnStatus} />
              {invoice.lhdn_uin && (
                <MetaDL label="UIN"   value={invoice.lhdn_uin} mono />
              )}
              {invoice.lhdn_uuid && (
                <MetaDL
                  label="UUID"
                  value={invoice.lhdn_uuid.slice(0, 18) + '…'}
                  mono
                />
              )}
              {invoice.lhdn_submission_dt && (
                <MetaDL label="Submitted"  value={formatDateTime(invoice.lhdn_submission_dt)} />
              )}
              {invoice.lhdn_validation_dt && (
                <MetaDL label="Validated"  value={formatDateTime(invoice.lhdn_validation_dt)} />
              )}
            </dl>

            {/* Rejection reason */}
            {invoice.lhdn_rejection_reason && (
              <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {invoice.lhdn_rejection_reason}
              </div>
            )}

            {/* QR code (shown when LHDN UUID exists) */}
            {invoice.lhdn_uuid && (
              <div className="flex flex-col items-center gap-2 pt-1">
                <div className="bg-white rounded-xl border border-gray-200 p-3 inline-block shadow-sm">
                  <QRCode
                    value={qrValue}
                    size={140}
                    level="M"
                    bgColor="#ffffff"
                    fgColor="#111827"
                  />
                </div>
                <p className="text-xs text-gray-500 text-center leading-snug">
                  {isValidated
                    ? 'Scan to verify on LHDN MyInvois portal'
                    : 'LHDN submission reference'}
                </p>
                {isValidated && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700 bg-green-100 rounded-full px-2.5 py-0.5">
                    ✓ Validated e-Invoice
                  </span>
                )}
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  )
}

/* ─── Helpers ─────────────────────────────────────────────────────────── */
function TotalRow({
  label,
  value,
  bold,
}: {
  label: string
  value: string
  bold?: boolean
}) {
  return (
    <div className={cn('flex justify-between', bold ? 'font-semibold text-base' : 'text-gray-600')}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}

function MetaDL({
  label,
  value,
  mono,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-gray-500 shrink-0">{label}</dt>
      <dd className={cn('text-gray-900 text-right break-all', mono && 'font-mono text-xs')}>
        {value}
      </dd>
    </div>
  )
}
