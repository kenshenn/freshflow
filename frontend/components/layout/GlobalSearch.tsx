'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Search, X, Users, ReceiptText, Package, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

// ── Types ─────────────────────────────────────────────────────────────────────

interface SearchResult {
  id:       string
  label:    string
  sub?:     string
  href:     string
  group:    'Customers' | 'Invoices' | 'Products'
}

const GROUP_ICONS = {
  Customers: Users,
  Invoices:  ReceiptText,
  Products:  Package,
} as const

// ── Component ─────────────────────────────────────────────────────────────────

export default function GlobalSearch() {
  const router  = useRouter()
  const supabase = createClient()

  const [open,    setOpen]    = useState(false)
  const [query,   setQuery]   = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [cursor,  setCursor]  = useState(-1)

  const inputRef    = useRef<HTMLInputElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ── Open / close helpers ───────────────────────────────────────────────────

  const openModal  = useCallback(() => { setOpen(true);  setQuery(''); setResults([]); setCursor(-1) }, [])
  const closeModal = useCallback(() => { setOpen(false); setQuery(''); setResults([]); setCursor(-1) }, [])

  // ── Keyboard listener (global) ─────────────────────────────────────────────

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        open ? closeModal() : openModal()
      }
      if (e.key === 'Escape' && open) closeModal()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, openModal, closeModal])

  // Focus input when modal opens
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50)
  }, [open])

  // ── Search ─────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)

    if (!query.trim()) {
      setResults([])
      setLoading(false)
      return
    }

    setLoading(true)
    debounceRef.current = setTimeout(async () => {
      const q = query.trim()
      const like = `%${q}%`

      const [{ data: customers }, { data: invoices }, { data: products }] =
        await Promise.all([
          supabase.from('customers').select('id, name, phone').ilike('name', like).limit(4),
          supabase.from('invoices').select('id, invoice_number, status').ilike('invoice_number', like).limit(4),
          supabase.from('products').select('id, name, unit_of_measure').ilike('name', like).limit(4),
        ])

      const hits: SearchResult[] = [
        ...(customers ?? []).map(c => ({
          id:    c.id,
          label: c.name,
          sub:   c.phone ?? undefined,
          href:  `/customers/${c.id}`,
          group: 'Customers' as const,
        })),
        ...(invoices ?? []).map(i => ({
          id:    i.id,
          label: i.invoice_number,
          sub:   i.status,
          href:  `/invoices/${i.id}`,
          group: 'Invoices' as const,
        })),
        ...(products ?? []).map(p => ({
          id:    p.id,
          label: p.name,
          sub:   p.unit_of_measure ?? undefined,
          href:  `/products`,
          group: 'Products' as const,
        })),
      ]

      setResults(hits)
      setCursor(-1)
      setLoading(false)
    }, 200)

    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [query]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Keyboard navigation (↑ ↓ Enter) ───────────────────────────────────────

  function onInputKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursor(c => Math.min(c + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursor(c => Math.max(c - 1, -1))
    } else if (e.key === 'Enter') {
      const hit = results[cursor]
      if (hit) { router.push(hit.href); closeModal() }
    }
  }

  function navigate(href: string) {
    router.push(href)
    closeModal()
  }

  // ── Grouped results ────────────────────────────────────────────────────────

  const groups = (['Customers', 'Invoices', 'Products'] as const)
    .map(g => ({ group: g, items: results.filter(r => r.group === g) }))
    .filter(g => g.items.length > 0)

  const flatItems = groups.flatMap(g => g.items)

  // ── Render ─────────────────────────────────────────────────────────────────

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] px-4"
      onClick={closeModal}
    >
      {/* Overlay */}
      <div className="absolute inset-0 bg-black/50" aria-hidden="true" />

      {/* Modal card */}
      <div
        className="relative w-full max-w-lg bg-white rounded-xl shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Global search"
      >
        {/* Input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
          {loading
            ? <Loader2 className="h-4 w-4 text-gray-400 shrink-0 animate-spin" />
            : <Search className="h-4 w-4 text-gray-400 shrink-0" />}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search customers, invoices, products…"
            className="flex-1 text-sm bg-transparent outline-none placeholder:text-gray-400"
          />
          <button
            onClick={closeModal}
            className="text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results */}
        {query.trim() && (
          <div className="max-h-80 overflow-y-auto py-2">
            {groups.length === 0 && !loading ? (
              <p className="px-4 py-8 text-sm text-center text-gray-400">
                No results for &ldquo;{query}&rdquo;
              </p>
            ) : (
              groups.map(({ group, items }) => {
                const Icon = GROUP_ICONS[group]
                return (
                  <div key={group}>
                    <p className="px-4 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-gray-400 flex items-center gap-1.5">
                      <Icon className="h-3 w-3" />
                      {group}
                    </p>
                    {items.map(item => {
                      const idx = flatItems.indexOf(item)
                      return (
                        <button
                          key={item.id}
                          onClick={() => navigate(item.href)}
                          className={cn(
                            'w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors',
                            cursor === idx ? 'bg-brand-50' : 'hover:bg-gray-50',
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-gray-900 truncate">{item.label}</p>
                            {item.sub && (
                              <p className="text-xs text-gray-400 truncate">{item.sub}</p>
                            )}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )
              })
            )}
          </div>
        )}

        {/* Hint bar */}
        <div className="px-4 py-2 border-t border-gray-100 flex items-center gap-4 text-[10px] text-gray-400">
          <span><kbd className="font-mono">↑↓</kbd> navigate</span>
          <span><kbd className="font-mono">↵</kbd> open</span>
          <span><kbd className="font-mono">Esc</kbd> close</span>
          <span className="ml-auto"><kbd className="font-mono">⌘K</kbd> toggle</span>
        </div>
      </div>
    </div>
  )
}
