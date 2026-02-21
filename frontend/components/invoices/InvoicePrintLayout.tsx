'use client'

import { useEffect } from 'react'
import { Printer, X } from 'lucide-react'
import QRCode from 'react-qr-code'
import type { Invoice, InvoiceLineItem } from '@/types/database'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/utils'

const LHDN_PORTAL = 'https://myinvois.hasil.gov.my'

/* ── Supplier identity (from env or sensible defaults) ──────────────────── */
const SUPPLIER = {
  name:         process.env.NEXT_PUBLIC_SUPPLIER_NAME     ?? 'FreshFlow Sdn Bhd',
  addressLine1: process.env.NEXT_PUBLIC_SUPPLIER_ADDR1    ?? 'No. 1, Jalan FreshFlow',
  city:         process.env.NEXT_PUBLIC_SUPPLIER_CITY     ?? 'Kuala Lumpur',
  postcode:     process.env.NEXT_PUBLIC_SUPPLIER_POSTCODE ?? '50480',
  phone:        process.env.NEXT_PUBLIC_SUPPLIER_PHONE    ?? '+60 00 000 0000',
  email:        process.env.NEXT_PUBLIC_SUPPLIER_EMAIL    ?? 'billing@freshflow.my',
  tin:          process.env.NEXT_PUBLIC_SUPPLIER_TIN      ?? 'C0000000000',
  brn:          process.env.NEXT_PUBLIC_SUPPLIER_BRN      ?? '202300000001',
  sst:          process.env.NEXT_PUBLIC_SUPPLIER_SST      ?? '',
  msic:         process.env.NEXT_PUBLIC_SUPPLIER_MSIC     ?? '46310',
}

/* ── Props ──────────────────────────────────────────────────────────────── */
interface Props {
  invoice: Invoice
}

/* ════════════════════════════════════════════════════════════════════════
   InvoicePrintLayout
   Renders a screen-preview with a toolbar, plus a clean print view.
   Auto-triggers window.print() ~400 ms after mount.
════════════════════════════════════════════════════════════════════════ */
export default function InvoicePrintLayout({ invoice }: Props) {
  const customer  = invoice.customer
  const lineItems = (invoice.line_items ?? []) as InvoiceLineItem[]
  const currency  = invoice.currency_code ?? 'MYR'
  const isValidated = invoice.lhdn_status === 'validated'

  useEffect(() => {
    const t = setTimeout(() => window.print(), 500)
    return () => clearTimeout(t)
  }, [])

  return (
    <>
      {/* ── Print CSS ─────────────────────────────────────────────────── */}
      <style>{`
        @page { size: A4 portrait; margin: 14mm 14mm 14mm 14mm; }
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      {/* ── Screen toolbar ─────────────────────────────────────────────── */}
      <div className="no-print fixed top-0 inset-x-0 z-50 flex items-center justify-between
                      bg-gray-800 text-white px-6 py-3 shadow-lg">
        <span className="text-sm font-medium">
          Invoice {invoice.invoice_number}
          {isValidated && (
            <span className="ml-3 text-xs bg-green-600 rounded-full px-2 py-0.5">Validated</span>
          )}
        </span>
        <div className="flex items-center gap-3">
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 rounded-md bg-brand-600 px-4 py-1.5
                       text-sm font-medium hover:bg-brand-700 transition-colors"
          >
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </button>
          <button
            onClick={() => window.close()}
            className="flex items-center gap-2 rounded-md border border-gray-600 px-3 py-1.5
                       text-sm text-gray-300 hover:bg-gray-700 transition-colors"
          >
            <X className="h-4 w-4" />
            Close
          </button>
        </div>
      </div>

      {/* ── Invoice body ──────────────────────────────────────────────── */}
      <div className="bg-white min-h-screen pt-16 print:pt-0">
        <div className="max-w-4xl mx-auto px-8 py-8 print:p-0">

          {/* Company header */}
          <div className="flex justify-between items-start mb-8">
            <div>
              <p className="text-2xl font-bold text-gray-900">{SUPPLIER.name}</p>
              <p className="text-sm text-gray-600 mt-1">
                {SUPPLIER.addressLine1}<br />
                {SUPPLIER.postcode} {SUPPLIER.city}, Malaysia
              </p>
              <p className="text-sm text-gray-600 mt-1">
                Tel: {SUPPLIER.phone}&ensp;·&ensp;{SUPPLIER.email}
              </p>
              <p className="text-sm text-gray-600">
                BRN: {SUPPLIER.brn}&ensp;·&ensp;TIN: {SUPPLIER.tin}
                {SUPPLIER.sst && <>&ensp;·&ensp;SST: {SUPPLIER.sst}</>}
              </p>
            </div>
            <div className="text-right">
              <p className="text-3xl font-extrabold tracking-widest text-brand-700">
                {isValidated ? 'TAX INVOICE' : 'INVOICE'}
              </p>
              <p className="text-xs text-gray-400 mt-1 uppercase tracking-wide">
                LHDN MyInvois 2026
              </p>
              <p className="text-xs text-gray-400">MSIC {SUPPLIER.msic}</p>
            </div>
          </div>

          {/* Invoice meta + Bill To */}
          <div className="grid grid-cols-2 gap-0 mb-8 border border-gray-200 rounded-lg overflow-hidden text-sm">
            {/* Bill To */}
            <div className="p-4">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                Bill To
              </p>
              <p className="font-semibold text-gray-900">{customer?.name ?? '—'}</p>
              {customer?.billing_address && (
                <p className="text-gray-600 mt-1 whitespace-pre-line">{customer.billing_address}</p>
              )}
              {(customer?.billing_postcode || customer?.billing_city) && (
                <p className="text-gray-600">
                  {[customer.billing_postcode, customer.billing_city, customer.billing_state]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              )}
              {customer?.tin_number && (
                <p className="text-gray-600 mt-1">TIN: <span className="font-mono">{customer.tin_number}</span></p>
              )}
              {customer?.brn_ssm && (
                <p className="text-gray-600">BRN: <span className="font-mono">{customer.brn_ssm}</span></p>
              )}
              {customer?.phone && (
                <p className="text-gray-600">Tel: {customer.phone}</p>
              )}
            </div>

            {/* Invoice details */}
            <div className="p-4 bg-gray-50 border-l border-gray-200">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">
                Invoice Details
              </p>
              <table className="w-full text-sm">
                <tbody>
                  <MetaRow label="Invoice No."  value={invoice.invoice_number} mono />
                  <MetaRow label="Date"         value={formatDate(invoice.invoice_date)} />
                  <MetaRow label="Due Date"     value={formatDate(invoice.due_date)} />
                  <MetaRow label="Currency"     value={currency} />
                  {invoice.exchange_rate !== 1 && (
                    <MetaRow label="Exchange Rate" value={String(invoice.exchange_rate)} />
                  )}
                  {invoice.lhdn_uin && (
                    <MetaRow label="LHDN UIN"   value={invoice.lhdn_uin} mono />
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Line items table */}
          <table className="w-full mb-8 text-sm">
            <thead>
              <tr className="border-b-2 border-gray-900">
                <th className="text-left  pb-2 font-semibold text-gray-900 w-7">#</th>
                <th className="text-left  pb-2 font-semibold text-gray-900">Description</th>
                <th className="text-right pb-2 font-semibold text-gray-900 w-16">Qty</th>
                <th className="text-right pb-2 font-semibold text-gray-900 w-14">UoM</th>
                <th className="text-right pb-2 font-semibold text-gray-900 w-24">Unit Price</th>
                <th className="text-right pb-2 font-semibold text-gray-900 w-14">SST%</th>
                <th className="text-right pb-2 font-semibold text-gray-900 w-24">SST Amt</th>
                <th className="text-right pb-2 font-semibold text-gray-900 w-24">Total</th>
              </tr>
            </thead>
            <tbody>
              {lineItems.map((item, i) => (
                <tr key={item.id} className="border-b border-gray-100">
                  <td className="py-2 text-gray-400">{i + 1}</td>
                  <td className="py-2 text-gray-900">
                    {item.description}
                    {item.product?.sku && (
                      <span className="ml-2 text-xs text-gray-400 font-mono">[{item.product.sku}]</span>
                    )}
                  </td>
                  <td className="py-2 text-right tabular-nums">{item.quantity}</td>
                  <td className="py-2 text-right text-gray-500">{item.unit_of_measure}</td>
                  <td className="py-2 text-right tabular-nums">{formatCurrency(item.unit_price, currency)}</td>
                  <td className="py-2 text-right tabular-nums">
                    {item.sst_applicable ? `${item.sst_rate}%` : '—'}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {item.sst_applicable ? formatCurrency(item.sst_amount, currency) : '—'}
                  </td>
                  <td className="py-2 text-right font-medium tabular-nums">
                    {formatCurrency(item.line_total, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div className="flex justify-end mb-8">
            <div className="w-72 text-sm space-y-1">
              <TotalRow label="Subtotal"     value={formatCurrency(invoice.subtotal, currency)} />
              {invoice.discount_amount > 0 && (
                <TotalRow
                  label="Discount"
                  value={`(${formatCurrency(invoice.discount_amount, currency)})`}
                />
              )}
              <TotalRow label="Tax Exclusive"  value={formatCurrency(invoice.total_excl_tax, currency)} />
              <TotalRow label="SST / Tax"      value={formatCurrency(invoice.tax_amount, currency)} />
              <div className="border-t-2 border-gray-900 pt-2 mt-2">
                <TotalRow
                  label="Total Payable"
                  value={formatCurrency(invoice.total_incl_tax, currency)}
                  bold
                />
              </div>
            </div>
          </div>

          {/* Notes */}
          {invoice.notes && (
            <div className="mb-6 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-gray-700">
              <p className="font-semibold text-xs text-amber-700 uppercase mb-1">Notes</p>
              {invoice.notes}
            </div>
          )}

          {/* LHDN validation stamp */}
          {isValidated && (
            <div className="mb-6 border-2 border-green-500 rounded-lg p-4 bg-green-50">
              <div className="flex items-start justify-between gap-6">
                {/* Text details */}
                <div className="text-sm space-y-0.5 flex-1">
                  <p className="font-bold text-green-800">LHDN MyInvois — Validated e-Invoice</p>
                  <p className="text-green-700">
                    UIN:&ensp;<span className="font-mono font-medium">{invoice.lhdn_uin}</span>
                  </p>
                  {invoice.lhdn_uuid && (
                    <p className="text-green-600 text-xs font-mono break-all">{invoice.lhdn_uuid}</p>
                  )}
                  <p className="text-green-700">
                    Validated: {formatDateTime(invoice.lhdn_validation_dt)}
                  </p>
                  {invoice.lhdn_submission_dt && (
                    <p className="text-xs text-green-600">
                      Submitted: {formatDateTime(invoice.lhdn_submission_dt)}
                    </p>
                  )}
                </div>

                {/* QR code */}
                {invoice.lhdn_uuid && (
                  <div className="flex flex-col items-center gap-1 shrink-0">
                    <div className="bg-white p-2 rounded-lg border border-green-300">
                      <QRCode
                        value={`${LHDN_PORTAL}/${invoice.lhdn_uuid}/share/${invoice.lhdn_uuid}`}
                        size={88}
                        level="M"
                        bgColor="#ffffff"
                        fgColor="#14532d"
                      />
                    </div>
                    <p className="text-xs text-green-700 text-center font-medium">✓ VALIDATED</p>
                    <p className="text-xs text-green-600 text-center leading-tight">
                      Scan to verify<br />on LHDN portal
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {invoice.lhdn_status === 'rejected' && (
            <div className="mb-6 border-2 border-red-400 rounded-lg p-4 bg-red-50">
              <p className="font-bold text-red-800">LHDN MyInvois — Rejected</p>
              {invoice.lhdn_rejection_reason && (
                <p className="text-sm text-red-700 mt-1">{invoice.lhdn_rejection_reason}</p>
              )}
            </div>
          )}

          {/* Footer */}
          <div className="border-t border-gray-200 pt-6 text-xs text-gray-400 text-center space-y-1">
            <p>This is a computer-generated document. No signature required.</p>
            <p>
              {SUPPLIER.name}&ensp;·&ensp;BRN: {SUPPLIER.brn}&ensp;·&ensp;TIN: {SUPPLIER.tin}
              {SUPPLIER.sst && <>&ensp;·&ensp;SST Reg: {SUPPLIER.sst}</>}
            </p>
            <p>MSIC: {SUPPLIER.msic} — Wholesale of fruit and vegetables</p>
          </div>

        </div>
      </div>
    </>
  )
}

/* ─── Helpers ─────────────────────────────────────────────────────────── */
function MetaRow({
  label,
  value,
  mono,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <tr>
      <td className="py-0.5 pr-3 text-gray-500 font-medium whitespace-nowrap text-xs uppercase tracking-wide">
        {label}
      </td>
      <td className={`py-0.5 text-gray-900 ${mono ? 'font-mono text-xs' : ''}`}>
        {value}
      </td>
    </tr>
  )
}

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
    <div className={`flex justify-between ${bold ? 'font-bold text-base' : 'text-gray-700'}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}
