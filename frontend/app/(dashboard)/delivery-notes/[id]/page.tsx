'use client'

import { useState, useEffect, use } from 'react'
import Link from 'next/link'
import { ArrowLeft, Truck, CheckCircle2, RotateCcw, FileText, Clock, Printer, Trash2, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { getAuthHeaders } from '@/lib/api'
import { cn, formatDate } from '@/lib/utils'
import type { DeliveryNote, DeliveryStatus } from '@/types/database'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

const STATUS_STYLES: Record<DeliveryStatus, { label: string; cls: string; icon: React.ElementType }> = {
  draft:      { label: 'Draft',      cls: 'bg-gray-100  text-gray-600',  icon: FileText     },
  dispatched: { label: 'Dispatched', cls: 'bg-blue-100  text-blue-700',  icon: Truck        },
  delivered:  { label: 'Delivered',  cls: 'bg-green-100 text-green-700', icon: CheckCircle2 },
  returned:   { label: 'Returned',   cls: 'bg-red-100   text-red-700',   icon: RotateCcw    },
}

export default function DeliveryNoteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router  = useRouter()

  const [dn,        setDn]        = useState<DeliveryNote | null>(null)
  const [loading,   setLoading]   = useState(true)
  const [updating,  setUpdating]  = useState(false)
  const [deleting,  setDeleting]  = useState(false)

  useEffect(() => {
    load()
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function load() {
    const res = await fetch(`${BACKEND_URL}/api/delivery-notes/${id}`, {
      headers: await getAuthHeaders(),
    })
    if (res.ok) setDn(await res.json())
    else toast.error('Delivery note not found')
    setLoading(false)
  }

  async function updateStatus(status: DeliveryStatus) {
    setUpdating(true)
    const res = await fetch(`${BACKEND_URL}/api/delivery-notes/${id}/status`, {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
      body:    JSON.stringify({ status }),
    })
    if (res.ok) {
      const updated = await res.json()
      setDn(prev => prev ? { ...prev, status: updated.status } : null)
      toast.success(`Status updated to ${status}`)
    } else {
      const err = await res.json().catch(() => ({}))
      toast.error(err.detail ?? 'Failed to update status')
    }
    setUpdating(false)
  }

  async function handleDelete() {
    if (!window.confirm('Delete this draft delivery note? This cannot be undone.')) return
    setDeleting(true)
    const res = await fetch(`${BACKEND_URL}/api/delivery-notes/${id}`, {
      method:  'DELETE',
      headers: await getAuthHeaders(),
    })
    if (res.ok || res.status === 204) {
      toast.success('Delivery note deleted')
      router.push('/delivery-notes')
    } else {
      const err = await res.json().catch(() => ({}))
      toast.error(err.detail ?? 'Failed to delete')
      setDeleting(false)
    }
  }

  if (loading) return <div className="py-16 text-center text-gray-400 text-sm">Loading…</div>
  if (!dn)     return <div className="py-16 text-center text-gray-400 text-sm">Delivery note not found</div>

  const s    = STATUS_STYLES[dn.status]
  const Icon = s.icon

  return (
    <div className="space-y-6 max-w-4xl">

      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <Link href="/delivery-notes" className="text-gray-400 hover:text-gray-700 transition-colors" aria-label="Back to delivery notes">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-gray-900 font-mono">{dn.dn_number}</h1>
              <span className={cn('badge flex items-center gap-1 text-xs font-medium', s.cls)}>
                <Icon className="h-3 w-3" />
                {s.label}
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-0.5">
              {dn.customer?.name} · {formatDate(dn.delivery_date)}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2 flex-wrap">
          {dn.status === 'draft' && (
            <>
              <button
                onClick={() => updateStatus('dispatched')}
                disabled={updating}
                className="btn-primary flex items-center gap-1.5"
              >
                {updating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
                Mark Dispatched
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                aria-label="Delete draft"
                className="btn-secondary text-red-500 hover:bg-red-50 flex items-center gap-1.5"
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                Delete
              </button>
            </>
          )}
          {dn.status === 'dispatched' && (
            <>
              <button
                onClick={() => updateStatus('delivered')}
                disabled={updating}
                className="btn-primary flex items-center gap-1.5"
              >
                {updating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Confirm Delivery
              </button>
              <button
                onClick={() => updateStatus('returned')}
                disabled={updating}
                className="btn-secondary flex items-center gap-1.5"
              >
                {updating ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                Mark Returned
              </button>
            </>
          )}
          <a
            href={`/delivery-notes/${id}/print`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary flex items-center gap-1.5"
          >
            <Printer className="h-4 w-4" /> Print
          </a>
        </div>
      </div>

      {/* Info cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

        <div className="card p-4 space-y-1">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Customer</p>
          <p className="font-semibold text-gray-900">{dn.customer?.name ?? '—'}</p>
          {dn.customer?.phone && <p className="text-xs text-gray-500">{dn.customer.phone}</p>}
          {dn.customer?.billing_address && (
            <p className="text-xs text-gray-500 leading-relaxed">
              {[dn.customer.billing_address, dn.customer.billing_city, dn.customer.billing_postcode, dn.customer.billing_state]
                .filter(Boolean).join(', ')}
            </p>
          )}
        </div>

        <div className="card p-4 space-y-1">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Delivery Date</p>
          <div className="flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-gray-400" />
            <p className="font-semibold text-gray-900">{formatDate(dn.delivery_date)}</p>
          </div>
          {dn.warehouse?.name && <p className="text-xs text-gray-500">From: {dn.warehouse.name}</p>}
        </div>

        <div className="card p-4 space-y-1">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Driver / Vehicle</p>
          <p className="font-semibold text-gray-900">{dn.driver_name ?? '—'}</p>
          {dn.vehicle_number && <p className="text-xs text-gray-500 font-mono">{dn.vehicle_number}</p>}
        </div>

        {dn.invoice_id && (
          <div className="card p-4 space-y-1">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Linked Invoice</p>
            <Link
              href={`/invoices/${dn.invoice_id}`}
              className="text-sm text-brand-600 hover:underline font-medium"
            >
              View Invoice →
            </Link>
          </div>
        )}
      </div>

      {/* Notes */}
      {dn.notes && (
        <div className="card p-4 text-sm text-gray-600 bg-amber-50 border-amber-100">
          <p className="text-xs font-semibold text-amber-700 uppercase tracking-wider mb-1">Notes</p>
          {dn.notes}
        </div>
      )}

      {/* Line items */}
      <div className="card overflow-hidden">
        <div className="p-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">Items Delivered</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Delivery note line items</caption>
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase">#</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Product</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Description</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Qty</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">UOM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {(dn.lines ?? []).map((line, i) => (
                <tr key={line.id} className="hover:bg-gray-50">
                  <td className="px-5 py-3.5 text-gray-400">{i + 1}</td>
                  <td className="px-4 py-3.5">
                    <p className="font-medium text-gray-900">{line.product?.name ?? '—'}</p>
                    <p className="text-xs text-gray-400 font-mono">{line.product?.sku}</p>
                  </td>
                  <td className="px-4 py-3.5 text-gray-600">{line.description}</td>
                  <td className="px-4 py-3.5 text-right tabular-nums font-semibold text-gray-900">{line.quantity}</td>
                  <td className="px-4 py-3.5 text-gray-500">{line.unit_of_measure}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Signature placeholder (print only) */}
      <div className="hidden print:block card p-8 mt-8">
        <div className="grid grid-cols-2 gap-16">
          <div className="space-y-12">
            <p className="text-sm text-gray-500">Dispatched by (Signature &amp; Stamp):</p>
            <div className="border-b border-gray-400 w-full" />
            <p className="text-xs text-gray-400">Name / Date</p>
          </div>
          <div className="space-y-12">
            <p className="text-sm text-gray-500">Received by (Customer Signature):</p>
            <div className="border-b border-gray-400 w-full" />
            <p className="text-xs text-gray-400">Name / Date</p>
          </div>
        </div>
      </div>

    </div>
  )
}
