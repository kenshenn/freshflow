import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { Waves } from 'lucide-react'

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  // If the user already has an org, skip onboarding
  const { data: orgId } = await supabase.rpc('get_my_org_id')
  if (orgId) redirect('/dashboard')

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4 py-12">
      <div className="flex items-center gap-2 mb-8">
        <Waves className="h-8 w-8 text-brand-600" />
        <span className="text-2xl font-bold text-gray-900">FreshFlow</span>
      </div>
      <div className="w-full max-w-lg">
        {children}
      </div>
    </div>
  )
}
