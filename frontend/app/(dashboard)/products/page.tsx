import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import ProductsPage from '@/components/products/ProductsPage'
import type { Product } from '@/types/database'

export const metadata: Metadata = { title: 'Products' }

export default async function Page() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('products')
    .select('*')
    .order('name')

  return <ProductsPage initialProducts={(data as Product[]) ?? []} />
}
