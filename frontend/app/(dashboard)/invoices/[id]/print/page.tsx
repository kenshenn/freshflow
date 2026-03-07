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

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{invoice.invoice_number}</title>
        <style>{`
          @media print {
            @page { size: A4; margin: 15mm; }
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
          body { font-family: sans-serif; margin: 0; padding: 0; }
        `}</style>
      </head>
      <body>
        <InvoicePrintLayout invoice={invoice as unknown as Invoice} />
      </body>
    </html>
  )
}
