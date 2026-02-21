import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import CustomersPage from '@/components/customers/CustomersPage'
import type { Customer } from '@/types/database'

export const metadata: Metadata = { title: 'Customers' }

export default async function Page() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('customers')
    .select('*')
    .order('name')

  return <CustomersPage initialCustomers={(data as Customer[]) ?? []} />
}
