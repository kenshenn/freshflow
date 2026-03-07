'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { Plus, ClipboardList, ExternalLink } from 'lucide-react'
import { getAuthHeaders } from '@/lib/api'
import { cn, formatDate, formatCurrency } from '@/lib/utils'
import PaginationBar from '@/components/ui/PaginationBar'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''
const PAGE_SIZE   = 50

const STATUS_OPTIONS = ['all', 'draft', 'sent', 'partial', 'received', 'cancelled'] as const

const STATUS_STYLES: Record<string, string> = {
  draft:     'bg-gray-100  text-gray-600',
  sent:      'bg-blue-100  text-blue-700',
  partial:   'bg-amber-100 text-amber-700',
  received:  'bg-green-100 text-green-700',
  cancelled: 'bg-red-100   text-red-600',
}

interface PO {
  id:            string
  po_number:     string
  order_date:    string
  expected_date: string | null
  status:        string
  total_amount:  number
  supplier:      { name: string } | null
  warehouse:     { name: string } | null
}

export default function PurchaseOrdersPage() {
  const [pos,          setPos]          = useState<PO[]>([])
  const [loading,      setLoading]      = useState(true)
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [page,         setPage]         = useState(1)

  useEffect(() => {
    async function load() {
      setLoading(true)
      try {
        const res = await fetch(`${BACKEND_URL}/api/purchase-orders/?limit=200`, {
          headers: await getAuthHeaders(),
        })
        if (!res.ok) throw new Error('Failed to load purchase orders')
        const data = await res.json()
        setPos(data.purchase_orders ?? [])
      } catch (err) {
        console.error(err)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return pos
    return pos.filter(p => p.status === statusFilter)
  }, [pos, statusFilter])

  const pagedRows = useMemo(() => {
    const from = (page - 1) * PAGE_SIZE
    return filtered.slice(from, from + PAGE_SIZE)
  }, [filtered, page])

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-50 p-3">
            <ClipboardList className="h-6 w-6 text-brand-600" />
          </div>
          <div>
            <h1>Purchase Orders</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Track supplier orders and goods receipt
            </p>
          </div>
        </div>
        <Link href="/purchase-orders/new" className="btn-primary flex items-center gap-2">
          <Plus className="h-4 w-4" />
          New PO
        </Link>
      </div>

      {/* Status filter tabs */}
      <div className="flex gap-1 flex-wrap">
        {STATUS_OPTIONS.map(s => (
          <button
            key={s}
            onClick={() => { setStatusFilter(s); setPage(1) }}
            className={cn(
              'px-3 py-1.5 rounded-lg text-sm font-medium capitalize transition-colors',
              statusFilter === s
                ? 'bg-brand-600 text-white'
                : 'text-gray-600 hover:bg-gray-100',
            )}
          >
            {s === 'all' ? 'All' : s}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-gray-400 text-sm">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-gray-400 text-sm">
            No purchase orders found.{' '}
            <Link href="/purchase-orders/new" className="text-brand-600 hover:underline">
              Create one
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Purchase orders list</caption>
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  {['PO Number', 'Supplier', 'Warehouse', 'Order Date', 'Expected', 'Status', 'Total', ''].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {pagedRows.map(po => (
                  <tr key={po.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-mono font-medium text-gray-900">
                      {po.po_number}
                    </td>
                    <td className="px-4 py-3 text-gray-700">{po.supplier?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-500">{po.warehouse?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-500 tabular-nums">{formatDate(po.order_date)}</td>
                    <td className="px-4 py-3 text-gray-500 tabular-nums">
                      {po.expected_date ? formatDate(po.expected_date) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('badge capitalize', STATUS_STYLES[po.status] ?? 'bg-gray-100 text-gray-600')}>
                        {po.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums font-medium text-gray-900">
                      {formatCurrency(po.total_amount)}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/purchase-orders/${po.id}`}
                        className="inline-flex items-center gap-1 text-xs text-brand-600 hover:underline"
                      >
                        View <ExternalLink className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PaginationBar page={page} pageSize={PAGE_SIZE} total={filtered.length} />
      </div>
    </div>
  )
}
