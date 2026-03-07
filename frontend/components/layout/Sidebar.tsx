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
  Clock,
  TrendingUp,
  TrendingDown,
  ShoppingCart,
  ClipboardCheck,
  FileX,
  Banknote,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import LocaleToggle from './LocaleToggle'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

const NAV_GROUPS = [
  {
    label: 'Operations',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/stocking',         label: 'Stocking',        icon: Boxes        },
      { href: '/purchase-orders',  label: 'Purchase Orders', icon: ShoppingCart },
      { href: '/inventory',        label: 'Inventory',       icon: PackageSearch },
      { href: '/stores',    label: 'Stores',    icon: Store           },
    ],
  },
  {
    label: 'Sales',
    items: [
      { href: '/invoices',        label: 'Invoices',        icon: ReceiptText    },
      { href: '/payments',        label: 'Payments',        icon: Banknote       },
      { href: '/delivery-notes',  label: 'Delivery Notes',  icon: ClipboardCheck },
      { href: '/credit-notes',   label: 'Credit Notes',   icon: FileX          },
      { href: '/customers',       label: 'Customers',       icon: Users          },
      { href: '/products',        label: 'Products',        icon: Package2       },
      { href: '/suppliers',       label: 'Suppliers',       icon: Truck          },
    ],
  },
  {
    label: 'Insights',
    items: [
      { href: '/reports',    label: 'AI Reports',  icon: ClipboardList },
      { href: '/ar-aging',       label: 'AR Aging',    icon: Clock        },
      { href: '/ap-aging',       label: 'AP Aging',    icon: TrendingDown },
      { href: '/profit-margins', label: 'MarginLens', icon: TrendingUp   },
      { href: '/compliance',     label: 'Compliance',  icon: ShieldCheck },
      { href: '/audit',          label: 'Audit Trail', icon: History     },
    ],
  },
]

interface SidebarProps {
  orgName?: string
  isOpen?:  boolean
  onClose?: () => void
}

export default function Sidebar({ orgName, isOpen = false, onClose }: SidebarProps) {
  const pathname  = usePathname()
  const router    = useRouter()
  const supabase  = createClient()

  async function handleSignOut() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-30 w-64 bg-white border-r border-gray-200 flex flex-col',
        'transition-transform duration-300 ease-in-out',
        'lg:translate-x-0',
        isOpen ? 'translate-x-0' : '-translate-x-full',
      )}
    >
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
      <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-4" aria-label="Main navigation">
        {NAV_GROUPS.map(group => (
          <div key={group.label}>
            <p className="px-3 mb-1 text-[10px] font-semibold uppercase tracking-widest text-gray-400">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map(({ href, label, icon: Icon }) => {
                const active = pathname.startsWith(href)
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => onClose?.()}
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
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom: Settings + Sign out */}
      <div className="border-t border-gray-200 px-4 py-3 space-y-1">
        <Link
          href="/settings"
          onClick={() => onClose?.()}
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
        <div className="flex items-center justify-between">
          <button
            onClick={handleSignOut}
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-colors"
          >
            <LogOut className="h-5 w-5 text-gray-400" />
            Sign out
          </button>
          <LocaleToggle />
        </div>
      </div>
    </aside>
  )
}
