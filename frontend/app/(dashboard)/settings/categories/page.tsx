'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { ArrowLeft, Plus, Pencil, Trash2, Check, X, Loader2, Tag } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

const COLOR_OPTIONS = [
  { value: 'gray',   label: 'Gray',   cls: 'bg-gray-100   text-gray-700'   },
  { value: 'blue',   label: 'Blue',   cls: 'bg-blue-100   text-blue-700'   },
  { value: 'green',  label: 'Green',  cls: 'bg-green-100  text-green-700'  },
  { value: 'amber',  label: 'Amber',  cls: 'bg-amber-100  text-amber-700'  },
  { value: 'red',    label: 'Red',    cls: 'bg-red-100    text-red-700'    },
  { value: 'purple', label: 'Purple', cls: 'bg-purple-100 text-purple-700' },
  { value: 'orange', label: 'Orange', cls: 'bg-orange-100 text-orange-700' },
]

export function colorClass(color: string) {
  return COLOR_OPTIONS.find(c => c.value === color)?.cls ?? 'bg-gray-100 text-gray-700'
}

interface Category {
  id: string; name: string; color: string; sort_order: number
}

export default function CategoriesPage() {
  const supabase = createClient()

  const [categories, setCategories] = useState<Category[]>([])
  const [loading,    setLoading]    = useState(true)
  const [editId,     setEditId]     = useState<string | null>(null)
  const [editName,   setEditName]   = useState('')
  const [editColor,  setEditColor]  = useState('gray')
  const [newName,    setNewName]    = useState('')
  const [newColor,   setNewColor]   = useState('gray')
  const [saving,     setSaving]     = useState(false)

  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function load() {
    const { data } = await supabase
      .from('product_categories')
      .select('*')
      .order('sort_order')
      .order('name')
    setCategories((data as Category[]) ?? [])
    setLoading(false)
  }

  async function handleAdd() {
    const name = newName.trim()
    if (!name) { toast.error('Name is required'); return }
    setSaving(true)
    const { data, error } = await supabase
      .from('product_categories')
      .insert({ name, color: newColor })
      .select()
      .single()
    setSaving(false)
    if (error) { toast.error(error.message); return }
    setCategories(prev =>
      [...prev, data as Category].sort((a, b) => a.name.localeCompare(b.name))
    )
    setNewName('')
    setNewColor('gray')
    toast.success('Category added')
  }

  function startEdit(cat: Category) {
    setEditId(cat.id)
    setEditName(cat.name)
    setEditColor(cat.color)
  }

  async function handleSaveEdit() {
    if (!editId) return
    const name = editName.trim()
    if (!name) { toast.error('Name is required'); return }
    setSaving(true)
    const { data, error } = await supabase
      .from('product_categories')
      .update({ name, color: editColor })
      .eq('id', editId)
      .select()
      .single()
    setSaving(false)
    if (error) { toast.error(error.message); return }
    setCategories(prev => prev.map(c => c.id === editId ? data as Category : c))
    setEditId(null)
    toast.success('Category updated')
  }

  async function handleDelete(cat: Category) {
    // Check if any products use this category
    const { count } = await supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('category_id', cat.id)

    const msg = count && count > 0
      ? `Delete "${cat.name}"? ${count} product(s) will become uncategorized.`
      : `Delete category "${cat.name}"?`

    if (!window.confirm(msg)) return

    const { error } = await supabase
      .from('product_categories')
      .delete()
      .eq('id', cat.id)
    if (error) { toast.error(error.message); return }
    setCategories(prev => prev.filter(c => c.id !== cat.id))
    toast.success('Category deleted')
  }

  return (
    <div className="space-y-6 max-w-2xl">

      {/* Header */}
      <div className="flex items-center gap-3">
        <Link href="/settings" className="text-gray-400 hover:text-gray-700 transition-colors" aria-label="Back to settings">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-50 p-3">
            <Tag className="h-6 w-6 text-brand-600" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Product Categories</h1>
            <p className="text-sm text-gray-500 mt-0.5">Organise your catalogue into categories</p>
          </div>
        </div>
      </div>

      {/* Category list */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
          </div>
        ) : categories.length === 0 ? (
          <div className="py-12 text-center text-gray-400 text-sm">
            No categories yet — add one below
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {categories.map(cat => (
              <li key={cat.id} className="px-5 py-3.5 flex items-center gap-3">
                {editId === cat.id ? (
                  /* Inline edit row */
                  <>
                    <input
                      autoFocus
                      className="input-field flex-1 text-sm"
                      value={editName}
                      onChange={e => setEditName(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') handleSaveEdit() }}
                    />
                    <select
                      className="input-field w-28 text-sm"
                      value={editColor}
                      onChange={e => setEditColor(e.target.value)}
                    >
                      {COLOR_OPTIONS.map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    <button
                      onClick={handleSaveEdit}
                      disabled={saving}
                      aria-label="Save"
                      className="text-green-600 hover:text-green-700 disabled:opacity-50"
                    >
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    </button>
                    <button onClick={() => setEditId(null)} aria-label="Cancel" className="text-gray-400 hover:text-gray-600">
                      <X className="h-4 w-4" />
                    </button>
                  </>
                ) : (
                  /* Display row */
                  <>
                    <span className={cn('badge text-xs font-medium', colorClass(cat.color))}>
                      {cat.name}
                    </span>
                    <span className="flex-1" />
                    <button
                      onClick={() => startEdit(cat)}
                      aria-label={`Edit ${cat.name}`}
                      className="text-gray-400 hover:text-brand-600 transition-colors"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(cat)}
                      aria-label={`Delete ${cat.name}`}
                      className="text-gray-400 hover:text-red-500 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Add new */}
      <div className="card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-gray-700">Add Category</h2>
        <div className="flex gap-3 flex-wrap">
          <input
            className="input-field flex-1 min-w-[160px]"
            placeholder="Category name (e.g. Fruits)"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleAdd() }}
          />
          <select
            className="input-field w-32"
            value={newColor}
            onChange={e => setNewColor(e.target.value)}
          >
            {COLOR_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <button
            onClick={handleAdd}
            disabled={saving || !newName.trim()}
            className="btn-primary flex items-center gap-1.5"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Add
          </button>
        </div>
        {/* Preview badge */}
        {newName.trim() && (
          <p className="text-xs text-gray-500">
            Preview:{' '}
            <span className={cn('badge text-xs font-medium', colorClass(newColor))}>
              {newName.trim()}
            </span>
          </p>
        )}
      </div>
    </div>
  )
}
