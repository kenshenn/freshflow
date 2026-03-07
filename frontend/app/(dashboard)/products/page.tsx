import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import ProductsPage from '@/components/products/ProductsPage'
import type { Product, ProductCategory } from '@/types/database'

export const metadata: Metadata = { title: 'Products' }

const PAGE_SIZE = 100

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page: pageStr } = await searchParams
  const page = Math.max(1, parseInt(pageStr ?? '1', 10) || 1)
  const from = (page - 1) * PAGE_SIZE
  const to   = from + PAGE_SIZE - 1

  const supabase = await createClient()
  const [{ data: products, count }, { data: categories }] = await Promise.all([
    supabase.from('products').select('*', { count: 'exact' }).order('name').range(from, to),
    supabase.from('product_categories').select('*').order('sort_order').order('name'),
  ])

  return (
    <ProductsPage
      initialProducts={(products as Product[]) ?? []}
      initialCategories={(categories as ProductCategory[]) ?? []}
      page={page}
      pageSize={PAGE_SIZE}
      total={count ?? 0}
    />
  )
}
