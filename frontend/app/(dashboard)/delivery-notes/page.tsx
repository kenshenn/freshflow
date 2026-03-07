'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { Plus, Truck, Clock, CheckCircle2, RotateCcw, FileText, FileDown } from 'lucide-react'
import { getAuthHeaders } from '@/lib/api'
import { cn, formatDate } from '@/lib/utils'
import { downloadCSV, today } from '@/lib/export'
import type { DeliveryNote, DeliveryStatus } from '@/types/database'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

const STATUS_TABS: { label: string; value: string }[] = [
  { label: 'All',        value: '' },
  { label: 'Draft',      value: 'draft' },
  { label: 'Dispatched', value: 'dispatched' },
  { label: 'Delivered',  value: 'delivered' },
  { label: 'Returned',   value: 'returned' },
]

const STATUS_STYLES: Record<DeliveryStatus, { label: string; cls: string; icon: React.ElementType }> = {
  draft:      { label: 'Draft',      cls: 'bg-gray-100   text-gray-600',   icon: FileText      },
  dispatched: { label: 'Dispatched', cls: 'bg-blue-100   text-blue-700',   icon: Truck         },
  delivered:  { label: 'Delivered',  cls: 'bg-green-100  text-green-700',  icon: CheckCircle2  },
  returned:   { label: 'Returned',   cls: 'bg-red-100    text-red-700',    icon: RotateCcw     },
}

export default function DeliveryNotesPage() {
  const [notes,      setNotes]      = useState<DeliveryNote[]>([])
  const [loading,    setLoading]    = useState(true)
  const [activeTab,  setActiveTab]  = useState('')

  useEffect(() => {
    async function load() {
      const res = await fetch(`${BACKEND_URL}/api/delivery-notes/?limit=200`, {
        headers: await getAuthHeaders(),
      })
      if (res.ok) setNotes(await res.json())
      setLoading(false)
    }
    load()
  }, [])

  const filtered = useMemo(() =>
    activeTab ? notes.filter(n => n.status === activeTab) : notes,
    [notes, activeTab],
  )

  function exportCSV() {
    downloadCSV(`delivery-notes-${today()}.csv`,
      ['DN Number', 'Invoice', 'Customer', 'Delivery Date', 'Driver', 'Status'],
      filtered.map(n => [n.dn_number, n.invoice?.invoice_number ?? '', n.customer?.name ?? '', n.delivery_date, n.driver_name ?? '', n.status]),
    )
  }

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-50 p-3">
            <Truck className="h-6 w-6 text-brand-600" />
          </div>
          <div>
            <h1>Delivery Notes</h1>
            <p className="text-sm text-gray-500 mt-0.5">{notes.length} delivery notes</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={exportCSV} className="btn-secondary" disabled={filtered.length === 0}>
            <FileDown className="h-4 w-4" />
            Export CSV
          </button>
          <Link href="/delivery-notes/new" className="btn-primary flex items-center gap-1.5">
            <Plus className="h-4 w-4" /> New Delivery Note
          </Link>
        </div>
      </div>

      {/* Status tabs */}
      <div className="flex gap-1 flex-wrap">
        {STATUS_TABS.map(tab => (
          <button
            key={tab.value}
            onClick={() => setActiveTab(tab.value)}
            className={cn(
              'px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors',
              activeTab === tab.value
                ? 'bg-brand-600 text-white border-brand-600'
                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50',
            )}
          >
            {tab.label}
            {tab.value && (
              <span className="ml-1.5 text-xs opacity-70">
                {notes.filter(n => n.status === tab.value).length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-gray-400 text-sm">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-gray-400 text-sm">
            {activeTab ? `No ${activeTab} delivery notes` : 'No delivery notes yet'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Delivery notes list</caption>
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">DN Number</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Invoice</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Customer</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Delivery Date</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Driver</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.map(dn => {
                  const s = STATUS_STYLES[dn.status]
                  const Icon = s.icon
                  return (
                    <tr key={dn.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-5 py-3.5 font-mono text-sm font-medium text-gray-900">{dn.dn_number}</td>
                      <td className="px-4 py-3.5">
                        {dn.invoice?.invoice_number
                          ? <span className="font-mono text-xs text-brand-700">{dn.invoice.invoice_number}</span>
                          : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3.5 text-gray-700">{dn.customer?.name ?? '—'}</td>
                      <td className="px-4 py-3.5 text-gray-500">
                        <div className="flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-gray-300" />
                          {formatDate(dn.delivery_date)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-gray-500">{dn.driver_name ?? '—'}</td>
                      <td className="px-4 py-3.5">
                        <span className={cn('badge flex w-fit items-center gap-1 text-xs font-medium', s.cls)}>
                          <Icon className="h-3 w-3" />
                          {s.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Link
                          href={`/delivery-notes/${dn.id}`}
                          className="text-sm text-brand-600 hover:text-brand-700 font-medium"
                        >
                          View →
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
