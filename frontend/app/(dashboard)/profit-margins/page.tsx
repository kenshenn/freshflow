import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import MarginDashboard from '@/components/reports/MarginDashboard'

export const metadata: Metadata = { title: 'MarginLens — Profit Intelligence | FreshFlow' }

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

export default async function ProfitMarginsPage() {
  const supabase = await createClient()
  const { data: { session } } = await supabase.auth.getSession()
  const headers = { Authorization: `Bearer ${session?.access_token ?? ''}` }

  const [summaryRes, productsRes, customersRes, spoilageRes, suppliersRes] = await Promise.all([
    fetch(`${BASE}/api/margins/summary`,             { headers, cache: 'no-store' }),
    fetch(`${BASE}/api/margins/products`,            { headers, cache: 'no-store' }),
    fetch(`${BASE}/api/margins/customers`,           { headers, cache: 'no-store' }),
    fetch(`${BASE}/api/margins/spoilage`,            { headers, cache: 'no-store' }),
    fetch(`${BASE}/api/purchase-orders/analytics`,   { headers, cache: 'no-store' }),
  ])

  const [summary, products, customers, spoilage, suppliers] = await Promise.all([
    summaryRes.ok    ? summaryRes.json()    : {},
    productsRes.ok   ? productsRes.json()   : [],
    customersRes.ok  ? customersRes.json()  : [],
    spoilageRes.ok   ? spoilageRes.json()   : [],
    suppliersRes.ok  ? suppliersRes.json()  : [],
  ])

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href="/dashboard"
          className="text-gray-400 hover:text-gray-700 transition-colors"
          aria-label="Back to dashboard"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">MarginLens</h1>
          <p className="text-sm text-gray-500 mt-0.5">Real-time profit intelligence</p>
        </div>
      </div>

      <MarginDashboard
        summary={summary}
        products={products}
        customers={customers}
        spoilage={spoilage}
        suppliers={suppliers}
      />
    </div>
  )
}
