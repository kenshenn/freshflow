import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import Sidebar from '@/components/layout/Sidebar'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  // Use the SECURITY DEFINER RPC to get org_id — avoids RLS recursion issues
  // when querying org_members directly via the anon/user key.
  const { data: orgId } = await supabase.rpc('get_my_org_id')

  if (!orgId) redirect('/onboarding')

  // Fetch org name for the sidebar (anon key can read organizations when org_id is known)
  const { data: org } = await supabase
    .from('organizations')
    .select('name')
    .eq('id', orgId)
    .single()

  const orgName = org?.name ?? 'My Organization'

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <Sidebar orgName={orgName} />
      <main className="flex-1 overflow-y-auto pl-64">
        <div className="page-container">
          {children}
        </div>
      </main>
    </div>
  )
}
