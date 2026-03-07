'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft, Package, Truck, Calendar, CheckCircle2,
  Clock, XCircle, RefreshCw, PackageCheck, Printer,
} from 'lucide-react'
import { toast } from 'sonner'
import { getAuthHeaders } from '@/lib/api'
import { cn, formatDate, formatCurrency } from '@/lib/utils'
import ReceiveGoodsModal, { type POLineForReceiving } from '@/components/purchase-orders/ReceiveGoodsModal'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

const STATUS_STYLES: Record<string, string> = {
  draft:     'bg-gray-100  text-gray-600',
  sent:      'bg-blue-100  text-blue-700',
  partial:   'bg-amber-100 text-amber-700',
  received:  'bg-green-100 text-green-700',
  cancelled: 'bg-red-100   text-red-600',
}

const STATUS_ICONS: Record<string, React.ElementType> = {
  draft:     Clock,
  sent:      Truck,
  partial:   RefreshCw,
  received:  CheckCircle2,
  cancelled: XCircle,
}

interface PODetail {
  id:            string
  po_number:     string
  order_date:    string
  expected_date: string | null
  status:        string
  total_amount:  number
  notes:         string | null
  supplier:      { id: string; name: string; email: string | null; phone: string | null } | null
  warehouse:     { name: string; type: string } | null
  lines:         POLineForReceiving[]
  batches:       {
    id:           string
    batch_number: string
    initial_qty:  number
    current_qty:  number
    stocking_date: string
    expiry_date:  string | null
    status:       string
    po_line_id:   string | null
  }[]
}

export default function PurchaseOrderDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()

  const [po,              setPo]              = useState<PODetail | null>(null)
  const [loading,         setLoading]         = useState(true)
  const [showReceive,     setShowReceive]      = useState(false)
  const [updatingStatus,  setUpdatingStatus]   = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/purchase-orders/${params.id}`, {
        headers: await getAuthHeaders(),
      })
      if (!res.ok) {
        toast.error('Purchase order not found')
        router.push('/purchase-orders')
        return
      }
      setPo(await res.json())
    } catch {
      toast.error('Failed to load purchase order')
    } finally {
      setLoading(false)
    }
  }, [params.id, router])

  useEffect(() => { load() }, [load])

  async function handleStatusChange(newStatus: string) {
    if (!po) return
    setUpdatingStatus(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/purchase-orders/${po.id}/status`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({ status: newStatus }),
      })
      if (!res.ok) throw new Error('Status update failed')
      toast.success(`Status updated to ${newStatus}`)
      await load()
    } catch {
      toast.error('Failed to update status')
    } finally {
      setUpdatingStatus(false)
    }
  }

  if (loading) {
    return <div className="py-16 text-center text-gray-400 text-sm">Loading…</div>
  }
  if (!po) return null

  const StatusIcon = STATUS_ICONS[po.status] ?? Clock
  const canReceive = po.status !== 'received' && po.status !== 'cancelled'
  const hasPending = po.lines.some(l => l.ordered_qty > l.received_qty)

  return (
    <div className="space-y-6 max-w-5xl">

      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Link
            href="/purchase-orders"
            className="text-gray-400 hover:text-gray-700 transition-colors"
            aria-label="Back to purchase orders"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-gray-900 font-mono">{po.po_number}</h1>
              <span className={cn('badge flex items-center gap-1 capitalize', STATUS_STYLES[po.status] ?? '')}>
                <StatusIcon className="h-3.5 w-3.5" />
                {po.status}
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-0.5">Purchase Order</p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex gap-2 flex-wrap">
          {po.status === 'draft' && (
            <button
              onClick={() => handleStatusChange('sent')}
              disabled={updatingStatus}
              className="btn-secondary text-sm"
            >
              Mark as Sent
            </button>
          )}
          {po.status !== 'cancelled' && po.status !== 'received' && (
            <button
              onClick={() => handleStatusChange('cancelled')}
              disabled={updatingStatus}
              className="btn-secondary text-sm text-red-600"
            >
              Cancel PO
            </button>
          )}
          {canReceive && hasPending && (
            <button
              onClick={() => setShowReceive(true)}
              className="btn-primary flex items-center gap-2 text-sm"
            >
              <PackageCheck className="h-4 w-4" />
              Receive Goods
            </button>
          )}
          <a
            href={`/purchase-orders/${params.id}/print`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary flex items-center gap-2 text-sm"
          >
            <Printer className="h-4 w-4" />
            Print PO
          </a>
          <Link
            href={`/stocking?from_po=${params.id}`}
            className="btn-secondary flex items-center gap-2 text-sm"
          >
            <Package className="h-4 w-4" />
            Stock from PO
          </Link>
        </div>
      </div>

      {/* ── Info cards ──────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-4 flex items-start gap-3">
          <Truck className="h-5 w-5 text-gray-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs text-gray-500">Supplier</p>
            <p className="font-semibold text-gray-900 text-sm">{po.supplier?.name ?? '—'}</p>
            {po.supplier?.phone && <p className="text-xs text-gray-400">{po.supplier.phone}</p>}
          </div>
        </div>
        <div className="card p-4 flex items-start gap-3">
          <Package className="h-5 w-5 text-gray-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs text-gray-500">Warehouse</p>
            <p className="font-semibold text-gray-900 text-sm">{po.warehouse?.name ?? '—'}</p>
          </div>
        </div>
        <div className="card p-4 flex items-start gap-3">
          <Calendar className="h-5 w-5 text-gray-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs text-gray-500">Order Date</p>
            <p className="font-semibold text-gray-900 text-sm">{formatDate(po.order_date)}</p>
            {po.expected_date && (
              <p className="text-xs text-gray-400">Expected: {formatDate(po.expected_date)}</p>
            )}
          </div>
        </div>
        <div className="card p-4 flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 text-gray-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs text-gray-500">Total Amount</p>
            <p className="font-bold text-gray-900">{formatCurrency(po.total_amount)}</p>
          </div>
        </div>
      </div>

      {po.notes && (
        <div className="card p-4 text-sm text-gray-600">
          <span className="font-medium text-gray-700">Notes: </span>{po.notes}
        </div>
      )}

      {/* ── Line Items ──────────────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Line Items</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Purchase order line items with receipt progress</caption>
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                {['Product', 'UoM', 'Ordered', 'Received', 'Remaining', 'Unit Cost', 'Line Total'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {po.lines.map(line => {
                const remaining = Math.max(0, line.ordered_qty - line.received_qty)
                const pct       = line.ordered_qty > 0
                  ? Math.min(100, (line.received_qty / line.ordered_qty) * 100)
                  : 0
                const prod = line.product

                return (
                  <tr key={line.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-gray-900">{prod?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-500">{prod?.unit_of_measure ?? '—'}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{line.ordered_qty}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums text-gray-700">{line.received_qty}</span>
                        <div className="w-16 bg-gray-200 rounded-full h-1.5">
                          <div
                            className={cn(
                              'h-1.5 rounded-full transition-all',
                              pct >= 100 ? 'bg-green-500' : pct > 0 ? 'bg-amber-400' : 'bg-gray-300'
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <span className={cn(
                        remaining > 0 ? 'text-amber-700 font-medium' : 'text-green-600'
                      )}>
                        {remaining > 0 ? remaining : '✓ Done'}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-gray-500">
                      {line.unit_cost != null ? `RM ${Number(line.unit_cost).toFixed(4)}` : '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">
                      {line.unit_cost != null
                        ? formatCurrency(line.ordered_qty * line.unit_cost)
                        : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Received Batches ─────────────────────────────────────────────── */}
      {po.batches.length > 0 && (
        <div className="card overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100">
            <h2 className="font-semibold text-gray-900">Received Stock Batches</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Stock batches created from this purchase order</caption>
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  {['Batch Number', 'Received Qty', 'Current Qty', 'Stocking Date', 'Expiry Date', 'Status'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {po.batches.map(b => (
                  <tr key={b.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-gray-900">{b.batch_number}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{b.initial_qty}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{b.current_qty}</td>
                    <td className="px-4 py-3 text-gray-500">{formatDate(b.stocking_date)}</td>
                    <td className="px-4 py-3 text-gray-500">{b.expiry_date ? formatDate(b.expiry_date) : '—'}</td>
                    <td className="px-4 py-3">
                      <span className={cn('badge capitalize', {
                        'text-green-700 bg-green-100': b.status === 'active',
                        'text-gray-500  bg-gray-100':  b.status === 'depleted',
                        'text-red-700   bg-red-100':   b.status === 'expired',
                      })}>
                        {b.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Receive Goods Modal */}
      {showReceive && (
        <ReceiveGoodsModal
          poId={po.id}
          poNumber={po.po_number}
          lines={po.lines}
          onClose={() => setShowReceive(false)}
          onDone={() => { setShowReceive(false); load() }}
        />
      )}
    </div>
  )
}
