import type { Metadata } from 'next'
import CreateInvoiceForm from '@/components/invoices/CreateInvoiceForm'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = { title: 'New Invoice' }

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ product_id?: string; batch_id?: string; from?: string }>
}) {
  const { product_id, batch_id, from } = await searchParams

  let prefillData: {
    customer_id?: string
    notes?: string
    lines?: {
      product_id: string
      description: string
      quantity: number
      unit_of_measure: 'KG' | 'UNIT' | 'CRATE' | 'BOX' | 'BUNDLE'
      unit_price: number
      discount_pct: number
      sst_applicable: boolean
      sst_rate: number
      msic_code: string
      classification_code: string
    }[]
  } | undefined

  if (from) {
    const supabase = await createClient()
    const { data: src } = await supabase
      .from('invoices')
      .select(
        'customer_id, notes, line_items:invoice_line_items(product_id, description, quantity, unit_of_measure, unit_price, discount_pct, sst_applicable, sst_rate, msic_code, classification_code)'
      )
      .eq('id', from)
      .single()

    if (src) {
      prefillData = {
        customer_id: src.customer_id,
        notes: src.notes ?? '',
        lines: (src.line_items as {
          product_id: string
          description: string
          quantity: number | string
          unit_of_measure: string | null
          unit_price: number | string
          discount_pct: number | string | null
          sst_applicable: boolean
          sst_rate: number | string | null
          msic_code: string | null
          classification_code: string | null
        }[]).map(l => ({
          product_id:          l.product_id,
          description:         l.description,
          quantity:            Number(l.quantity),
          unit_of_measure:     (l.unit_of_measure ?? 'KG') as 'KG' | 'UNIT' | 'CRATE' | 'BOX' | 'BUNDLE',
          unit_price:          Number(l.unit_price),
          discount_pct:        Number(l.discount_pct ?? 0),
          sst_applicable:      Boolean(l.sst_applicable),
          sst_rate:            Number(l.sst_rate ?? 0),
          msic_code:           l.msic_code ?? '46310',
          classification_code: l.classification_code ?? '004',
        })),
      }
    }
  }

  return (
    <CreateInvoiceForm
      prefillProductId={product_id}
      prefillBatchId={batch_id}
      initialData={prefillData}
    />
  )
}
