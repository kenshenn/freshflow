import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import InvoicesTable from '@/components/invoices/InvoicesTable'
import type { Invoice } from '@/types/database'

export const metadata: Metadata = { title: 'Invoices' }

export default async function InvoicesPage() {
  const supabase = await createClient()

  const { data: invoices, error } = await supabase
    .from('invoices')
    .select(`
      *,
      customer:customers(id, name, tin_number, billing_address, billing_city, billing_state, billing_postcode)
    `)
    .order('invoice_date', { ascending: false })
    .limit(500)

  if (error) {
    console.error('[InvoicesPage] fetch error:', error.message)
  }

  return <InvoicesTable initialInvoices={(invoices as unknown as Invoice[]) ?? []} />
}
