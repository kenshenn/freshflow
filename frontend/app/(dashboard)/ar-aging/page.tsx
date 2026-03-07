import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import ARAgingTable from '@/components/reports/ARAgingTable'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

export const metadata: Metadata = { title: 'AR Aging Report' }

export type AgingInvoice = {
  id:             string
  invoice_number: string
  invoice_date:   string
  due_date:       string | null
  total_incl_tax: number
  outstanding:    number
  days_overdue:   number
  bucket:         'current' | 'overdue_30' | 'overdue_60' | 'overdue_60plus'
  customer_name:  string
}

export type AgingCustomer = {
  customer_id:    string
  customer_name:  string
  invoices:       AgingInvoice[]
  current:        number
  overdue_30:     number
  overdue_60:     number
  overdue_60plus: number
  total:          number
}

export default async function ARAgingPage() {
  const supabase = await createClient()
  const today    = new Date().toISOString().split('T')[0]

  const [{ data: openInvoices }, { data: allPayments }] = await Promise.all([
    supabase
      .from('invoices')
      .select('id, invoice_number, invoice_date, due_date, total_incl_tax, customer_id, customer:customers(name)')
      .in('status', ['issued', 'overdue'])
      .order('due_date', { ascending: true }),
    supabase.from('payments').select('invoice_id, amount'),
  ])

  // Build paid-amount map per invoice
  const paidMap = new Map<string, number>()
  for (const p of allPayments ?? []) {
    paidMap.set(p.invoice_id, (paidMap.get(p.invoice_id) ?? 0) + Number(p.amount))
  }

  // Bucket each invoice and accumulate per customer
  const customerMap = new Map<string, AgingCustomer>()
  for (const inv of openInvoices ?? []) {
    const outstanding = Number(inv.total_incl_tax) - (paidMap.get(inv.id) ?? 0)
    if (outstanding <= 0) continue

    const dueDate     = inv.due_date ?? inv.invoice_date
    const msOverdue   = new Date(today).getTime() - new Date(dueDate).getTime()
    const daysOverdue = Math.floor(msOverdue / 86_400_000)
    const bucket: AgingInvoice['bucket'] =
      daysOverdue <= 0  ? 'current'       :
      daysOverdue <= 30 ? 'overdue_30'    :
      daysOverdue <= 60 ? 'overdue_60'    :
                          'overdue_60plus'

    const custName = (inv.customer as { name: string } | null)?.name ?? 'Unknown'
    const custId   = inv.customer_id

    if (!customerMap.has(custId)) {
      customerMap.set(custId, {
        customer_id:    custId,
        customer_name:  custName,
        invoices:       [],
        current:        0,
        overdue_30:     0,
        overdue_60:     0,
        overdue_60plus: 0,
        total:          0,
      })
    }

    const cm = customerMap.get(custId)!
    cm.invoices.push({
      id:             inv.id,
      invoice_number: inv.invoice_number,
      invoice_date:   inv.invoice_date,
      due_date:       inv.due_date,
      total_incl_tax: Number(inv.total_incl_tax),
      outstanding,
      days_overdue:   daysOverdue,
      bucket,
      customer_name:  custName,
    })
    cm[bucket] += outstanding
    cm.total   += outstanding
  }

  // Sort customers by total outstanding descending
  const customers = Array.from(customerMap.values()).sort((a, b) => b.total - a.total)

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/dashboard" className="text-gray-400 hover:text-gray-700 transition-colors">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1>AR Aging Report</h1>
          <p className="text-sm text-gray-500 mt-0.5">Outstanding receivables by age bucket</p>
        </div>
      </div>
      <ARAgingTable customers={customers} />
    </div>
  )
}
