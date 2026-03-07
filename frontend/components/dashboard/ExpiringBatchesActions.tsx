'use client'

import Link from 'next/link'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { getAuthHeaders } from '@/lib/api'
import { formatCurrency } from '@/lib/utils'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

type ExpiringBatch = {
  id:           string
  batch_number: string
  unit_cost:    number | null
  current_qty:  number
  expiry_date:  string
  status:       string
  product_id:   string
  product:      { name: string; unit_of_measure: string } | null
  warehouse:    { name: string } | null
}

async function handleMarkdown(batchId: string, currentPrice: number) {
  const input = window.prompt(`Set markdown price (current: ${currentPrice})`)
  if (!input) return
  const price = parseFloat(input)
  if (isNaN(price) || price <= 0) return
  const res = await fetch(`${BACKEND_URL}/api/batches/${batchId}/markdown`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
    body: JSON.stringify({ markdown_price: price }),
  })
  if (res.ok) toast.success('Markdown price set')
  else toast.error('Failed to set markdown price')
}

async function handleWaste(batchId: string, qty: number) {
  if (!confirm(`Write off all ${qty} units as waste?`)) return
  const res = await fetch(`${BACKEND_URL}/api/batches/${batchId}/waste`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
    body: JSON.stringify({ qty }),
  })
  if (res.ok) toast.success('Waste recorded')
  else toast.error('Failed to record waste')
}

export default function ExpiringBatchesActions({ batches }: { batches: ExpiringBatch[] }) {
  return (
    <div className="space-y-2">
      {batches.map(b => {
        const daysLeft = b.expiry_date
          ? Math.ceil((new Date(b.expiry_date).getTime() - Date.now()) / 86_400_000)
          : null
        const valueAtRisk = b.unit_cost != null ? b.unit_cost * b.current_qty : null
        const isCritical  = daysLeft !== null && daysLeft <= 3

        return (
          <div
            key={b.id}
            className="flex items-center justify-between rounded-lg border border-gray-100 px-4 py-3 hover:bg-gray-50 transition-colors"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-gray-900 truncate">{b.product?.name ?? '—'}</p>
              <p className="text-xs text-gray-500">{b.batch_number}</p>
            </div>
            <div className="text-right ml-4 shrink-0">
              <p className="text-xs text-gray-500">{b.warehouse?.name ?? 'N/A'}</p>
              <p className="text-sm font-medium tabular-nums">
                {b.current_qty} {b.product?.unit_of_measure}
              </p>
              {valueAtRisk != null && (
                <p className="text-xs text-amber-600 font-medium tabular-nums">
                  {formatCurrency(valueAtRisk)} at risk
                </p>
              )}
            </div>
            <div className="ml-4 shrink-0">
              <span className={cn(
                'badge text-xs',
                isCritical ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700',
              )}>
                {daysLeft !== null
                  ? daysLeft <= 0 ? 'Expired' : `${daysLeft}d left`
                  : '—'}
              </span>
            </div>
            <div className="ml-4 shrink-0 flex items-center gap-2">
              <button
                onClick={() => handleMarkdown(b.id, b.unit_cost ?? 0)}
                className="text-xs text-blue-600 hover:underline"
              >
                Mark Down
              </button>
              <button
                onClick={() => handleWaste(b.id, b.current_qty)}
                className="text-xs text-red-600 hover:underline"
              >
                Write Off
              </button>
              <Link
                href={`/stocking?product_id=${b.product_id}`}
                className="text-xs text-brand-600 hover:underline"
              >
                To Store
              </Link>
            </div>
          </div>
        )
      })}
    </div>
  )
}
