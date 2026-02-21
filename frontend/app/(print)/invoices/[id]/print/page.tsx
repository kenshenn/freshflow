import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import InvoicePrintLayout from '@/components/invoices/InvoicePrintLayout'
import type { Invoice } from '@/types/database'
import type { Metadata } from 'next'

interface Props {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  return { title: `Invoice ${id}` }
}

export default async function InvoicePrintPage({ params }: Props) {
  const { id } = await params
  const supabase = await createClient()

  // Auth guard — redirect unauthenticated users to login
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: invoice, error } = await supabase
    .from('invoices')
    .select(
      `*,
       customer:customers(*),
       line_items:invoice_line_items(*, product:products(*))`,
    )
    .eq('id', id)
    .single()

  if (error || !invoice) notFound()

  return <InvoicePrintLayout invoice={invoice as unknown as Invoice} />
}
