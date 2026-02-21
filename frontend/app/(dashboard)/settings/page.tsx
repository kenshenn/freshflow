import { redirect } from 'next/navigation'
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
    </div>
  )
}
