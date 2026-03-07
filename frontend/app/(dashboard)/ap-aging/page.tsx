import type { Metadata } from 'next'
import APAgingTable from '@/components/reports/APAgingTable'

export const metadata: Metadata = { title: 'AP Aging' }

export default function APAgingPage() {
  return <APAgingTable />
}
