'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import QRCode from 'react-qr-code'
import {
  ArrowLeft,
  Bookmark,
  Copy,
  FileDown,
  ReceiptText,
  User,
  CalendarDays,
  ShieldCheck,
  CheckCircle2,
  Loader2,
  PlusCircle,
  CreditCard,
  FileMinus,
  ClipboardCheck,
  XCircle,
  Truck,
  MessageCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import type { Invoice, InvoiceLineItem, LHDNStatus, InvoiceStatus } from '@/types/database'
import InvoiceStatusBadge from './InvoiceStatusBadge'
import LHDNSubmitButton from './LHDNSubmitButton'
import PaymentModal from './PaymentModal'
import CreditNoteModal from './CreditNoteModal'
import { cn, formatCurrency, formatDate, formatDateTime } from '@/lib/utils'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'
import { useIsAdmin } from '@/hooks/useOrgRole'

interface Payment {
  id:               string
  payment_date:     string
  amount:           number
  payment_method:   string
  reference_number: string | null
  notes:            string | null
  created_at:       string
}

interface WAMessage {
  id:            string
  sent_at:       string
  template_name: string
  phone_to:      string
  status:        string
}

/* LHDN MyInvois portal base URL for QR code verification */
const LHDN_PORTAL = 'https://myinvois.hasil.gov.my'

/* ════════════════════════════════════════════════════════════════════════
   InvoiceDetail — full invoice detail page (client component)
════════════════════════════════════════════════════════════════════════ */
interface Props {
  invoice: Invoice
}

export default function InvoiceDetail({ invoice }: Props) {
  const router = useRouter()
  const isAdmin = useIsAdmin()

  const [lhdnStatus,       setLhdnStatus]       = useState(invoice.lhdn_status)
  const [paymentStatus,    setPaymentStatus]     = useState<InvoiceStatus>(invoice.status)
  const [markingPaid,        setMarkingPaid]         = useState(false)
  const [cancelling,         setCancelling]          = useState(false)
  const [payments,           setPayments]            = useState<Payment[]>([])
  const [showPaymentModal,   setShowPaymentModal]    = useState(false)
  const [showCreditModal,    setShowCreditModal]     = useState(false)
  const [creditNotes,        setCreditNotes]         = useState<{ credit_note_number: string; total_amount: number; issue_date: string }[]>([])
  const [linkedDNs,          setLinkedDNs]           = useState<{ id: string; dn_number: string; delivery_date: string; status: string }[]>([])
  const [sendingWA,          setSendingWA]           = useState(false)
  const [waMessages,         setWAMessages]          = useState<WAMessage[]>([])

  // Load existing payments and credit notes on mount
  useEffect(() => {
    async function loadPayments() {
      try {
        const res = await fetch(`${BACKEND_URL}/api/payments?invoice_id=${invoice.id}`, {
          headers: await getAuthHeaders(),
        })
        if (res.ok) {
          const data = await res.json()
          setPayments(Array.isArray(data) ? data : [])
        }
      } catch {
        // silently fail — payments section is optional
      }
    }
    async function loadCreditNotes() {
      try {
        const res = await fetch(`${BACKEND_URL}/api/credit-notes/?invoice_id=${invoice.id}`, {
          headers: await getAuthHeaders(),
        })
        if (res.ok) {
          const data = await res.json()
          setCreditNotes(Array.isArray(data) ? data : [])
        }
      } catch { /* silent */ }
    }
    async function loadLinkedDNs() {
      try {
        const res = await fetch(`${BACKEND_URL}/api/delivery-notes/?invoice_id=${invoice.id}`, {
          headers: await getAuthHeaders(),
        })
        if (res.ok) {
          const data = await res.json()
          setLinkedDNs(Array.isArray(data) ? data : [])
        }
      } catch { /* silent */ }
    }
    async function loadWAMessages() {
      try {
        const res = await fetch(`${BACKEND_URL}/api/whatsapp/messages?invoice_id=${invoice.id}`, {
          headers: await getAuthHeaders(),
        })
        if (res.ok) {
          const data = await res.json()
          setWAMessages(Array.isArray(data) ? data : [])
        }
      } catch { /* silent */ }
    }
    loadPayments()
    loadCreditNotes()
    loadLinkedDNs()
    loadWAMessages()
  }, [invoice.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handlePaymentRecorded() {
    // Reload payments list
    try {
      const res = await fetch(`${BACKEND_URL}/api/payments?invoice_id=${invoice.id}`, {
        headers: await getAuthHeaders(),
      })
      if (res.ok) {
        const data = await res.json()
        setPayments(Array.isArray(data) ? data : [])
        // Check if fully paid
        const total = data.reduce((s: number, p: Payment) => s + Number(p.amount), 0)
        if (total >= invoice.total_incl_tax) {
          setPaymentStatus('paid')
        }
      }
    } catch {
      // ignore
    }
  }

  const currency  = invoice.currency_code ?? 'MYR'
  const lineItems = (invoice.line_items ?? []) as InvoiceLineItem[]

  const canSubmit      = ['draft', 'rejected'].includes(lhdnStatus)
  const isValidated    = lhdnStatus === 'validated'
  const canMarkPaid    = !['paid', 'cancelled'].includes(paymentStatus)
  const canCreditNote  = ['issued', 'paid', 'overdue'].includes(paymentStatus)
  const canCancelLHDN  = ['submitted', 'validated'].includes(lhdnStatus)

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

  async function handleCancelLHDN() {
    const reason = window.prompt(
      'Enter cancellation reason (LHDN allows cancellation within 72 hours of validation):'
    )
    if (!reason?.trim()) return
    if (!window.confirm('Cancel this e-invoice on LHDN? This cannot be undone.')) return
    setCancelling(true)
    try {
      const h   = await getAuthHeaders()
      const res = await fetch(
        `${BACKEND_URL}/api/lhdn/cancel/${invoice.id}?reason=${encodeURIComponent(reason)}`,
        { method: 'POST', headers: h },
      )
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail ?? 'Cancellation failed')
      toast.success('Invoice cancelled on LHDN')
      setLhdnStatus('cancelled' as LHDNStatus)
      setPaymentStatus('cancelled')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Cancellation failed')
    } finally {
      setCancelling(false)
    }
  }

  async function handleSaveTemplate() {
    const name = window.prompt('Template name:')
    if (!name?.trim()) return
    const res = await fetch(`${BACKEND_URL}/api/invoice-templates/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
      body: JSON.stringify({
        name: name.trim(),
        customer_id:   invoice.customer_id,
        currency_code: invoice.currency_code ?? 'MYR',
        notes:         invoice.notes,
        line_items: (invoice.line_items ?? []).map((l: any) => ({
          product_id:          l.product_id ?? '',
          description:         l.description ?? '',
          quantity:            Number(l.quantity) ?? 1,
          unit_of_measure:     l.unit_of_measure ?? 'KG',
          unit_price:          Number(l.unit_price) ?? 0,
          discount_pct:        Number(l.discount_pct) ?? 0,
          sst_applicable:      l.sst_applicable ?? false,
          sst_rate:            Number(l.sst_rate) ?? 0,
          msic_code:           l.msic_code ?? '',
          classification_code: l.classification_code ?? '',
        })),
      }),
    })
    if (res.ok) toast.success('Template saved')
    else toast.error('Failed to save template')
  }

  async function handleSendWhatsApp() {
    setSendingWA(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/whatsapp/send-invoice/${invoice.id}`, {
        method: 'POST',
        headers: await getAuthHeaders(),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail ?? 'Send failed')
      toast.success(`Sent to ${data.phone}`)
      // Reload WA messages
      const msgRes = await fetch(`${BACKEND_URL}/api/whatsapp/messages?invoice_id=${invoice.id}`, {
        headers: await getAuthHeaders(),
      })
      if (msgRes.ok) setWAMessages(await msgRes.json())
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'WhatsApp send failed')
    } finally {
      setSendingWA(false)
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
            onClick={() => router.push(`/invoices/new?from=${invoice.id}`)}
            className="btn-secondary"
          >
            <Copy className="h-4 w-4" />
            Duplicate
          </button>
          <button onClick={handleSaveTemplate} className="btn-secondary flex items-center gap-2">
            <Bookmark className="h-4 w-4" />
            Save as Template
          </button>
          <button
            type="button"
            onClick={() => window.open(`/invoices/${invoice.id}/print`, '_blank')}
            className="btn-secondary"
          >
            <FileDown className="h-4 w-4" />
            Export PDF
          </button>
          {invoice.customer?.phone && (
            <button
              type="button"
              onClick={handleSendWhatsApp}
              disabled={sendingWA}
              className="btn-secondary text-green-700 border-green-300 hover:bg-green-50"
            >
              {sendingWA
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <MessageCircle className="h-4 w-4" />}
              {sendingWA ? 'Sending…' : 'Send via WhatsApp'}
            </button>
          )}
          {canMarkPaid && isAdmin && (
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
          {canCreditNote && isAdmin && (
            <button
              type="button"
              onClick={() => setShowCreditModal(true)}
              className="btn-secondary text-amber-700 border-amber-300 hover:bg-amber-50"
            >
              <FileMinus className="h-4 w-4" />
              Issue Credit Note
            </button>
          )}
          <Link
            href={`/delivery-notes/new?invoice_id=${invoice.id}`}
            className="btn-secondary flex items-center gap-1.5 text-brand-700 border-brand-200 hover:bg-brand-50"
          >
            <ClipboardCheck className="h-4 w-4" />
            Create Delivery Note
          </Link>
          <LHDNSubmitButton
            invoiceId={invoice.id}
            disabled={!canSubmit}
            onStatusChange={s => setLhdnStatus(s as LHDNStatus)}
          />
          {canCancelLHDN && isAdmin && (
            <button
              type="button"
              onClick={handleCancelLHDN}
              disabled={cancelling}
              className="btn-secondary flex items-center gap-1.5 text-red-600 border-red-200 hover:bg-red-50"
            >
              {cancelling
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <XCircle className="h-4 w-4" />}
              {cancelling ? 'Cancelling…' : 'Cancel LHDN'}
            </button>
          )}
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
                    {['#', 'Description', 'Qty', 'UoM', 'Unit Price',
                      ...(lineItems.some(l => (l.discount_pct ?? 0) > 0) ? ['Disc %'] : []),
                      'SST%', 'SST Amt', 'Total'].map(h => (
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
                        {lineItems.some(l => (l.discount_pct ?? 0) > 0) && (
                          <td className="px-3 py-2.5 text-right tabular-nums text-green-700">
                            {(item.discount_pct ?? 0) > 0 ? `${item.discount_pct}%` : '—'}
                          </td>
                        )}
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

          {/* Payments card */}
          <div className="card p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-gray-400" />
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Payments</p>
              </div>
              {!['paid', 'cancelled'].includes(paymentStatus) && (
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(true)}
                  className="flex items-center gap-1 text-xs text-brand-600 hover:text-brand-700 font-medium"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  Record Payment
                </button>
              )}
            </div>

            {payments.length === 0 ? (
              <p className="text-sm text-gray-400 py-2">No payments recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {payments.map(p => (
                  <div key={p.id} className="flex items-center justify-between text-sm">
                    <div>
                      <span className="font-medium text-gray-800">{formatDate(p.payment_date)}</span>
                      <span className={cn(
                        'ml-2 badge text-xs',
                        p.payment_method === 'cash'          && 'bg-green-100 text-green-700',
                        p.payment_method === 'bank_transfer' && 'bg-blue-100 text-blue-700',
                        p.payment_method === 'cheque'        && 'bg-amber-100 text-amber-700',
                        p.payment_method === 'e_wallet'      && 'bg-purple-100 text-purple-700',
                        p.payment_method === 'other'         && 'bg-gray-100 text-gray-600',
                      )}>
                        {p.payment_method.replace('_', ' ')}
                      </span>
                      {p.reference_number && (
                        <span className="ml-2 text-xs text-gray-400 font-mono">{p.reference_number}</span>
                      )}
                    </div>
                    <span className="tabular-nums font-semibold text-gray-900">
                      {formatCurrency(p.amount, invoice.currency_code ?? 'MYR')}
                    </span>
                  </div>
                ))}

                {/* Outstanding */}
                {(() => {
                  const paid = payments.reduce((s, p) => s + Number(p.amount), 0)
                  const outstanding = invoice.total_incl_tax - paid
                  return outstanding > 0.005 ? (
                    <div className="border-t border-gray-100 pt-2 flex justify-between text-sm font-medium">
                      <span className="text-amber-700">Outstanding</span>
                      <span className="tabular-nums text-amber-700">
                        {formatCurrency(outstanding, invoice.currency_code ?? 'MYR')}
                      </span>
                    </div>
                  ) : (
                    <div className="border-t border-gray-100 pt-2 flex items-center gap-1 text-sm text-green-700">
                      <CheckCircle2 className="h-4 w-4" />
                      Fully paid
                    </div>
                  )
                })()}
              </div>
            )}
          </div>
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

      {/* Credit Notes section (shown if any exist) */}
      {creditNotes.length > 0 && (
        <div className="card p-4">
          <div className="flex items-center gap-2 mb-3">
            <FileMinus className="h-4 w-4 text-amber-500" />
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Credit Notes</p>
          </div>
          <div className="space-y-2">
            {creditNotes.map(cn => (
              <div key={cn.credit_note_number} className="flex items-center justify-between text-sm">
                <span className="font-mono font-medium text-gray-800">{cn.credit_note_number}</span>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-gray-400">{cn.issue_date}</span>
                  <span className="tabular-nums text-amber-700 font-medium">
                    ({formatCurrency(cn.total_amount, invoice.currency_code ?? 'MYR')})
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Linked Delivery Notes */}
      {linkedDNs.length > 0 && (
        <div className="card p-4">
          <div className="flex items-center gap-2 mb-3">
            <Truck className="h-4 w-4 text-brand-500" />
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Delivery Notes</p>
          </div>
          <div className="space-y-2">
            {linkedDNs.map(dn => (
              <div key={dn.id} className="flex items-center justify-between text-sm">
                <Link href={`/delivery-notes/${dn.id}`} className="font-mono font-medium text-brand-700 hover:underline">
                  {dn.dn_number}
                </Link>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-gray-400">{dn.delivery_date}</span>
                  <span className={cn('badge text-xs',
                    dn.status === 'delivered'  && 'text-green-700 bg-green-100',
                    dn.status === 'dispatched' && 'text-blue-700 bg-blue-100',
                    dn.status === 'returned'   && 'text-red-700 bg-red-100',
                    dn.status === 'draft'      && 'text-gray-600 bg-gray-100',
                  )}>
                    {dn.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* WhatsApp Message History */}
      {waMessages.length > 0 && (
        <div className="card p-4">
          <div className="flex items-center gap-2 mb-3">
            <MessageCircle className="h-4 w-4 text-green-500" />
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">WhatsApp History</p>
          </div>
          <div className="space-y-2">
            {waMessages.map(msg => (
              <div key={msg.id} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-400">{new Date(msg.sent_at).toLocaleString()}</span>
                  <span className="badge text-xs bg-green-50 text-green-700 font-mono">{msg.template_name}</span>
                  <span className="text-xs text-gray-500">{msg.phone_to}</span>
                </div>
                <span className={cn(
                  'badge text-xs',
                  msg.status === 'delivered' && 'bg-green-100 text-green-700',
                  msg.status === 'read'      && 'bg-blue-100 text-blue-700',
                  msg.status === 'sent'      && 'bg-gray-100 text-gray-600',
                  msg.status === 'failed'    && 'bg-red-100 text-red-700',
                )}>
                  {msg.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {showPaymentModal && (
        <PaymentModal
          invoiceId={invoice.id}
          outstandingAmount={Math.max(
            0,
            invoice.total_incl_tax - payments.reduce((s, p) => s + Number(p.amount), 0),
          )}
          onPaymentRecorded={handlePaymentRecorded}
          onClose={() => setShowPaymentModal(false)}
        />
      )}

      {/* Credit Note Modal */}
      {showCreditModal && (
        <CreditNoteModal
          invoiceId={invoice.id}
          invoiceNumber={invoice.invoice_number}
          lineItems={lineItems}
          currency={currency}
          onClose={() => setShowCreditModal(false)}
          onCreated={(cnNumber) => {
            setShowCreditModal(false)
            setCreditNotes(prev => [
              { credit_note_number: cnNumber, total_amount: 0, issue_date: new Date().toISOString().split('T')[0] },
              ...prev,
            ])
          }}
        />
      )}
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
