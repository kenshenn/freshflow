import type { Metadata } from 'next'
import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { formatCurrency, freshnessColor, formatDate } from '@/lib/utils'
import { cn } from '@/lib/utils'
import SpoilageRiskChart from '@/components/dashboard/SpoilageRiskChart'
import { Loader2, TrendingUp, Package, ReceiptText, AlertTriangle, Banknote } from 'lucide-react'
import Link from 'next/link'
type ExpiringBatch = {
  id:          string
  batch_number: string
  unit_cost:   number | null
  current_qty: number
  expiry_date: string
  status:      string
  product:     { name: string; unit_of_measure: string } | null
  warehouse:   { name: string } | null
}

export const metadata: Metadata = { title: 'Dashboard' }

async function getStats(supabase: Awaited<ReturnType<typeof createClient>>) {
  const today = new Date().toISOString().split('T')[0]

  const [
    { data: batches },
    { data: invoices },
    { data: todayInvoices },
    { data: criticalBatches },
  ] = await Promise.all([
    supabase.from('inventory_summary').select('*'),
    supabase.from('invoices')
      .select('total_incl_tax, lhdn_status, status')
      .gte('invoice_date', new Date(Date.now() - 30 * 86400 * 1000).toISOString().split('T')[0]),
    supabase.from('invoices')
      .select('total_incl_tax')
      .eq('invoice_date', today)
      .neq('status', 'cancelled'),
    supabase.from('stock_batches')
      .select('id, batch_number, unit_cost, current_qty, expiry_date, status, product:products(name, unit_of_measure), warehouse:warehouses(name)')
      .in('status', ['active'])
      .not('expiry_date', 'is', null)
      .lte('expiry_date', new Date(Date.now() + 7 * 86400 * 1000).toISOString().split('T')[0])
      .order('expiry_date', { ascending: true })
      .limit(5),
  ])

  const totalRevenue = invoices?.reduce((s, i) => s + Number(i.total_incl_tax), 0) ?? 0
  const todayRevenue = todayInvoices?.reduce((s, i) => s + Number(i.total_incl_tax), 0) ?? 0
  const pendingLhdn  = invoices?.filter(i => ['pending', 'submitted'].includes(i.lhdn_status)).length ?? 0

  return {
    totalProducts:  batches?.length ?? 0,
    totalRevenue,
    todayRevenue,
    pendingLhdn,
    criticalBatches: (criticalBatches ?? []) as unknown as ExpiringBatch[],
  }
}

export default async function DashboardPage() {
  const supabase = await createClient()
  const stats    = await getStats(supabase)

  const kpis = [
    {
      label: 'Active Products',
      value: stats.totalProducts.toString(),
      icon:  Package,
      color: 'text-blue-600 bg-blue-50',
    },
    {
      label: "Today's Revenue",
      value: formatCurrency(stats.todayRevenue),
      icon:  Banknote,
      color: stats.todayRevenue > 0 ? 'text-emerald-600 bg-emerald-50' : 'text-gray-500 bg-gray-50',
    },
    {
      label: 'Revenue (30 days)',
      value: formatCurrency(stats.totalRevenue),
      icon:  TrendingUp,
      color: 'text-green-600 bg-green-50',
    },
    {
      label: 'LHDN Pending',
      value: stats.pendingLhdn.toString(),
      icon:  ReceiptText,
      color: stats.pendingLhdn > 0 ? 'text-amber-600 bg-amber-50' : 'text-gray-500 bg-gray-50',
    },
    {
      label: 'Expiring ≤7 days',
      value: stats.criticalBatches.length.toString(),
      icon:  AlertTriangle,
      color: stats.criticalBatches.length > 0 ? 'text-red-600 bg-red-50' : 'text-gray-500 bg-gray-50',
    },
  ]

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1>Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">
            Welcome back. Here&apos;s your freshness & compliance overview.
          </p>
        </div>
        <Link href="/invoices/new" className="btn-primary">
          + New Invoice
        </Link>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {kpis.map(kpi => (
          <div key={kpi.label} className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-medium text-gray-600">{kpi.label}</p>
              <div className={cn('rounded-lg p-2', kpi.color)}>
                <kpi.icon className="h-5 w-5" />
              </div>
            </div>
            <p className="text-2xl font-bold text-gray-900 tabular-nums">{kpi.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Spoilage Risk Chart */}
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold">Spoilage Risk</h2>
              <p className="text-xs text-gray-500 mt-0.5">Batches expiring within 7 days</p>
            </div>
            <Link href="/inventory" className="text-xs text-brand-600 hover:underline">
              View all →
            </Link>
          </div>
          <Suspense fallback={<div className="flex justify-center h-64 items-center"><Loader2 className="animate-spin text-gray-400" /></div>}>
            <SpoilageRiskChart />
          </Suspense>
        </div>

        {/* Expiring Batches Table */}
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold">Expiring Batches</h2>
              <p className="text-xs text-gray-500 mt-0.5">Action required — FEFO priority</p>
            </div>
          </div>
          {stats.criticalBatches.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-gray-400">
              <AlertTriangle className="h-8 w-8 mb-2" />
              <p className="text-sm">All stock is fresh</p>
            </div>
          ) : (
            <div className="space-y-2">
              {stats.criticalBatches.map(b => {
                const daysLeft = b.expiry_date
                  ? Math.ceil((new Date(b.expiry_date).getTime() - Date.now()) / 86_400_000)
                  : null
                const valueAtRisk = b.unit_cost != null ? b.unit_cost * b.current_qty : null
                const isCritical  = daysLeft !== null && daysLeft <= 3

                return (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-lg border border-gray-100 px-4 py-3"
                  >
                    <div className="min-w-0">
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
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
