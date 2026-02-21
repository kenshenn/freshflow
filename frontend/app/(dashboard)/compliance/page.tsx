import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { formatCurrency, formatDateTime } from '@/lib/utils'
import { cn } from '@/lib/utils'
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge'
import { ShieldCheck, ExternalLink } from 'lucide-react'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Compliance — LHDN MyInvois' }

export default async function CompliancePage() {
  const supabase = await createClient()

  const { data: invoices } = await supabase
    .from('invoices')
    .select('*, customer:customers(name, tin_number)')
    .not('lhdn_status', 'eq', 'draft')
    .order('created_at', { ascending: false })
    .limit(50)

  const byStatus = (s: string) => invoices?.filter(i => i.lhdn_status === s) ?? []
  const sumAmt   = (arr: typeof invoices) =>
    (arr ?? []).reduce((acc, i) => acc + Number(i.total_incl_tax), 0)

  const stats = {
    validated:    byStatus('validated').length,
    submitted:    byStatus('submitted').length,
    pending:      byStatus('pending').length,
    rejected:     byStatus('rejected').length,
    amtValidated: sumAmt(byStatus('validated')),
    amtSubmitted: sumAmt(byStatus('submitted')),
    amtPending:   sumAmt(byStatus('pending')),
    amtRejected:  sumAmt(byStatus('rejected')),
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-brand-50 p-3">
          <ShieldCheck className="h-6 w-6 text-brand-600" />
        </div>
        <div>
          <h1>LHDN MyInvois Compliance</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Real-time status of all e-Invoice submissions to the Inland Revenue Board of Malaysia.
          </p>
        </div>
      </div>

      {/* Status summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Validated', count: stats.validated, amount: stats.amtValidated, color: 'text-green-700 bg-green-100' },
          { label: 'Submitted', count: stats.submitted, amount: stats.amtSubmitted, color: 'text-blue-700  bg-blue-100'  },
          { label: 'Pending',   count: stats.pending,   amount: stats.amtPending,   color: 'text-amber-700 bg-amber-100' },
          { label: 'Rejected',  count: stats.rejected,  amount: stats.amtRejected,  color: 'text-red-700   bg-red-100'   },
        ].map(s => (
          <div key={s.label} className="card p-5">
            <p className="text-xs font-medium text-gray-500 mb-2">{s.label}</p>
            <p className={cn('text-3xl font-bold tabular-nums', s.color.split(' ')[0])}>{s.count}</p>
            <span className={cn('badge mt-2', s.color)}>{s.label}</span>
            {s.amount > 0 && (
              <p className="text-xs text-gray-500 mt-2 tabular-nums font-medium">
                {formatCurrency(s.amount)}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Submissions table */}
      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-base font-semibold">Invoice Submissions</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 text-left">Invoice #</th>
                <th className="px-4 py-3 text-left">Customer</th>
                <th className="px-4 py-3 text-left">TIN</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-left">UIN</th>
                <th className="px-4 py-3 text-left">Submitted</th>
                <th className="px-4 py-3 text-left">Validated</th>
                <th className="px-4 py-3 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(invoices ?? []).map(inv => {
                const customer = inv.customer as { name: string; tin_number: string | null } | null
                return (
                  <tr key={inv.id} className="hover:bg-gray-50 text-sm">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-gray-900">
                      {inv.invoice_number}
                    </td>
                    <td className="px-4 py-3 text-gray-700">{customer?.name ?? '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-500">
                      {customer?.tin_number ?? <span className="text-red-500">No TIN</span>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium">
                      {formatCurrency(inv.total_incl_tax)}
                    </td>
                    <td className="px-4 py-3">
                      <InvoiceStatusBadge status={inv.lhdn_status} />
                    </td>
                    <td className="px-4 py-3">
                      {inv.lhdn_uin ? (
                        <span className="font-mono text-xs text-green-700 bg-green-50 px-2 py-0.5 rounded">
                          {inv.lhdn_uin}
                        </span>
                      ) : (
                        <span className="text-gray-400 text-xs">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">
                      {formatDateTime(inv.lhdn_submission_dt)}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">
                      {formatDateTime(inv.lhdn_validation_dt)}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/invoices/${inv.id}`}
                        className="text-gray-400 hover:text-brand-600 transition-colors"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </Link>
                    </td>
                  </tr>
                )
              })}
              {(invoices ?? []).length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-sm text-gray-400">
                    No e-Invoice submissions yet.{' '}
                    <Link href="/invoices/new" className="text-brand-600 hover:underline">
                      Create your first invoice →
                    </Link>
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
