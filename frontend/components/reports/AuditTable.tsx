'use client'

import { FileDown } from 'lucide-react'
import { History, ArrowUpCircle, ArrowDownCircle, RefreshCw, Trash2, RotateCcw, ArrowRightLeft } from 'lucide-react'
import { cn, formatDateTime } from '@/lib/utils'
import { downloadCSV, today } from '@/lib/export'

const LOG_META: Record<string, { label: string; color: string; Icon: React.ElementType }> = {
  IN:       { label: 'Stock In',    color: 'text-green-700 bg-green-100',    Icon: ArrowUpCircle   },
  OUT:      { label: 'Sale / Out',  color: 'text-red-700   bg-red-100',      Icon: ArrowDownCircle },
  ADJUST:   { label: 'Adjustment', color: 'text-blue-700  bg-blue-100',     Icon: RefreshCw       },
  WASTE:    { label: 'Waste',       color: 'text-gray-600  bg-gray-100',     Icon: Trash2          },
  RETURN:   { label: 'Return',      color: 'text-amber-700 bg-amber-100',    Icon: RotateCcw       },
  TRANSFER: { label: 'Transfer',    color: 'text-purple-700 bg-purple-100',  Icon: ArrowRightLeft  },
}

type Batch = { batch_number: string; product: { sku: string; name: string } } | null

interface Log {
  id:            string
  log_type:      string
  qty_change:    number
  weight_change: number | null
  reason:        string | null
  created_at:    string
  batch:         Batch
}

interface Props {
  logs: Log[]
}

export default function AuditTable({ logs }: Props) {
  function exportCSV() {
    downloadCSV(`audit-trail-${today()}.csv`,
      ['Timestamp', 'Type', 'Batch #', 'SKU', 'Product', 'Qty Change', 'Weight Change (KG)', 'Reason'],
      logs.map(log => {
        const batch = log.batch
        return [
          log.created_at,
          LOG_META[log.log_type]?.label ?? log.log_type,
          batch?.batch_number ?? '',
          batch?.product.sku ?? '',
          batch?.product.name ?? '',
          log.qty_change,
          log.weight_change ?? '',
          log.reason ?? '',
        ]
      }),
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={exportCSV} className="btn-secondary" disabled={logs.length === 0}>
          <FileDown className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 text-left">Timestamp</th>
                <th className="px-4 py-3 text-left">Type</th>
                <th className="px-4 py-3 text-left">Batch</th>
                <th className="px-4 py-3 text-left">Product</th>
                <th className="px-4 py-3 text-right">Qty Change</th>
                <th className="px-4 py-3 text-right">Weight (KG)</th>
                <th className="px-4 py-3 text-left">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {logs.map(log => {
                const meta  = LOG_META[log.log_type] ?? LOG_META.ADJUST
                const batch = log.batch
                return (
                  <tr key={log.id} className="hover:bg-gray-50 text-sm">
                    <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('badge text-xs gap-1.5', meta.color)}>
                        <meta.Icon className="h-3 w-3" />
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">
                      {batch?.batch_number ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-gray-500">{batch?.product.sku}</span>
                      {' '}
                      <span className="text-sm text-gray-800">{batch?.product.name ?? '—'}</span>
                    </td>
                    <td className={cn(
                      'px-4 py-3 text-right font-medium tabular-nums text-sm',
                      log.qty_change > 0 ? 'text-green-700' : 'text-red-700',
                    )}>
                      {log.qty_change > 0 ? '+' : ''}{log.qty_change}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-gray-500 tabular-nums">
                      {log.weight_change !== null
                        ? `${log.weight_change > 0 ? '+' : ''}${log.weight_change}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 max-w-xs truncate">
                      {log.reason ?? '—'}
                    </td>
                  </tr>
                )
              })}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-gray-400">
                    No inventory movements recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
