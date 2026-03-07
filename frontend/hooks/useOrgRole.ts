'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'

export type OrgRole = 'owner' | 'admin' | 'member' | null

/**
 * Returns the current user's role in their org.
 * null = still loading, 'member' = read-only, 'admin'/'owner' = full access.
 */
export function useOrgRole(): OrgRole {
  const [role, setRole] = useState<OrgRole>(null)

  useEffect(() => {
    const supabase = createClient()
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { setRole('member'); return }

      const { data } = await supabase
        .from('org_members')
        .select('role')
        .eq('user_id', user.id)
        .single()

      setRole((data?.role as OrgRole) ?? 'member')
    }
    load()
  }, [])

  return role
}

/**
 * Returns true when the user has owner or admin privileges.
 * Returns null while still loading so callers can hide buttons rather than flash-disabling them.
 */
export function useIsAdmin(): boolean | null {
  const role = useOrgRole()
  if (role === null) return null
  return role === 'owner' || role === 'admin'
}
