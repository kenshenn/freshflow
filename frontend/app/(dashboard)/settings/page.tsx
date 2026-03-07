import { redirect } from 'next/navigation'
import Link from 'next/link'
import { Tag, Warehouse, MessageCircle, FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import OrgSettingsForm from '@/components/settings/OrgSettingsForm'
import MembersPanel from '@/components/settings/MembersPanel'
import type { Organization } from '@/types/database'

export default async function SettingsPage() {
  const supabase = await createClient()

  const { data: orgId } = await supabase.rpc('get_my_org_id')
  if (!orgId) redirect('/onboarding')

  const { data: org } = await supabase
    .from('organizations')
    .select('*')
    .eq('id', orgId)
    .single()

  if (!org) redirect('/onboarding')

  return (
    <div className="space-y-8">
      <OrgSettingsForm org={org as Organization} />
      <MembersPanel />

      {/* Product catalogue quick links */}
      <div className="card p-5">
        <h2 className="text-sm font-semibold text-gray-900 mb-3">Product Catalogue</h2>
        <Link
          href="/settings/categories"
          className="flex items-center gap-3 rounded-lg border border-gray-200 px-4 py-3 hover:bg-gray-50 transition-colors"
        >
          <Tag className="h-5 w-5 text-brand-500" />
          <div>
            <p className="text-sm font-medium text-gray-900">Product Categories</p>
            <p className="text-xs text-gray-500">Organise products into groups for easier navigation</p>
          </div>
          <span className="ml-auto text-gray-300 text-sm">→</span>
        </Link>
      </div>

      {/* Inventory infrastructure */}
      <div className="card p-5">
        <h2 className="text-sm font-semibold text-gray-900 mb-3">Inventory Infrastructure</h2>
        <Link
          href="/settings/warehouses"
          className="flex items-center gap-3 rounded-lg border border-gray-200 px-4 py-3 hover:bg-gray-50 transition-colors"
        >
          <Warehouse className="h-5 w-5 text-brand-500" />
          <div>
            <p className="text-sm font-medium text-gray-900">Warehouses</p>
            <p className="text-xs text-gray-500">Manage cold rooms, dry storage, vehicles and other locations</p>
          </div>
          <span className="ml-auto text-gray-300 text-sm">→</span>
        </Link>
      </div>

      {/* Invoicing */}
      <div className="card p-5">
        <h2 className="text-sm font-semibold text-gray-900 mb-3">Invoicing</h2>
        <Link
          href="/settings/templates"
          className="flex items-center gap-3 rounded-lg border border-gray-200 px-4 py-3 hover:bg-gray-50 transition-colors"
        >
          <FileText className="h-5 w-5 text-brand-500" />
          <div>
            <p className="text-sm font-medium text-gray-900">Invoice Templates</p>
            <p className="text-xs text-gray-500">Manage recurring invoice patterns</p>
          </div>
          <span className="ml-auto text-gray-300 text-sm">→</span>
        </Link>
      </div>

      {/* Communication */}
      <div className="card p-5">
        <h2 className="text-sm font-semibold text-gray-900 mb-3">Communication</h2>
        <Link
          href="/settings/whatsapp"
          className="flex items-center gap-3 rounded-lg border border-gray-200 px-4 py-3 hover:bg-gray-50 transition-colors"
        >
          <MessageCircle className="h-5 w-5 text-green-600" />
          <div>
            <p className="text-sm font-medium text-gray-900">WhatsApp Business</p>
            <p className="text-xs text-gray-500">Send invoices and payment reminders via WhatsApp</p>
          </div>
          <span className="ml-auto text-gray-300 text-sm">→</span>
        </Link>
      </div>
    </div>
  )
}
