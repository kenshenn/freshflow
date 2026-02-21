import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import AIReportsPage from '@/components/reports/AIReportsPage'
import type { AIInsight } from '@/types/database'

export const metadata: Metadata = { title: 'AI Reports' }

export default async function ReportsPage() {
  const supabase = await createClient()

  const { data: insights } = await supabase
    .from('ai_insights')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(30)

  return <AIReportsPage initialInsights={(insights as AIInsight[]) ?? []} />
}
