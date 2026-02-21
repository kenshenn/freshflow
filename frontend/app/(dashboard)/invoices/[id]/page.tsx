import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import InvoiceDetail from '@/components/invoices/InvoiceDetail'
import type { Invoice } from '@/types/database'

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  // Fetch just the invoice number for the title
  const supabase = await createClient()
  const { data } = await supabase
    .from('invoices')
    .select('invoice_number')
    .eq('id', id)
    .single()
  return { title: data?.invoice_number ?? 'Invoice' }
}

export default async function InvoiceDetailPage({ params }: Props) {
  const { id } = await params
  const supabase = await createClient()

  const { data: invoice, error } = await supabase
    .from('invoices')
    .select(`
      *,
      customer:customers(*),
      line_items:invoice_line_items(*, product:products(*))
    `)
    .eq('id', id)
    .single()

  if (error || !invoice) notFound()

  return <InvoiceDetail invoice={invoice as unknown as Invoice} />
}
