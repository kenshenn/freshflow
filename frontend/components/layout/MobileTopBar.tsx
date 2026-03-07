'use client'

import { Menu, Waves, Search } from 'lucide-react'
import NotificationBell from '@/components/notifications/NotificationBell'

interface Props {
  orgName:     string
  onMenuClick: () => void
}

export default function MobileTopBar({ orgName, onMenuClick }: Props) {
  return (
    <header className="lg:hidden flex-shrink-0 flex items-center gap-3 h-14 px-4 bg-white border-b border-gray-200 z-10">
      <button
        aria-label="Open navigation menu"
        onClick={onMenuClick}
        className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        <Menu className="h-5 w-5" />
      </button>
      <Waves className="h-5 w-5 text-brand-600" />
      <span className="font-bold text-gray-900">FreshFlow</span>
      {orgName && (
        <span className="text-sm text-gray-500 truncate flex-1">{orgName}</span>
      )}
      <button
        aria-label="Open search"
        onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }))}
        className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        <Search className="h-5 w-5" />
      </button>
      <NotificationBell />
    </header>
  )
}
