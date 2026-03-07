'use client'

import { useState } from 'react'
import { Search } from 'lucide-react'
import Sidebar from './Sidebar'
import MobileTopBar from './MobileTopBar'
import NotificationBell from '@/components/notifications/NotificationBell'
import GlobalSearch from './GlobalSearch'

interface Props {
  orgName:  string
  children: React.ReactNode
}

export default function DashboardShell({ orgName, children }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <>
    <GlobalSearch />
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-20 bg-black/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <Sidebar orgName={orgName} isOpen={open} onClose={() => setOpen(false)} />

      <div className="flex flex-1 flex-col overflow-hidden lg:pl-64">
        {/* Mobile top bar */}
        <MobileTopBar orgName={orgName} onMenuClick={() => setOpen(true)} />

        {/* Desktop top bar (search hint + notification bell) */}
        <div className="hidden lg:flex items-center justify-end h-12 px-6 border-b border-gray-100 bg-white shrink-0 gap-3">
          <button
            onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }))}
            className="flex items-center gap-2 text-xs text-gray-400 border border-gray-200 rounded-lg px-3 py-1.5 hover:border-gray-300 hover:text-gray-600 transition-colors"
            aria-label="Open search (⌘K)"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Search…</span>
            <kbd className="ml-1 font-mono text-[10px] bg-gray-100 px-1 rounded">⌘K</kbd>
          </button>
          <NotificationBell />
        </div>

        <main id="main-content" className="flex-1 overflow-y-auto">
          <div className="page-container">{children}</div>
        </main>
      </div>
    </div>
    </>
  )
}
