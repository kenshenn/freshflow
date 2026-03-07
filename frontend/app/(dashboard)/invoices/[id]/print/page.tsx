import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import InvoicePrintLayout from '@/components/invoices/InvoicePrintLayout'
import type { Invoice } from '@/types/database'

interface Props {
  params: Promise<{ id: string }>
}

export default async function InvoicePrintPage({ params }: Props) {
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

  return <InvoicePrintLayout invoice={invoice as unknown as Invoice} />
}
