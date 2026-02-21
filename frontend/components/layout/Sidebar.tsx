'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard,
  PackageSearch,
  ClipboardList,
  ReceiptText,
  ShieldCheck,
  History,
  Boxes,
  Store,
  Package2,
  Users,
  Truck,
  LogOut,
  Waves,
  Settings,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

const NAV_ITEMS = [
  { href: '/dashboard',       label: 'Dashboard',       icon: LayoutDashboard },
  { href: '/stocking',        label: 'Stocking',         icon: Boxes           },
  { href: '/inventory',       label: 'Inventory',        icon: PackageSearch   },
  { href: '/stores',          label: 'Stores',           icon: Store           },
  { href: '/invoices',        label: 'Invoices',         icon: ReceiptText     },
  { href: '/products',        label: 'Products',         icon: Package2        },
  { href: '/customers',       label: 'Customers',        icon: Users           },
  { href: '/suppliers',       label: 'Suppliers',        icon: Truck           },
  { href: '/audit',           label: 'Audit Trail',      icon: History         },
  { href: '/compliance',      label: 'Compliance',       icon: ShieldCheck     },
  { href: '/reports',         label: 'AI Reports',       icon: ClipboardList   },
]

interface SidebarProps {
  orgName?: string
}

export default function Sidebar({ orgName }: SidebarProps) {
  const pathname  = usePathname()
  const router    = useRouter()
  const supabase  = createClient()

  async function handleSignOut() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <aside className="fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-gray-200 bg-white">
      {/* Logo */}
      <div className="flex h-16 items-center gap-2 px-6 border-b border-gray-200">
        <Waves className="h-7 w-7 text-brand-600" />
        <div className="min-w-0">
          <span className="text-xl font-bold text-gray-900">FreshFlow</span>
          {orgName && (
            <p className="text-xs text-gray-400 truncate leading-tight">{orgName}</p>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-4 py-6 space-y-1">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname.startsWith(href)
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                active
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900',
              )}
            >
              <Icon className={cn('h-5 w-5', active ? 'text-brand-600' : 'text-gray-400')} />
              {label}
            </Link>
          )
        })}
      </nav>

      {/* Bottom: Settings + Sign out */}
      <div className="border-t border-gray-200 px-4 py-3 space-y-1">
        <Link
          href="/settings"
          className={cn(
            'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
            pathname.startsWith('/settings')
              ? 'bg-brand-50 text-brand-700'
              : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900',
          )}
        >
          <Settings className={cn('h-5 w-5', pathname.startsWith('/settings') ? 'text-brand-600' : 'text-gray-400')} />
          Settings
        </Link>
        <button
          onClick={handleSignOut}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-colors"
        >
          <LogOut className="h-5 w-5 text-gray-400" />
          Sign out
        </button>
      </div>
    </aside>
  )
}
