'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Store as StoreIcon, MapPin, Plus, Eye, CheckSquare } from 'lucide-react'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import type { Store, StoreSession, StoreSessionStatus, StoreType } from '@/types/database'

// ── Helpers ────────────────────────────────────────────────────────────────

const STORE_TYPE_LABELS: Record<StoreType, string> = {
  night_market: 'Night Market',
  retail_shop:  'Retail Shop',
  kiosk:        'Kiosk',
  pop_up:       'Pop-Up',
  other:        'Other',
}

const STORE_TYPE_COLORS: Record<StoreType, string> = {
  night_market: 'bg-indigo-100 text-indigo-700',
  retail_shop:  'bg-emerald-100 text-emerald-700',
  kiosk:        'bg-amber-100 text-amber-700',
  pop_up:       'bg-pink-100 text-pink-700',
  other:        'bg-gray-100 text-gray-600',
}

const STATUS_COLORS: Record<StoreSessionStatus, string> = {
  planned:   'bg-blue-100 text-blue-700',
  active:    'bg-amber-100 text-amber-700',
  completed: 'bg-green-100 text-green-700',
  cancelled: 'bg-gray-100 text-gray-500',
}

// ── Component ──────────────────────────────────────────────────────────────

interface Props {
  store:            Store
  initialSessions:  StoreSession[]
}

export default function StoreDetail({ store, initialSessions }: Props) {
  const router   = useRouter()
  const sessions = initialSessions

  type JoinedWarehouse = { name: string; type: string }
  const wh = store.warehouse as unknown as JoinedWarehouse | undefined

  return (
    <div className="space-y-8">

      {/* ── Back + header ── */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            onClick={() => router.push('/stores')}
            className="mt-1 text-gray-400 hover:text-gray-700 transition-colors"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-gray-900">{store.name}</h1>
              <span className={cn('badge', STORE_TYPE_COLORS[store.type])}>
                {STORE_TYPE_LABELS[store.type]}
              </span>
            </div>
            <div className="flex items-center gap-4 mt-1 text-sm text-gray-500 flex-wrap">
              {store.location && (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {store.location}
                </span>
              )}
              <span>Markup: <strong>{((store.retail_markup - 1) * 100).toFixed(0)}%</strong></span>
              <span>Shrinkage tol.: <strong>{store.shrinkage_tolerance_pct}%</strong></span>
              {wh && <span>Warehouse: <strong>{wh.name}</strong></span>}
            </div>
            {store.notes && (
              <p className="text-xs text-gray-400 mt-1">{store.notes}</p>
            )}
          </div>
        </div>

        <button
          onClick={() => router.push(`/stores/${store.id}/sessions/new`)}
          className="btn-primary shrink-0"
        >
          <Plus className="h-4 w-4" />
          Plan Session
        </button>
      </div>

      {/* ── Sessions table ── */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-2">
          <StoreIcon className="h-4 w-4 text-gray-400" />
          <h2 className="text-sm font-semibold">Sessions History</h2>
          <span className="ml-auto text-xs text-gray-400">{sessions.length} total</span>
        </div>

        {sessions.length === 0 ? (
          <div className="py-16 text-center text-gray-400">
            <p className="font-medium">No sessions yet</p>
            <p className="text-sm mt-1">Click "Plan Session" to create the first one</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                  <th className="text-left px-5 py-3">Date</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-right px-4 py-3">Revenue</th>
                  <th className="text-right px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {sessions.map(sess => (
                  <tr key={sess.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-gray-800">
                      {formatDate(sess.session_date)}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={cn('badge', STATUS_COLORS[sess.status])}>
                        {sess.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-gray-700">
                      {sess.status === 'completed'
                        ? formatCurrency(sess.total_revenue)
                        : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => router.push(`/stores/${store.id}/sessions/${sess.id}`)}
                          className="flex items-center gap-1 text-xs text-gray-500 hover:text-brand-600 transition-colors"
                        >
                          {sess.status === 'completed'
                            ? <><Eye className="h-3.5 w-3.5" /> View</>
                            : <><CheckSquare className="h-3.5 w-3.5" /> Reconcile</>
                          }
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
