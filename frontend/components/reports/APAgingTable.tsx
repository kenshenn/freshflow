'use client'

import { useState, useEffect } from 'react'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'
import { formatCurrency, formatDate, cn } from '@/lib/utils'

interface APRow {
  po_id:         string
  po_number:     string
  supplier_name: string
  order_date:    string
  due_date:      string
  total_amount:  number
  paid:          number
  outstanding:   number
  days_overdue:  number
  bucket:        string
}

const BUCKET_STYLE: Record<string, string> = {
  'current': 'text-green-700 bg-green-50',
  '1-30':    'text-amber-700 bg-amber-50',
  '31-60':   'text-orange-700 bg-orange-50',
  '61-90':   'text-red-700 bg-red-50',
  '90+':     'text-red-900 bg-red-100',
}

export default function APAgingTable() {
  const [rows,    setRows]    = useState<APRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const res = await fetch(`${BACKEND_URL}/api/supplier-payments/ap-aging`, {
        headers: await getAuthHeaders(),
      })
      if (res.ok) setRows(await res.json())
      setLoading(false)
    }
    load()
  }, [])

  if (loading) return <div className="card p-8 text-center text-sm text-gray-400">Loading…</div>

  const total = rows.reduce((s, r) => s + r.outstanding, 0)
  const buckets = ['current', '1-30', '31-60', '61-90', '90+']
  const bucketTotals = Object.fromEntries(
    buckets.map(b => [b, rows.filter(r => r.bucket === b).reduce((s, r) => s + r.outstanding, 0)])
  )

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1>Accounts Payable Aging</h1>
          <p className="text-sm text-gray-500 mt-1">Outstanding supplier balances by age</p>
        </div>
      </div>

      {/* Summary buckets */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {buckets.map(b => (
          <div key={b} className="card p-3">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">
              {b === 'current' ? 'Not Due' : `${b} days`}
            </p>
            <p className={cn('text-lg font-bold tabular-nums', BUCKET_STYLE[b]?.split(' ')[0])}>
              {formatCurrency(bucketTotals[b])}
            </p>
          </div>
        ))}
      </div>

      {/* Detail table */}
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <h3>Outstanding POs</h3>
          <span className="text-sm font-semibold text-red-600">{formatCurrency(total)} total outstanding</span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['PO #', 'Supplier', 'Order Date', 'Due Date', 'Total', 'Paid', 'Outstanding', 'Age'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-gray-400">
                    No outstanding payables.
                  </td>
                </tr>
              ) : rows.map(row => (
                <tr key={row.po_id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-xs font-medium text-brand-600">{row.po_number}</td>
                  <td className="px-4 py-3 text-gray-900">{row.supplier_name}</td>
                  <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{formatDate(row.order_date)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={row.days_overdue > 0 ? 'text-red-600 font-medium' : 'text-gray-600'}>
                      {formatDate(row.due_date)}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-right text-gray-900">{formatCurrency(row.total_amount)}</td>
                  <td className="px-4 py-3 tabular-nums text-right text-green-700">{row.paid > 0 ? formatCurrency(row.paid) : '—'}</td>
                  <td className="px-4 py-3 tabular-nums text-right font-semibold text-red-600">{formatCurrency(row.outstanding)}</td>
                  <td className="px-4 py-3">
                    <span className={cn('badge text-xs', BUCKET_STYLE[row.bucket])}>
                      {row.bucket === 'current' ? 'Not due' : row.days_overdue > 0 ? `${row.days_overdue}d` : row.bucket}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
