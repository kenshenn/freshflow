import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import SuppliersPage from '@/components/suppliers/SuppliersPage'
import type { Supplier } from '@/types/database'

export const metadata: Metadata = { title: 'Suppliers' }

export default async function Page() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('suppliers')
    .select('*')
    .order('name')

  return <SuppliersPage initialSuppliers={(data as Supplier[]) ?? []} />
}
