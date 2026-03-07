'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { ArrowLeft, Plus, Pencil, Check, X, Loader2, Warehouse } from 'lucide-react'
import { toast } from 'sonner'
import { getAuthHeaders } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { Warehouse as WarehouseType, WarehouseType as WHType } from '@/types/database'
import { useIsAdmin } from '@/hooks/useOrgRole'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

const TYPE_OPTIONS: { value: WHType; label: string; cls: string }[] = [
  { value: 'cold_room',    label: 'Cold Room',    cls: 'bg-blue-100   text-blue-700'   },
  { value: 'dry_storage',  label: 'Dry Storage',  cls: 'bg-amber-100  text-amber-700'  },
  { value: 'vehicle',      label: 'Vehicle',      cls: 'bg-green-100  text-green-700'  },
  { value: 'other',        label: 'Other',        cls: 'bg-gray-100   text-gray-700'   },
]

function typeBadge(type: string) {
  return TYPE_OPTIONS.find(t => t.value === type)?.cls ?? 'bg-gray-100 text-gray-700'
}
function typeLabel(type: string) {
  return TYPE_OPTIONS.find(t => t.value === type)?.label ?? type
}

interface WHForm { name: string; type: WHType; capacity_kg: string }
const defaultForm: WHForm = { name: '', type: 'dry_storage', capacity_kg: '' }

export default function WarehousesPage() {
  const isAdmin = useIsAdmin()

  const [warehouses,  setWarehouses]  = useState<WarehouseType[]>([])
  const [loading,     setLoading]     = useState(true)
  const [showAdd,     setShowAdd]     = useState(false)
  const [form,        setForm]        = useState<WHForm>(defaultForm)
  const [saving,      setSaving]      = useState(false)
  const [editId,      setEditId]      = useState<string | null>(null)
  const [editForm,    setEditForm]    = useState<WHForm>(defaultForm)

  async function fetchWarehouses() {
    const h = await getAuthHeaders()
    const res = await fetch(`${BACKEND_URL}/api/warehouses/?include_inactive=true`, { headers: h })
    if (res.ok) setWarehouses(await res.json())
    setLoading(false)
  }

  useEffect(() => { fetchWarehouses() }, [])

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) { toast.error('Name is required'); return }
    setSaving(true)
    try {
      const h = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}/api/warehouses/`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...h },
        body: JSON.stringify({
          name:        form.name.trim(),
          type:        form.type,
          capacity_kg: form.capacity_kg ? parseFloat(form.capacity_kg) : null,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail ?? 'Failed to create warehouse')
      setWarehouses(prev => [...prev, data])
      setForm(defaultForm)
      setShowAdd(false)
      toast.success(`Warehouse "${data.name}" created`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed')
    } finally {
      setSaving(false)
    }
  }

  function startEdit(wh: WarehouseType) {
    setEditId(wh.id)
    setEditForm({ name: wh.name, type: wh.type, capacity_kg: wh.capacity_kg?.toString() ?? '' })
  }

  async function handleEdit(wh: WarehouseType) {
    if (!editForm.name.trim()) { toast.error('Name is required'); return }
    setSaving(true)
    try {
      const h = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}/api/warehouses/${wh.id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json', ...h },
        body: JSON.stringify({
          name:        editForm.name.trim(),
          type:        editForm.type,
          capacity_kg: editForm.capacity_kg ? parseFloat(editForm.capacity_kg) : null,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail ?? 'Failed to update')
      setWarehouses(prev => prev.map(w => w.id === wh.id ? data : w))
      setEditId(null)
      toast.success('Warehouse updated')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed')
    } finally {
      setSaving(false)
    }
  }

  async function handleToggleActive(wh: WarehouseType) {
    if (wh.is_active) {
      // Deactivate — backend will refuse if active batches exist
      const h = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}/api/warehouses/${wh.id}`, {
        method: 'DELETE',
        headers: h,
      })
      if (res.status === 409) {
        const data = await res.json()
        toast.error(data.detail ?? 'Cannot deactivate warehouse')
        return
      }
      if (!res.ok && res.status !== 204) {
        toast.error('Failed to deactivate warehouse')
        return
      }
      setWarehouses(prev => prev.map(w => w.id === wh.id ? { ...w, is_active: false } : w))
      toast.success(`"${wh.name}" deactivated`)
    } else {
      // Re-activate
      const h = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}/api/warehouses/${wh.id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json', ...h },
        body: JSON.stringify({ is_active: true }),
      })
      if (!res.ok) { toast.error('Failed to reactivate'); return }
      const data = await res.json()
      setWarehouses(prev => prev.map(w => w.id === wh.id ? data : w))
      toast.success(`"${wh.name}" reactivated`)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/settings" className="text-gray-400 hover:text-gray-700 transition-colors" aria-label="Back to settings">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1>Warehouses</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Manage storage locations for stock batches and transfers.
            </p>
          </div>
        </div>
        {isAdmin && (
          <button onClick={() => setShowAdd(true)} className="btn-primary flex items-center gap-2">
            <Plus className="h-4 w-4" />
            Add Warehouse
          </button>
        )}
      </div>

      {/* Add form */}
      {showAdd && (
        <div className="card p-5">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">New Warehouse</h2>
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="label">Name *</label>
              <input
                type="text"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                className="input-field"
                placeholder="e.g. Cold Room A"
                required
                autoFocus
              />
            </div>
            <div>
              <label className="label">Type</label>
              <select
                value={form.type}
                onChange={e => setForm(f => ({ ...f, type: e.target.value as WHType }))}
                className="input-field"
              >
                {TYPE_OPTIONS.map(t => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Capacity (kg) <span className="text-gray-400 font-normal">optional</span></label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.1"
                value={form.capacity_kg}
                onChange={e => setForm(f => ({ ...f, capacity_kg: e.target.value }))}
                className="input-field"
                placeholder="e.g. 5000"
              />
            </div>
            <div className="sm:col-span-3 flex gap-2 justify-end pt-1">
              <button type="button" onClick={() => { setShowAdd(false); setForm(defaultForm) }} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary flex items-center gap-2 min-w-[120px]">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {saving ? 'Saving…' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* List */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-sm text-gray-400">Loading…</div>
        ) : warehouses.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <Warehouse className="h-10 w-10 mx-auto text-gray-200" />
            <p className="text-sm text-gray-400">No warehouses yet.</p>
            <p className="text-xs text-gray-400">Add a warehouse to start assigning stock batches.</p>
          </div>
        ) : (
          <table className="min-w-full text-sm">
            <caption className="sr-only">Warehouse list</caption>
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['Name', 'Type', 'Capacity (kg)', 'Status', 'Actions'].map(h => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {warehouses.map(wh => (
                <tr key={wh.id} className={cn('hover:bg-gray-50', !wh.is_active && 'opacity-50')}>
                  <td className="px-4 py-3">
                    {editId === wh.id ? (
                      <input
                        type="text"
                        value={editForm.name}
                        onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                        className="input-field text-sm py-1"
                        autoFocus
                      />
                    ) : (
                      <span className="font-medium text-gray-900">{wh.name}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {editId === wh.id ? (
                      <select
                        value={editForm.type}
                        onChange={e => setEditForm(f => ({ ...f, type: e.target.value as WHType }))}
                        className="input-field text-sm py-1"
                      >
                        {TYPE_OPTIONS.map(t => (
                          <option key={t.value} value={t.value}>{t.label}</option>
                        ))}
                      </select>
                    ) : (
                      <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', typeBadge(wh.type))}>
                        {typeLabel(wh.type)}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-gray-600">
                    {editId === wh.id ? (
                      <input
                        type="number"
                        inputMode="decimal"
                        value={editForm.capacity_kg}
                        onChange={e => setEditForm(f => ({ ...f, capacity_kg: e.target.value }))}
                        className="input-field text-sm py-1 w-28"
                        placeholder="optional"
                      />
                    ) : (
                      wh.capacity_kg != null ? `${Number(wh.capacity_kg).toLocaleString()} kg` : '—'
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium',
                      wh.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
                    )}>
                      {wh.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {editId === wh.id ? (
                        <>
                          <button
                            onClick={() => handleEdit(wh)}
                            disabled={saving}
                            className="p-1.5 rounded-lg text-green-600 hover:bg-green-50"
                            aria-label="Save"
                          >
                            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                          </button>
                          <button
                            onClick={() => setEditId(null)}
                            className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100"
                            aria-label="Cancel edit"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </>
                      ) : isAdmin ? (
                        <>
                          <button
                            onClick={() => startEdit(wh)}
                            className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                            aria-label={`Edit ${wh.name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleToggleActive(wh)}
                            className={cn(
                              'text-xs px-2 py-1 rounded-lg font-medium transition-colors',
                              wh.is_active
                                ? 'text-red-600 hover:bg-red-50'
                                : 'text-green-600 hover:bg-green-50'
                            )}
                          >
                            {wh.is_active ? 'Deactivate' : 'Reactivate'}
                          </button>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
