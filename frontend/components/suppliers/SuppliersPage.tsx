'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Truck, Plus, Pencil, X, Check, Search, Loader2, ToggleLeft, ToggleRight, FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import type { Supplier } from '@/types/database'
import PaginationBar from '@/components/ui/PaginationBar'

// ── Types ──────────────────────────────────────────────────────────────────

type SupplierForm = {
  name:             string
  tin_number:       string
  brn_ssm:          string
  sst_registration: string
  phone:            string
  email:            string
  address:          string
  city:             string
  postcode:         string
  state:            string
  country:          string
}

const BLANK: SupplierForm = {
  name: '', tin_number: '', brn_ssm: '', sst_registration: '',
  phone: '', email: '', address: '', city: '', postcode: '', state: '', country: 'Malaysia',
}

const MY_STATES = [
  'Johor','Kedah','Kelantan','Kuala Lumpur','Labuan','Melaka','Negeri Sembilan',
  'Pahang','Penang','Perak','Perlis','Putrajaya','Sabah','Sarawak','Selangor','Terengganu',
]

// ── Component ──────────────────────────────────────────────────────────────

export default function SuppliersPage({
  initialSuppliers,
  page,
  pageSize,
  total,
}: {
  initialSuppliers: Supplier[]
  page:     number
  pageSize: number
  total:    number
}) {
  const supabase = createClient()

  const [suppliers, setSuppliers] = useState<Supplier[]>(initialSuppliers)
  const [search,   setSearch]    = useState('')
  const [showForm, setShowForm]  = useState(false)
  const [editId,   setEditId]    = useState<string | null>(null)
  const [form,     setForm]      = useState<SupplierForm>(BLANK)
  const [saving,   setSaving]    = useState(false)

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return suppliers.filter(s =>
      s.name.toLowerCase().includes(q) ||
      (s.phone ?? '').includes(q) ||
      (s.city ?? '').toLowerCase().includes(q),
    )
  }, [suppliers, search])

  function f(k: keyof SupplierForm) {
    return {
      value:    form[k],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setForm(prev => ({ ...prev, [k]: e.target.value })),
    }
  }

  function openCreate() { setEditId(null); setForm(BLANK); setShowForm(true) }
  function openEdit(s: Supplier) {
    setEditId(s.id)
    setForm({
      name:             s.name,
      tin_number:       s.tin_number ?? '',
      brn_ssm:          s.brn_ssm ?? '',
      sst_registration: s.sst_registration ?? '',
      phone:            s.phone ?? '',
      email:            s.email ?? '',
      address:          s.address ?? '',
      city:             s.city ?? '',
      postcode:         s.postcode ?? '',
      state:            s.state ?? '',
      country:          s.country,
    })
    setShowForm(true)
  }
  function closeForm() { setShowForm(false); setEditId(null) }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) { toast.error('Name is required'); return }

    setSaving(true)
    try {
      const payload = {
        name:             form.name.trim(),
        tin_number:       form.tin_number.trim() || null,
        brn_ssm:          form.brn_ssm.trim() || null,
        sst_registration: form.sst_registration.trim() || null,
        phone:            form.phone.trim() || null,
        email:            form.email.trim() || null,
        address:          form.address.trim() || null,
        city:             form.city.trim() || null,
        postcode:         form.postcode.trim() || null,
        state:            form.state || null,
        country:          form.country || 'Malaysia',
      }

      if (editId) {
        const { data, error } = await supabase.from('suppliers').update(payload).eq('id', editId).select().single()
        if (error) throw error
        setSuppliers(prev => prev.map(s => s.id === editId ? data as Supplier : s))
        toast.success('Supplier updated')
      } else {
        const { data, error } = await supabase.from('suppliers').insert({ ...payload, is_active: true }).select().single()
        if (error) throw error
        setSuppliers(prev => [...prev, data as Supplier].sort((a, b) => a.name.localeCompare(b.name)))
        toast.success('Supplier created')
      }
      closeForm()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save supplier')
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(s: Supplier) {
    const { error } = await supabase.from('suppliers').update({ is_active: !s.is_active }).eq('id', s.id)
    if (error) { toast.error(error.message); return }
    setSuppliers(prev => prev.map(x => x.id === s.id ? { ...x, is_active: !x.is_active } : x))
  }

  // ══════════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-50 p-3">
            <Truck className="h-6 w-6 text-brand-600" />
          </div>
          <div>
            <h1>Suppliers</h1>
            <p className="text-sm text-gray-500 mt-0.5">{suppliers.length} suppliers</p>
          </div>
        </div>
        <button onClick={openCreate} className="btn-primary">
          <Plus className="h-4 w-4" /> Add Supplier
        </button>
      </div>

      {/* Form */}
      {showForm && (
        <div className="card p-6 space-y-5 border-brand-200">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{editId ? 'Edit Supplier' : 'New Supplier'}</h2>
            <button onClick={closeForm}><X className="h-5 w-5 text-gray-400 hover:text-gray-600" /></button>
          </div>
          <form onSubmit={handleSave} className="space-y-4">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Identity</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-3">
                <label className="label">Supplier Name *</label>
                <input className="input-field" placeholder="Full legal or trading name" {...f('name')} />
              </div>
              <div>
                <label className="label">TIN Number</label>
                <input className="input-field font-mono" placeholder="e.g. C12345678000" {...f('tin_number')} />
              </div>
              <div>
                <label className="label">BRN / SSM</label>
                <input className="input-field font-mono" {...f('brn_ssm')} />
              </div>
              <div>
                <label className="label">SST Registration</label>
                <input className="input-field font-mono" {...f('sst_registration')} />
              </div>
              <div>
                <label className="label">Phone</label>
                <input className="input-field" type="tel" placeholder="+60 12-345 6789" {...f('phone')} />
              </div>
              <div className="md:col-span-2">
                <label className="label">Email</label>
                <input className="input-field" type="email" {...f('email')} />
              </div>
            </div>

            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide pt-2">Address</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-3">
                <label className="label">Street Address</label>
                <input className="input-field" {...f('address')} />
              </div>
              <div>
                <label className="label">City</label>
                <input className="input-field" {...f('city')} />
              </div>
              <div>
                <label className="label">Postcode</label>
                <input className="input-field font-mono" {...f('postcode')} />
              </div>
              <div>
                <label className="label">State</label>
                <select className="input-field" {...f('state')}>
                  <option value="">— Select —</option>
                  {MY_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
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

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
        <input className="input-field pl-9" placeholder="Search by name or city…"
          value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                <th className="text-left px-5 py-3">Supplier</th>
                <th className="text-left px-4 py-3">Contact</th>
                <th className="text-left px-4 py-3">TIN</th>
                <th className="text-left px-4 py-3">Location</th>
                <th className="text-center px-4 py-3">Active</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-16 text-gray-400">
                    {search ? 'No suppliers match your search' : 'No suppliers yet'}
                  </td>
                </tr>
              ) : filtered.map(s => (
                <tr key={s.id} className={cn('hover:bg-gray-50 transition-colors', !s.is_active && 'opacity-50')}>
                  <td className="px-5 py-3.5">
                    <p className="font-medium text-gray-900">{s.name}</p>
                    {s.brn_ssm && <p className="text-xs text-gray-400 font-mono">{s.brn_ssm}</p>}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-gray-600">
                    <p>{s.phone ?? '—'}</p>
                    <p className="text-gray-400">{s.email ?? ''}</p>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-gray-500">{s.tin_number ?? '—'}</td>
                  <td className="px-4 py-3.5 text-xs text-gray-500">
                    {[s.city, s.state].filter(Boolean).join(', ') || '—'}
                  </td>
                  <td className="px-4 py-3.5 text-center">
                    <button onClick={() => toggleActive(s)} className="text-gray-400 hover:text-gray-700 transition-colors">
                      {s.is_active
                        ? <ToggleRight className="h-5 w-5 text-brand-600" />
                        : <ToggleLeft  className="h-5 w-5" />
                      }
                    </button>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="flex items-center justify-end gap-3">
                      <Link
                        href={`/suppliers/${s.id}`}
                        className="text-gray-400 hover:text-brand-600 transition-colors"
                        title="View purchase statement"
                      >
                        <FileText className="h-4 w-4" />
                      </Link>
                      <button onClick={() => openEdit(s)} className="text-gray-400 hover:text-brand-600 transition-colors">
                        <Pencil className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PaginationBar page={page} pageSize={pageSize} total={total} />
      </div>
    </div>
  )
}
