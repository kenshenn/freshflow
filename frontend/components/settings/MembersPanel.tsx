'use client'

/**
 * FreshFlow — Team Members Panel
 * Shows current org members + invite form (owners only).
 * Fetches member list (with emails) from GET /api/organizations/me/members.
 * Invites by email via POST /api/organizations/me/invite-by-email.
 */

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import {
  Users, Trash2, Loader2, UserPlus,
  Crown, ShieldCheck, User, RefreshCw, Check,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { MemberRole } from '@/types/database'

// ── Types ─────────────────────────────────────────────────────────────────────

interface Member {
  id:        string
  user_id:   string
  email:     string | null
  role:      MemberRole
  joined_at: string
}

// ── Role display config ───────────────────────────────────────────────────────

const ROLE_CONFIG: Record<MemberRole, { label: string; cls: string; Icon: typeof Crown }> = {
  owner:  { label: 'Owner',  cls: 'bg-amber-100 text-amber-700',  Icon: Crown        },
  admin:  { label: 'Admin',  cls: 'bg-brand-100 text-brand-700',  Icon: ShieldCheck  },
  member: { label: 'Member', cls: 'bg-gray-100  text-gray-600',   Icon: User         },
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function MembersPanel() {
  const supabase = createClient()

  const [members,    setMembers]    = useState<Member[]>([])
  const [myUserId,   setMyUserId]   = useState<string | null>(null)
  const [loading,    setLoading]    = useState(true)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole,  setInviteRole]  = useState<'admin' | 'member'>('member')
  const [inviting,    setInviting]    = useState(false)
  const [removingId,  setRemovingId]  = useState<string | null>(null)
  const [pendingRole, setPendingRole] = useState<Record<string, string>>({})
  const [savingRole,  setSavingRole]  = useState<string | null>(null)

  // Derive current user's role from the fetched member list
  const myRole   = members.find(m => m.user_id === myUserId)?.role ?? 'member'
  const isOwner  = myRole === 'owner'

  // ── Load ───────────────────────────────────────────────────────────────────

  async function loadMembers() {
    setLoading(true)
    try {
      const [{ data: { user } }, headers] = await Promise.all([
        supabase.auth.getUser(),
        getAuthHeaders(),
      ])
      setMyUserId(user?.id ?? null)

      const res = await fetch(`${BACKEND_URL}/api/organizations/me/members`, { headers })
      if (!res.ok) throw new Error('Failed to load members')
      const json = await res.json()
      setMembers(json.members ?? [])
    } catch {
      toast.error('Could not load team members')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadMembers() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Invite ─────────────────────────────────────────────────────────────────

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault()
    if (!inviteEmail.trim()) return

    setInviting(true)
    try {
      const headers = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}/api/organizations/me/invite-by-email`, {
        method:  'POST',
        headers,
        body:    JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { detail?: string }).detail ?? 'Invite failed')
      }
      toast.success(`${inviteEmail} added as ${inviteRole}`)
      setInviteEmail('')
      await loadMembers()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invite failed')
    } finally {
      setInviting(false)
    }
  }

  // ── Role change ────────────────────────────────────────────────────────────

  async function handleRoleChange(member: Member) {
    const newRole = pendingRole[member.user_id]
    if (!newRole || newRole === member.role) return
    setSavingRole(member.user_id)
    try {
      const headers = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}/api/organizations/me/members/${member.user_id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body:    JSON.stringify({ role: newRole }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { detail?: string }).detail ?? 'Failed to update role')
      }
      setMembers(prev => prev.map(m =>
        m.user_id === member.user_id ? { ...m, role: newRole as MemberRole } : m,
      ))
      setPendingRole(prev => { const n = { ...prev }; delete n[member.user_id]; return n })
      toast.success('Role updated')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update role')
    } finally {
      setSavingRole(null)
    }
  }

  // ── Remove ─────────────────────────────────────────────────────────────────

  async function handleRemove(member: Member) {
    const label = member.email ?? member.user_id.slice(0, 12) + '…'
    if (!confirm(`Remove ${label} from the organization?`)) return

    setRemovingId(member.user_id)
    try {
      const headers = await getAuthHeaders()
      const res = await fetch(
        `${BACKEND_URL}/api/organizations/me/members/${member.user_id}`,
        { method: 'DELETE', headers },
      )
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { detail?: string }).detail ?? 'Remove failed')
      }
      toast.success(`${label} removed`)
      setMembers(prev => prev.filter(m => m.user_id !== member.user_id))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove member')
    } finally {
      setRemovingId(null)
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <section className="card overflow-hidden">

      {/* Header */}
      <div className="px-6 py-4 border-b border-gray-100 flex items-center gap-2">
        <Users className="h-4 w-4 text-gray-400" />
        <h2 className="text-base font-semibold">Team Members</h2>
        <span className="ml-auto flex items-center gap-2 text-xs text-gray-400">
          {members.length} member{members.length !== 1 ? 's' : ''}
          <button
            onClick={loadMembers}
            className="text-gray-400 hover:text-gray-600 transition-colors"
            title="Refresh"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>

      {/* Member list */}
      {loading ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
        </div>
      ) : members.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-10">No members found.</p>
      ) : (
        <ul className="divide-y divide-gray-50">
          {members.map(member => {
            const cfg      = ROLE_CONFIG[member.role] ?? ROLE_CONFIG.member
            const { Icon } = cfg
            const isMe     = member.user_id === myUserId
            const canEdit  = isOwner && member.role !== 'owner' && !isMe
            const currentRole   = pendingRole[member.user_id] ?? member.role
            const roleChanged   = pendingRole[member.user_id] !== undefined && pendingRole[member.user_id] !== member.role
            const isSavingThis  = savingRole === member.user_id
            const isRemovingThis = removingId === member.user_id

            return (
              <li key={member.id} className="flex items-center gap-3 px-6 py-3.5">

                {/* Avatar */}
                <div className="h-8 w-8 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                  <User className="h-4 w-4 text-gray-500" />
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">
                    {member.email ?? (
                      <span className="font-mono text-xs text-gray-500">
                        {member.user_id.slice(0, 16)}…
                      </span>
                    )}
                    {isMe && (
                      <span className="ml-2 text-xs text-gray-400">(you)</span>
                    )}
                  </p>
                  <p className="text-xs text-gray-400">
                    Joined {new Date(member.joined_at).toLocaleDateString('en-MY', {
                      year: 'numeric', month: 'short', day: 'numeric',
                    })}
                  </p>
                </div>

                {/* Role — dropdown for editable rows, badge otherwise */}
                {canEdit ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <select
                      value={currentRole}
                      onChange={e => setPendingRole(prev => ({ ...prev, [member.user_id]: e.target.value }))}
                      className="input-field text-xs py-0.5 w-24"
                      disabled={isSavingThis}
                    >
                      <option value="admin">Admin</option>
                      <option value="member">Member</option>
                    </select>
                    {roleChanged && (
                      <button
                        onClick={() => handleRoleChange(member)}
                        disabled={isSavingThis}
                        className="p-1 rounded text-green-600 hover:bg-green-50"
                        aria-label="Save role"
                      >
                        {isSavingThis
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <Check className="h-3.5 w-3.5" />}
                      </button>
                    )}
                  </div>
                ) : (
                  <span className={cn('badge text-xs flex items-center gap-1 shrink-0', cfg.cls)}>
                    <Icon className="h-3 w-3" />
                    {cfg.label}
                  </span>
                )}

                {/* Remove button */}
                {canEdit && (
                  <button
                    onClick={() => handleRemove(member)}
                    disabled={isRemovingThis}
                    className="text-gray-300 hover:text-red-500 disabled:opacity-50 transition-colors ml-1"
                    title={`Remove ${member.email ?? 'member'}`}
                  >
                    {isRemovingThis
                      ? <Loader2 className="h-4 w-4 animate-spin" />
                      : <Trash2 className="h-4 w-4" />}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {/* Invite form — owners only */}
      {isOwner && (
        <div className="border-t border-gray-100 px-6 py-5 bg-gray-50/60">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3 flex items-center gap-1.5">
            <UserPlus className="h-3.5 w-3.5" />
            Invite Member
          </p>
          <form onSubmit={handleInvite} className="flex gap-2 flex-wrap sm:flex-nowrap">
            <input
              type="email"
              value={inviteEmail}
              onChange={e => setInviteEmail(e.target.value)}
              className="input-field flex-1 min-w-0 text-sm"
              placeholder="colleague@company.my"
              required
            />
            <select
              value={inviteRole}
              onChange={e => setInviteRole(e.target.value as 'admin' | 'member')}
              className="input-field w-32 text-sm shrink-0"
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
            <button
              type="submit"
              disabled={inviting}
              className="btn-primary text-sm whitespace-nowrap shrink-0"
            >
              {inviting
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : <UserPlus className="h-4 w-4" />}
              {inviting ? 'Adding…' : 'Add'}
            </button>
          </form>
          <div className="mt-2.5 space-y-1">
            <p className="text-xs text-gray-400">
              The user must already have a FreshFlow account. They can sign up at <span className="font-mono">/login</span>.
            </p>
            <p className="text-xs text-gray-400">
              <strong>Admin</strong> — can view &amp; edit org settings.{' '}
              <strong>Member</strong> — can use the app but cannot change settings.
            </p>
          </div>
        </div>
      )}

    </section>
  )
}
