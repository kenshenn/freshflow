import type { Metadata } from 'next'
import CreateInvoiceForm from '@/components/invoices/CreateInvoiceForm'

export const metadata: Metadata = { title: 'New Invoice' }

export default function NewInvoicePage() {
  return <CreateInvoiceForm />
}
