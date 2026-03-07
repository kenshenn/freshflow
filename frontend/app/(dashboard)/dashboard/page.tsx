import type { Metadata } from 'next'
import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/utils'
import { cn } from '@/lib/utils'
import SpoilageRiskChart from '@/components/dashboard/SpoilageRiskChart'
import AIBriefingCard from '@/components/dashboard/AIBriefingCard'
import ExpiringBatchesActions from '@/components/dashboard/ExpiringBatchesActions'
import {
  Loader2, TrendingUp, Package, ReceiptText, AlertTriangle,
  Banknote, Wallet, PackageMinus, CreditCard, Activity, Bell,
} from 'lucide-react'
import Link from 'next/link'

const LOG_BADGE: Record<string, string> = {
  IN:       'bg-green-100 text-green-700',
  OUT:      'bg-brand-100 text-brand-700',
  WASTE:    'bg-red-100 text-red-700',
  ADJUST:   'bg-gray-100 text-gray-700',
  TRANSFER: 'bg-blue-100 text-blue-700',
  RETURN:   'bg-amber-100 text-amber-700',
}

type ActivityLog = {
  id:         string
  log_type:   string
  qty_change: number
  reason:     string | null
  created_at: string
  batch:      { batch_number: string; product: { name: string } | null } | null
}

type DashboardNotification = {
  id:       string
  type:     string
  severity: string
  title:    string
  message:  string | null
  link:     string | null
}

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

export const metadata: Metadata = { title: 'Dashboard' }

async function getStats(supabase: Awaited<ReturnType<typeof createClient>>) {
  const today = new Date().toISOString().split('T')[0]

  // QW-A1: Mark any issued invoices past due_date as overdue (idempotent)
  await supabase
    .from('invoices')
    .update({ status: 'overdue' })
    .eq('status', 'issued')
    .not('due_date', 'is', null)
    .lt('due_date', today)

  const [
    { data: batches },
    { data: invoices },
    { data: todayInvoices },
    { data: criticalBatches },
    { data: activeBatches },
    { data: arInvoices },
    { data: arPayments },
    { data: activityLogs },
    { data: alertNotifications },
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
      .select('id, batch_number, unit_cost, current_qty, expiry_date, status, product_id, product:products(name, unit_of_measure), warehouse:warehouses(name)')
      .in('status', ['active'])
      .not('expiry_date', 'is', null)
      .lte('expiry_date', new Date(Date.now() + 7 * 86400 * 1000).toISOString().split('T')[0])
      .order('expiry_date', { ascending: true })
      .limit(5),
    supabase.from('stock_batches')
      .select('unit_cost, current_qty')
      .eq('status', 'active'),
    // QW-A2: Outstanding AR
    supabase.from('invoices').select('id, total_incl_tax').in('status', ['issued', 'overdue']),
    supabase.from('payments').select('invoice_id, amount'),
    // P11-4: Recent activity feed
    supabase.from('inventory_logs')
      .select('id, log_type, qty_change, reason, created_at, batch:stock_batches(batch_number, product:products(name))')
      .order('created_at', { ascending: false })
      .limit(8),
    // P14-3: Needs Attention — unread critical/warning notifications
    supabase.from('notifications')
      .select('id, type, severity, title, message, link')
      .eq('is_read', false)
      .in('severity', ['critical', 'warning'])
      .order('severity', { ascending: true }) // critical < warning alphabetically, but we'll sort below
      .limit(5),
  ])

  const totalRevenue  = invoices?.reduce((s, i) => s + Number(i.total_incl_tax), 0) ?? 0
  const todayRevenue  = todayInvoices?.reduce((s, i) => s + Number(i.total_incl_tax), 0) ?? 0
  const pendingLhdn   = invoices?.filter(i => ['pending', 'submitted'].includes(i.lhdn_status)).length ?? 0
  const stockValue    = activeBatches?.reduce((s, b) => s + Number(b.unit_cost ?? 0) * Number(b.current_qty), 0) ?? 0
  const lowStockCount = batches?.filter(r => Number(r.total_qty) <= Number(r.min_stock_alert)).length ?? 0

  // QW-A2: Compute outstanding AR
  const grossAR       = arInvoices?.reduce((s, i) => s + Number(i.total_incl_tax), 0) ?? 0
  const arInvoiceIds  = new Set(arInvoices?.map(i => i.id) ?? [])
  const collected     = arPayments?.filter(p => arInvoiceIds.has(p.invoice_id))
                          .reduce((s, p) => s + Number(p.amount), 0) ?? 0
  const outstandingAR = grossAR - collected

  return {
    totalProducts:  batches?.length ?? 0,
    totalRevenue,
    todayRevenue,
    pendingLhdn,
    criticalBatches: (criticalBatches ?? []) as unknown as ExpiringBatch[],
    stockValue,
    lowStockCount,
    outstandingAR,
    activityLogs: (activityLogs ?? []) as unknown as ActivityLog[],
    alerts: (alertNotifications ?? []) as unknown as DashboardNotification[],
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
      label: 'Total Stock Value',
      value: formatCurrency(stats.stockValue),
      icon:  Wallet,
      color: stats.stockValue > 0 ? 'text-brand-600 bg-brand-50' : 'text-gray-500 bg-gray-50',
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
    {
      label: 'Low Stock Items',
      value: stats.lowStockCount.toString(),
      icon:  PackageMinus,
      color: stats.lowStockCount > 0 ? 'text-orange-600 bg-orange-50' : 'text-gray-500 bg-gray-50',
    },
    {
      label: 'Outstanding AR',
      value: formatCurrency(stats.outstandingAR),
      icon:  CreditCard,
      color: stats.outstandingAR > 0 ? 'text-rose-600 bg-rose-50' : 'text-gray-500 bg-gray-50',
    },
  ]

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1>Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">
            Welcome back. Here&apos;s your freshness &amp; compliance overview.
          </p>
        </div>
        <Link href="/invoices/new" className="btn-primary">
          + New Invoice
        </Link>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {kpis.map(kpi => {
          const content = (
            <>
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-medium text-gray-600">{kpi.label}</p>
                <div className={cn('rounded-lg p-2', kpi.color)}>
                  <kpi.icon className="h-5 w-5" />
                </div>
              </div>
              <p className="text-2xl font-bold text-gray-900 tabular-nums">{kpi.value}</p>
            </>
          )
          if (kpi.label === 'Outstanding AR') {
            return (
              <Link key={kpi.label} href="/ar-aging" className="card p-5 cursor-pointer hover:shadow-md transition-shadow block">
                {content}
              </Link>
            )
          }
          return (
            <div key={kpi.label} className="card p-5">
              {content}
            </div>
          )
        })}
      </div>

      {/* Needs Attention — critical/warning notifications */}
      {stats.alerts.length > 0 && (
        <div className="card overflow-hidden border-l-4 border-amber-400">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-amber-500" />
              <h3>Needs Attention</h3>
              <span className="rounded-full bg-amber-100 text-amber-700 text-xs font-bold px-1.5 py-0.5">
                {stats.alerts.length}
              </span>
            </div>
          </div>
          <div className="divide-y divide-gray-50">
            {stats.alerts.map(n => (
              <div key={n.id} className="flex items-start gap-3 px-4 py-3">
                <span className={cn(
                  'mt-0.5 h-2 w-2 rounded-full shrink-0',
                  n.severity === 'critical' ? 'bg-red-500' : 'bg-amber-400',
                )} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">{n.title}</p>
                  {n.message && (
                    <p className="text-xs text-gray-500 mt-0.5">{n.message}</p>
                  )}
                </div>
                {n.link && (
                  <Link
                    href={n.link}
                    className="shrink-0 text-xs text-brand-600 hover:underline whitespace-nowrap"
                  >
                    View →
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI Daily Briefing */}
      <AIBriefingCard />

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
            <ExpiringBatchesActions batches={stats.criticalBatches} />
          )}
        </div>
      </div>

      {/* Recent Activity Feed */}
      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-gray-400" />
            <h3>Recent Activity</h3>
          </div>
          <Link href="/audit" className="text-xs text-brand-600 hover:underline">
            View all →
          </Link>
        </div>
        {stats.activityLogs.length === 0 ? (
          <p className="px-4 py-8 text-sm text-gray-400">No stock movements yet.</p>
        ) : (
          <div className="divide-y divide-gray-50">
            {stats.activityLogs.map(log => (
              <div key={log.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-bold tracking-wide shrink-0',
                  LOG_BADGE[log.log_type] ?? 'bg-gray-100 text-gray-500',
                )}>
                  {log.log_type}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-gray-900 truncate">
                    {log.batch?.product?.name ?? '—'}
                    <span className="ml-1.5 text-xs text-gray-400 font-mono">
                      {log.batch?.batch_number}
                    </span>
                  </p>
                  {log.reason && (
                    <p className="text-xs text-gray-400 truncate">{log.reason}</p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <p className={cn(
                    'text-sm font-semibold tabular-nums',
                    Number(log.qty_change) < 0 ? 'text-red-600' : 'text-green-600',
                  )}>
                    {Number(log.qty_change) > 0 ? '+' : ''}{Number(log.qty_change).toFixed(1)}
                  </p>
                  <p className="text-[10px] text-gray-400">{formatDateTime(log.created_at)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
