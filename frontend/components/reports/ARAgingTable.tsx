'use client'

import { useState, useMemo } from 'react'
import { ChevronDown, ChevronRight, Search, FileDown, MessageCircle, Loader2 } from 'lucide-react'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import { downloadCSV, today } from '@/lib/export'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'
import { toast } from 'sonner'
import type { AgingCustomer, AgingInvoice } from '@/app/(dashboard)/ar-aging/page'

interface Props {
  customers: AgingCustomer[]
}

const BUCKET_LABELS: Record<AgingInvoice['bucket'], string> = {
  current:        'Current',
  overdue_30:     '1–30d',
  overdue_60:     '31–60d',
  overdue_60plus: '60d+',
}

const BUCKET_COLORS: Record<AgingInvoice['bucket'], string> = {
  current:        'text-green-700',
  overdue_30:     'text-amber-700',
  overdue_60:     'text-orange-700',
  overdue_60plus: 'text-red-700',
}

const BUCKET_BADGE: Record<AgingInvoice['bucket'], string> = {
  current:        'bg-green-100 text-green-700',
  overdue_30:     'bg-amber-100 text-amber-700',
  overdue_60:     'bg-orange-100 text-orange-700',
  overdue_60plus: 'bg-red-100 text-red-700',
}

export default function ARAgingTable({ customers }: Props) {
  const [search,            setSearch]            = useState('')
  const [expanded,          setExpanded]          = useState<Set<string>>(new Set())
  const [sendingReminders,  setSendingReminders]  = useState(false)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return customers
    return customers.filter(c => c.customer_name.toLowerCase().includes(q))
  }, [customers, search])

  const totals = useMemo(() => ({
    current:        filtered.reduce((s, c) => s + c.current,        0),
    overdue_30:     filtered.reduce((s, c) => s + c.overdue_30,     0),
    overdue_60:     filtered.reduce((s, c) => s + c.overdue_60,     0),
    overdue_60plus: filtered.reduce((s, c) => s + c.overdue_60plus, 0),
    total:          filtered.reduce((s, c) => s + c.total,          0),
  }), [filtered])

  async function handleSendReminders() {
    const overdueIds = filtered.flatMap(c =>
      c.invoices.filter(i => i.bucket !== 'current').map(i => i.id)
    )
    if (overdueIds.length === 0) {
      toast.info('No overdue invoices to remind')
      return
    }
    if (!window.confirm(`Send WhatsApp payment reminders to ${overdueIds.length} overdue invoice(s)?`)) return

    setSendingReminders(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/whatsapp/send-reminders`, {
        method: 'POST',
        headers: { ...(await getAuthHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoice_ids: overdueIds }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error((data as { detail?: string }).detail ?? 'Send failed')
      toast.success(`Sent ${data.sent} reminder(s)${data.failed > 0 ? `, ${data.failed} failed` : ''}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Reminder send failed')
    } finally {
      setSendingReminders(false)
    }
  }

  function exportCSV() {
    const cols = ['Customer', 'Current', '1–30d', '31–60d', '60d+', 'Total Outstanding']
    const rows = filtered.map(c => [
      c.customer_name,
      Number(c.current).toFixed(2),
      Number(c.overdue_30).toFixed(2),
      Number(c.overdue_60).toFixed(2),
      Number(c.overdue_60plus).toFixed(2),
      Number(c.total).toFixed(2),
    ])
    downloadCSV(`ar-aging-${today()}.csv`, cols, rows)
  }

  function toggle(id: string) {
    setExpanded(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  return (
    <div className="space-y-6">
      {/* Header actions */}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={handleSendReminders}
          disabled={sendingReminders}
          className="btn-secondary text-green-700 border-green-300 hover:bg-green-50"
        >
          {sendingReminders
            ? <Loader2 className="h-4 w-4 animate-spin" />
            : <MessageCircle className="h-4 w-4" />}
          {sendingReminders ? 'Sending…' : 'Send Reminders'}
        </button>
        <button type="button" onClick={exportCSV} className="btn-secondary">
          <FileDown className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Summary KPI cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {(['current', 'overdue_30', 'overdue_60', 'overdue_60plus'] as const).map(b => (
          <div key={b} className="card p-4">
            <p className="text-xs text-gray-500 mb-1">{BUCKET_LABELS[b]}</p>
            <p className={cn('text-xl font-bold tabular-nums', BUCKET_COLORS[b])}>
              {formatCurrency(totals[b])}
            </p>
          </div>
        ))}
      </div>

      {/* Total outstanding */}
      <div className="card p-4 flex items-center justify-between">
        <p className="text-sm font-medium text-gray-700">Total Outstanding</p>
        <p className="text-xl font-bold text-gray-900 tabular-nums">{formatCurrency(totals.total)}</p>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <input
          type="text"
          placeholder="Search by customer name..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="input-field pl-9"
        />
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <caption className="sr-only">Accounts receivable aging by customer</caption>
            <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left w-8"></th>
                <th className="px-4 py-3 text-left">Customer</th>
                <th className="px-4 py-3 text-right text-green-700">Current</th>
                <th className="px-4 py-3 text-right text-amber-700">1–30d</th>
                <th className="px-4 py-3 text-right text-orange-700">31–60d</th>
                <th className="px-4 py-3 text-right text-red-700">60d+</th>
                <th className="px-4 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-gray-400 text-sm">
                    No outstanding receivables
                  </td>
                </tr>
              )}
              {filtered.map(customer => {
                const isOpen = expanded.has(customer.customer_id)
                return (
                  <>
                    {/* Customer summary row */}
                    <tr
                      key={customer.customer_id}
                      className="hover:bg-gray-50 cursor-pointer"
                      onClick={() => toggle(customer.customer_id)}
                    >
                      <td className="px-4 py-3 text-gray-400">
                        {isOpen
                          ? <ChevronDown  className="h-4 w-4" />
                          : <ChevronRight className="h-4 w-4" />}
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-900">{customer.customer_name}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-green-700">
                        {customer.current > 0 ? formatCurrency(customer.current) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-amber-700">
                        {customer.overdue_30 > 0 ? formatCurrency(customer.overdue_30) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-orange-700">
                        {customer.overdue_60 > 0 ? formatCurrency(customer.overdue_60) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-red-700">
                        {customer.overdue_60plus > 0 ? formatCurrency(customer.overdue_60plus) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-900">
                        {formatCurrency(customer.total)}
                      </td>
                    </tr>

                    {/* Expanded: individual invoices */}
                    {isOpen && customer.invoices.map(inv => (
                      <tr key={inv.id} className="bg-gray-50 text-xs">
                        <td className="px-4 py-2"></td>
                        <td className="px-4 py-2 pl-8 text-gray-600">
                          <p className="font-mono">{inv.invoice_number}</p>
                          <p className="text-gray-400">
                            Issued: {formatDate(inv.invoice_date)}
                            {inv.due_date ? ` · Due: ${formatDate(inv.due_date)}` : ''}
                          </p>
                        </td>
                        <td colSpan={4} className="px-4 py-2">
                          <span className={cn('badge text-xs', BUCKET_BADGE[inv.bucket])}>
                            {inv.days_overdue <= 0
                              ? 'Current'
                              : `${inv.days_overdue}d overdue`}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums font-medium text-gray-700">
                          {formatCurrency(inv.outstanding)}
                        </td>
                      </tr>
                    ))}
                  </>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
