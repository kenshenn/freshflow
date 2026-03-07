'use client'

import { useState, useMemo, useEffect } from 'react'
import { toast } from 'sonner'
import { Package2, Plus, Pencil, X, Check, Search, Loader2, ToggleLeft, ToggleRight, Tag } from 'lucide-react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'
import type { Product, ProductCategory, UnitOfMeasure } from '@/types/database'
import PaginationBar from '@/components/ui/PaginationBar'

// ── Constants ──────────────────────────────────────────────────────────────

const UOM_OPTIONS: UnitOfMeasure[] = ['KG', 'UNIT', 'CRATE', 'BOX', 'BUNDLE']
const MSIC_DEFAULT = '46310'

type ProductForm = {
  sku:               string
  name:              string
  name_bm:           string
  category_id:       string
  msic_code:         string
  unit_of_measure:   UnitOfMeasure
  is_sold_by_weight: boolean
  standard_price:    string
  retail_price:      string
  sst_applicable:    boolean
  sst_rate:          string
  shelf_life_days:   string
  min_stock_alert:   string
}

const BLANK_FORM: ProductForm = {
  sku: '', name: '', name_bm: '', category_id: '', msic_code: MSIC_DEFAULT,
  unit_of_measure: 'KG', is_sold_by_weight: false,
  standard_price: '', retail_price: '', sst_applicable: false, sst_rate: '0',
  shelf_life_days: '', min_stock_alert: '0',
}

function colorClass(color: string) {
  const map: Record<string, string> = {
    gray:   'bg-gray-100   text-gray-700',
    blue:   'bg-blue-100   text-blue-700',
    green:  'bg-green-100  text-green-700',
    amber:  'bg-amber-100  text-amber-700',
    red:    'bg-red-100    text-red-700',
    purple: 'bg-purple-100 text-purple-700',
    orange: 'bg-orange-100 text-orange-700',
  }
  return map[color] ?? 'bg-gray-100 text-gray-700'
}

// ── Component ──────────────────────────────────────────────────────────────

interface Props {
  initialProducts:   Product[]
  initialCategories: ProductCategory[]
  page:     number
  pageSize: number
  total:    number
}

export default function ProductsPage({ initialProducts, initialCategories, page, pageSize, total }: Props) {
  const supabase = createClient()

  const [products,         setProducts]         = useState<Product[]>(initialProducts)
  const [categories,       setCategories]       = useState<ProductCategory[]>(initialCategories)
  const [search,           setSearch]           = useState('')
  const [filterCat,        setFilterCat]        = useState<string>('') // '' = All
  const [showForm,         setShowForm]         = useState(false)
  const [editId,           setEditId]           = useState<string | null>(null)
  const [form,             setForm]             = useState<ProductForm>(BLANK_FORM)
  const [saving,           setSaving]           = useState(false)
  const [selectedProduct,  setSelectedProduct]  = useState<{ id: string; name: string } | null>(null)

  // ── Filter ────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return products.filter(p => {
      const matchSearch = !q || (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.category ?? '').toLowerCase().includes(q)
      )
      const matchCat = !filterCat
        || (filterCat === '__none__' ? !p.category_id : p.category_id === filterCat)
      return matchSearch && matchCat
    })
  }, [products, search, filterCat])

  // ── Form helpers ──────────────────────────────────────────────────────
  function field(k: keyof ProductForm) {
    return {
      value:    form[k] as string,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setForm(f => ({ ...f, [k]: e.target.value })),
    }
  }

  function openCreate() {
    setEditId(null)
    setForm(BLANK_FORM)
    setShowForm(true)
  }

  function openEdit(p: Product) {
    setEditId(p.id)
    setForm({
      sku:               p.sku,
      name:              p.name,
      name_bm:           p.name_bm ?? '',
      category_id:       p.category_id ?? '',
      msic_code:         p.msic_code,
      unit_of_measure:   p.unit_of_measure,
      is_sold_by_weight: p.is_sold_by_weight,
      standard_price:    String(p.standard_price),
      retail_price:      p.retail_price != null ? String(p.retail_price) : '',
      sst_applicable:    p.sst_applicable,
      sst_rate:          String(p.sst_rate),
      shelf_life_days:   p.shelf_life_days != null ? String(p.shelf_life_days) : '',
      min_stock_alert:   String(p.min_stock_alert),
    })
    setShowForm(true)
  }

  function closeForm() { setShowForm(false); setEditId(null) }

  // ── Save ──────────────────────────────────────────────────────────────
  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) { toast.error('Name is required'); return }
    if (!form.sku.trim())  { toast.error('SKU is required');  return }

    const selectedCat = categories.find(c => c.id === form.category_id)

    setSaving(true)
    try {
      const payload = {
        sku:               form.sku.trim(),
        name:              form.name.trim(),
        name_bm:           form.name_bm.trim() || null,
        category_id:       form.category_id || null,
        category:          selectedCat?.name || null,   // denormalise for grouped selects
        msic_code:         form.msic_code || MSIC_DEFAULT,
        unit_of_measure:   form.unit_of_measure,
        is_sold_by_weight: form.is_sold_by_weight,
        standard_price:    parseFloat(form.standard_price) || 0,
        retail_price:      form.retail_price ? parseFloat(form.retail_price) : null,
        sst_applicable:    form.sst_applicable,
        sst_rate:          parseFloat(form.sst_rate) || 0,
        shelf_life_days:   form.shelf_life_days ? parseInt(form.shelf_life_days) : null,
        min_stock_alert:   parseFloat(form.min_stock_alert) || 0,
      }

      if (editId) {
        const { data, error } = await supabase.from('products').update(payload).eq('id', editId).select().single()
        if (error) throw error
        setProducts(prev => prev.map(p => p.id === editId ? data as Product : p))
        toast.success('Product updated')
      } else {
        const { data, error } = await supabase.from('products').insert({ ...payload, is_active: true }).select().single()
        if (error) throw error
        setProducts(prev => [...prev, data as Product].sort((a, b) => a.name.localeCompare(b.name)))
        toast.success('Product created')
      }
      closeForm()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save product')
    } finally {
      setSaving(false)
    }
  }

  // ── Toggle active ─────────────────────────────────────────────────────
  async function toggleActive(p: Product) {
    const { error } = await supabase.from('products').update({ is_active: !p.is_active }).eq('id', p.id)
    if (error) { toast.error(error.message); return }
    setProducts(prev => prev.map(x => x.id === p.id ? { ...x, is_active: !x.is_active } : x))
  }

  // Whether any products are uncategorized (for filter tab)
  const hasUncategorized = products.some(p => !p.category_id)

  // ══════════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-6">

      {/* ── Header ── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-50 p-3">
            <Package2 className="h-6 w-6 text-brand-600" />
          </div>
          <div>
            <h1>Products</h1>
            <p className="text-sm text-gray-500 mt-0.5">{products.length} products in catalogue</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Link href="/settings/categories" className="btn-secondary flex items-center gap-1.5 text-sm">
            <Tag className="h-4 w-4" /> Categories
          </Link>
          <button onClick={openCreate} className="btn-primary">
            <Plus className="h-4 w-4" /> Add Product
          </button>
        </div>
      </div>

      {/* ── Create / Edit form ── */}
      {showForm && (
        <div className="card p-6 space-y-5 border-brand-200">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{editId ? 'Edit Product' : 'New Product'}</h2>
            <button onClick={closeForm}><X className="h-5 w-5 text-gray-400 hover:text-gray-600" /></button>
          </div>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="label">SKU *</label>
                <input className="input-field font-mono" placeholder="e.g. FV-001" {...field('sku')} />
              </div>
              <div className="md:col-span-2">
                <label className="label">Name (English) *</label>
                <input className="input-field" placeholder="e.g. Durian Musang King" {...field('name')} />
              </div>
              <div>
                <label className="label">Name (BM)</label>
                <input className="input-field" placeholder="e.g. Durian Musang King" {...field('name_bm')} />
              </div>
              <div>
                <label className="label">Category</label>
                <select className="input-field" value={form.category_id} onChange={e => setForm(f => ({ ...f, category_id: e.target.value }))}>
                  <option value="">— No category —</option>
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                {categories.length === 0 && (
                  <p className="text-xs text-gray-400 mt-1">
                    <Link href="/settings/categories" className="text-brand-600 hover:underline">Add categories</Link> to organise products
                  </p>
                )}
              </div>
              <div>
                <label className="label">MSIC Code</label>
                <input className="input-field font-mono" {...field('msic_code')} />
              </div>
              <div>
                <label className="label">Unit of Measure *</label>
                <select className="input-field" value={form.unit_of_measure}
                  onChange={e => setForm(f => ({ ...f, unit_of_measure: e.target.value as UnitOfMeasure }))}>
                  {UOM_OPTIONS.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Standard Price (MYR) *</label>
                <input type="number" step="0.0001" min="0" className="input-field" placeholder="0.00" {...field('standard_price')} />
              </div>
              <div>
                <label className="label">Retail Price (MYR)</label>
                <input type="number" step="0.0001" min="0" className="input-field" placeholder="Override for B2C" {...field('retail_price')} />
              </div>
              <div>
                <label className="label">Shelf Life (days)</label>
                <input type="number" min="1" className="input-field" placeholder="e.g. 7" {...field('shelf_life_days')} />
              </div>
              <div>
                <label className="label">Min Stock Alert</label>
                <input type="number" step="0.001" min="0" className="input-field" placeholder="0" {...field('min_stock_alert')} />
              </div>
              <div>
                <label className="label">SST Rate %</label>
                <input type="number" step="0.1" min="0" max="100" className="input-field"
                  disabled={!form.sst_applicable} {...field('sst_rate')} />
              </div>
            </div>

            {/* Toggles */}
            <div className="flex flex-wrap gap-6 text-sm">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input type="checkbox" className="h-4 w-4 rounded"
                  checked={form.is_sold_by_weight}
                  onChange={e => setForm(f => ({ ...f, is_sold_by_weight: e.target.checked }))} />
                Sold by weight (KG)
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input type="checkbox" className="h-4 w-4 rounded"
                  checked={form.sst_applicable}
                  onChange={e => setForm(f => ({ ...f, sst_applicable: e.target.checked }))} />
                SST Applicable
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={closeForm} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={saving} className="btn-primary min-w-[120px]">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {saving ? 'Saving…' : editId ? 'Update' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Filters ── */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
          <input
            className="input-field pl-9"
            placeholder="Search by name, SKU or category…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {/* Category filter */}
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setFilterCat('')}
            className={cn(
              'px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors',
              filterCat === '' ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50',
            )}
          >
            All
          </button>
          {categories.map(cat => (
            <button
              key={cat.id}
              onClick={() => setFilterCat(prev => prev === cat.id ? '' : cat.id)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors',
                filterCat === cat.id
                  ? 'bg-brand-600 text-white border-brand-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50',
              )}
            >
              {cat.name}
            </button>
          ))}
          {hasUncategorized && (
            <button
              onClick={() => setFilterCat(prev => prev === '__none__' ? '' : '__none__')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors',
                filterCat === '__none__'
                  ? 'bg-brand-600 text-white border-brand-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50',
              )}
            >
              Uncategorized
            </button>
          )}
        </div>
      </div>

      {/* ── Table ── */}
      {selectedProduct && (
        <>
          <div className="fixed inset-0 z-40 bg-black/30" onClick={() => setSelectedProduct(null)} />
          <PriceHistoryPanel product={selectedProduct} onClose={() => setSelectedProduct(null)} />
        </>
      )}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Product catalogue</caption>
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                <th className="text-left px-5 py-3">Product</th>
                <th className="text-left px-4 py-3">Category</th>
                <th className="text-left px-4 py-3">UOM</th>
                <th className="text-right px-4 py-3">Std Price</th>
                <th className="text-right px-4 py-3">Retail Price</th>
                <th className="text-center px-4 py-3">SST</th>
                <th className="text-center px-4 py-3">Shelf Life</th>
                <th className="text-center px-4 py-3">Active</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-16 text-gray-400">
                    {search || filterCat ? 'No products match your filters' : 'No products yet — add one above'}
                  </td>
                </tr>
              ) : filtered.map(p => {
                const cat = categories.find(c => c.id === p.category_id)
                return (
                  <tr key={p.id} className={cn('hover:bg-gray-50 transition-colors cursor-pointer', !p.is_active && 'opacity-50')} onClick={() => setSelectedProduct({ id: p.id, name: p.name })}>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-gray-900">{p.name}</p>
                      <p className="text-xs text-gray-400 font-mono">{p.sku}{p.name_bm && ` · ${p.name_bm}`}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      {cat
                        ? <span className={cn('badge text-xs font-medium', colorClass(cat.color))}>{cat.name}</span>
                        : <span className="text-gray-300">—</span>
                      }
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="badge bg-gray-100 text-gray-600">{p.unit_of_measure}</span>
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums">{formatCurrency(p.standard_price)}</td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-gray-500">
                      {p.retail_price != null ? formatCurrency(p.retail_price) : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-center text-xs">
                      {p.sst_applicable
                        ? <span className="badge bg-amber-100 text-amber-700">{p.sst_rate}%</span>
                        : <span className="text-gray-300">—</span>
                      }
                    </td>
                    <td className="px-4 py-3.5 text-center text-xs text-gray-500">
                      {p.shelf_life_days != null ? `${p.shelf_life_days}d` : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <button onClick={e => { e.stopPropagation(); toggleActive(p) }} className="text-gray-400 hover:text-gray-700 transition-colors">
                        {p.is_active
                          ? <ToggleRight className="h-5 w-5 text-brand-600" />
                          : <ToggleLeft  className="h-5 w-5" />
                        }
                      </button>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button onClick={e => { e.stopPropagation(); openEdit(p) }}
                        className="text-gray-400 hover:text-brand-600 transition-colors">
                        <Pencil className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <PaginationBar page={page} pageSize={pageSize} total={total} />
      </div>
    </div>
  )
}

// ── PriceHistoryPanel ──────────────────────────────────────────────────────

function PriceHistoryPanel({ product, onClose }: { product: { id: string; name: string }; onClose: () => void }) {
  const [history, setHistory] = useState<any[]>([])
  const [avgBuy7d, setAvgBuy7d] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const res = await fetch(
        `${BACKEND_URL}/api/price-history?product_id=${product.id}&days=90`,
        { headers: await getAuthHeaders() }
      )
      if (res.ok) {
        const data = await res.json()
        setHistory(data.history ?? [])
        setAvgBuy7d(data.avg_buy_7d)
      }
      setLoading(false)
    }
    load()
  }, [product.id])

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white shadow-xl flex flex-col">
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
        <div>
          <h3 className="font-semibold text-gray-900">{product.name}</h3>
          <p className="text-xs text-gray-400 mt-0.5">Price History — last 90 days</p>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
          <X className="h-5 w-5" />
        </button>
      </div>
      {avgBuy7d !== null && (
        <div className="px-6 py-3 bg-blue-50 border-b border-blue-100">
          <p className="text-xs text-blue-700">7-day avg buy price: <span className="font-semibold font-mono">{formatCurrency(avgBuy7d)}</span></p>
        </div>
      )}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {loading ? (
          <p className="text-sm text-gray-400">Loading…</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-gray-400">No price history yet.</p>
        ) : (
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold text-gray-500 border-b">
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 text-right">Price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {history.slice(-30).reverse().map((h: any) => (
                <tr key={h.id}>
                  <td className="py-2 pr-3 text-gray-500">{formatDate(h.recorded_at.slice(0, 10))}</td>
                  <td className="py-2 pr-3">
                    <span className={h.price_type === 'buy' ? 'text-blue-600 font-medium' : 'text-green-600 font-medium'}>
                      {h.price_type === 'buy' ? 'Buy' : 'Sell'}
                    </span>
                  </td>
                  <td className="py-2 text-right font-mono tabular-nums">{formatCurrency(h.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
