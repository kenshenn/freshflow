import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import InvoicesTable from '@/components/invoices/InvoicesTable'
import type { Invoice } from '@/types/database'

export const metadata: Metadata = { title: 'Invoices' }

const PAGE_SIZE = 50

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const { page: pageStr } = await searchParams
  const page    = Math.max(1, parseInt(pageStr ?? '1', 10) || 1)
  const from    = (page - 1) * PAGE_SIZE
  const to      = from + PAGE_SIZE - 1

  const supabase = await createClient()

  const { data: invoices, error, count } = await supabase
    .from('invoices')
    .select(`
      *,
      customer:customers(id, name, tin_number, billing_address, billing_city, billing_state, billing_postcode)
    `, { count: 'exact' })
    .order('invoice_date', { ascending: false })
    .range(from, to)

  if (error) {
    console.error('[InvoicesPage] fetch error:', error.message)
  }

  return (
    <InvoicesTable
      initialInvoices={(invoices as unknown as Invoice[]) ?? []}
      page={page}
      pageSize={PAGE_SIZE}
      total={count ?? 0}
    />
  )
}
