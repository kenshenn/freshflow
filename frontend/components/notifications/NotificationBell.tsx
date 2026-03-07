'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Bell, X, CheckCheck, AlertTriangle, Package, FileText, Clock } from 'lucide-react'
import { getAuthHeaders } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { Notification, NotificationSeverity } from '@/types/database'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

const SEVERITY_STYLES: Record<NotificationSeverity, string> = {
  info:     'bg-blue-50   border-blue-100  text-blue-800',
  warning:  'bg-amber-50  border-amber-100 text-amber-800',
  critical: 'bg-red-50    border-red-100   text-red-800',
}

const SEVERITY_DOT: Record<NotificationSeverity, string> = {
  info:     'bg-blue-400',
  warning:  'bg-amber-400',
  critical: 'bg-red-500',
}

const TYPE_ICONS = {
  low_stock:       Package,
  expiring_batch:  AlertTriangle,
  overdue_invoice: FileText,
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins  = Math.floor(diff / 60_000)
  if (mins < 1)   return 'Just now'
  if (mins < 60)  return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs  < 24)  return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

export default function NotificationBell() {
  const router   = useRouter()
  const panelRef = useRef<HTMLDivElement>(null)

  const [open,          setOpen]          = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount,   setUnreadCount]   = useState(0)
  const [loading,       setLoading]       = useState(false)

  const fetchCount = useCallback(async () => {
    const res = await fetch(`${BACKEND_URL}/api/notifications/count`, {
      headers: await getAuthHeaders(),
    })
    if (res.ok) {
      const data = await res.json()
      setUnreadCount(data.count ?? 0)
    }
  }, [])

  const fetchNotifications = useCallback(async () => {
    setLoading(true)
    const res = await fetch(`${BACKEND_URL}/api/notifications/`, {
      headers: await getAuthHeaders(),
    })
    if (res.ok) setNotifications(await res.json())
    setLoading(false)
  }, [])

  // Fire-and-forget generate on mount, then poll count every 60s
  useEffect(() => {
    async function init() {
      await fetch(`${BACKEND_URL}/api/notifications/generate`, {
        method:  'POST',
        headers: await getAuthHeaders(),
      }).catch(() => {})
      fetchCount()
    }
    init()
    const interval = setInterval(fetchCount, 60_000)
    return () => clearInterval(interval)
  }, [fetchCount])

  // Close on outside click
  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    if (open) document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [open])

  function togglePanel() {
    if (!open) fetchNotifications()
    setOpen(prev => !prev)
  }

  async function markRead(id: string) {
    await fetch(`${BACKEND_URL}/api/notifications/${id}/read`, {
      method:  'PATCH',
      headers: await getAuthHeaders(),
    })
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
    setUnreadCount(prev => Math.max(0, prev - 1))
  }

  async function markAllRead() {
    await fetch(`${BACKEND_URL}/api/notifications/read-all`, {
      method:  'PATCH',
      headers: await getAuthHeaders(),
    })
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
    setUnreadCount(0)
  }

  function handleClick(n: Notification) {
    if (!n.is_read) markRead(n.id)
    if (n.link) { router.push(n.link); setOpen(false) }
  }

  return (
    <div className="relative" ref={panelRef}>

      {/* Bell button */}
      <button
        onClick={togglePanel}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        className="relative p-2 rounded-lg text-gray-500 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500 transition-colors"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 h-4 w-4 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Panel */}
      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-xl border border-gray-200 bg-white shadow-xl z-50 overflow-hidden">

          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <h3 className="text-sm font-semibold text-gray-900">
              Notifications
              {unreadCount > 0 && (
                <span className="ml-2 text-xs text-brand-600 font-normal">{unreadCount} unread</span>
              )}
            </h3>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  className="text-xs text-brand-600 hover:text-brand-700 flex items-center gap-1"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              )}
              <button onClick={() => setOpen(false)} aria-label="Close notifications" className="text-gray-400 hover:text-gray-600">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* List */}
          <div className="max-h-[400px] overflow-y-auto">
            {loading ? (
              <div className="py-8 text-center text-sm text-gray-400">Loading…</div>
            ) : notifications.length === 0 ? (
              <div className="py-10 text-center text-sm text-gray-400 space-y-1">
                <Bell className="h-8 w-8 mx-auto text-gray-200 mb-2" />
                <p>No notifications</p>
                <p className="text-xs">Low stock, expiring batches and overdue invoices will appear here</p>
              </div>
            ) : (
              <ul className="divide-y divide-gray-50">
                {notifications.map(n => {
                  const Icon = TYPE_ICONS[n.type] ?? Bell
                  return (
                    <li
                      key={n.id}
                      onClick={() => handleClick(n)}
                      className={cn(
                        'px-4 py-3 flex gap-3 cursor-pointer hover:bg-gray-50 transition-colors',
                        !n.is_read && 'bg-blue-50/40',
                      )}
                    >
                      <div className="shrink-0 mt-0.5">
                        <div className={cn('rounded-lg p-1.5', SEVERITY_STYLES[n.severity].split(' ').slice(0, 1).join(' '))}>
                          <Icon className={cn('h-3.5 w-3.5', n.severity === 'critical' ? 'text-red-600' : n.severity === 'warning' ? 'text-amber-600' : 'text-blue-600')} />
                        </div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className={cn('text-xs font-semibold leading-tight', n.is_read ? 'text-gray-700' : 'text-gray-900')}>
                            {n.title}
                          </p>
                          {!n.is_read && (
                            <span className={cn('shrink-0 h-2 w-2 rounded-full mt-1', SEVERITY_DOT[n.severity])} />
                          )}
                        </div>
                        {n.message && (
                          <p className="text-xs text-gray-500 mt-0.5 leading-relaxed line-clamp-2">{n.message}</p>
                        )}
                        <div className="flex items-center gap-1 mt-1">
                          <Clock className="h-3 w-3 text-gray-300" />
                          <p className="text-[10px] text-gray-400">{timeAgo(n.created_at)}</p>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
