import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import SuppliersPage from '@/components/suppliers/SuppliersPage'
import type { Supplier } from '@/types/database'

export const metadata: Metadata = { title: 'Suppliers' }

const PAGE_SIZE = 50

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page: pageStr } = await searchParams
  const page = Math.max(1, parseInt(pageStr ?? '1', 10) || 1)
  const from = (page - 1) * PAGE_SIZE
  const to   = from + PAGE_SIZE - 1

  const supabase = await createClient()
  const { data, count } = await supabase
    .from('suppliers')
    .select('*', { count: 'exact' })
    .order('name')
    .range(from, to)

  return (
    <SuppliersPage
      initialSuppliers={(data as Supplier[]) ?? []}
      page={page}
      pageSize={PAGE_SIZE}
      total={count ?? 0}
    />
  )
}
