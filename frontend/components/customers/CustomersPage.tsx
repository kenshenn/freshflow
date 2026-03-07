'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Users, Plus, Pencil, X, Check, Search, Loader2, ToggleLeft, ToggleRight, FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn, formatCurrency } from '@/lib/utils'
import type { Customer } from '@/types/database'
import { useIsAdmin } from '@/hooks/useOrgRole'
import PaginationBar from '@/components/ui/PaginationBar'

// ── Types ──────────────────────────────────────────────────────────────────

type CustomerForm = {
  customer_code:    string
  name:             string
  tin_number:       string
  brn_ssm:          string
  sst_registration: string
  phone:            string
  email:            string
  billing_address:  string
  billing_city:     string
  billing_postcode: string
  billing_state:    string
  billing_country:  string
  payment_terms_days: string
  credit_limit:     string
}

const BLANK: CustomerForm = {
  customer_code: '', name: '', tin_number: '', brn_ssm: '', sst_registration: '',
  phone: '', email: '', billing_address: '', billing_city: '', billing_postcode: '',
  billing_state: '', billing_country: 'Malaysia', payment_terms_days: '30', credit_limit: '0',
}

const MY_STATES = [
  'Johor','Kedah','Kelantan','Kuala Lumpur','Labuan','Melaka','Negeri Sembilan',
  'Pahang','Penang','Perak','Perlis','Putrajaya','Sabah','Sarawak','Selangor','Terengganu',
]

// ── Component ──────────────────────────────────────────────────────────────

export default function CustomersPage({
  initialCustomers,
  page,
  pageSize,
  total,
}: {
  initialCustomers: Customer[]
  page:     number
  pageSize: number
  total:    number
}) {
  const supabase  = createClient()
  const isAdmin   = useIsAdmin()

  const [customers, setCustomers] = useState<Customer[]>(initialCustomers)
  const [search,    setSearch]    = useState('')
  const [showForm,  setShowForm]  = useState(false)
  const [editId,    setEditId]    = useState<string | null>(null)
  const [form,      setForm]      = useState<CustomerForm>(BLANK)
  const [saving,    setSaving]    = useState(false)

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return customers.filter(c =>
      c.name.toLowerCase().includes(q) ||
      (c.customer_code ?? '').toLowerCase().includes(q) ||
      (c.phone ?? '').includes(q) ||
      (c.email ?? '').toLowerCase().includes(q),
    )
  }, [customers, search])

  function f(k: keyof CustomerForm) {
    return {
      value:    form[k],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
        setForm(prev => ({ ...prev, [k]: e.target.value })),
    }
  }

  function openCreate() { setEditId(null); setForm(BLANK); setShowForm(true) }
  function openEdit(c: Customer) {
    setEditId(c.id)
    setForm({
      customer_code:    c.customer_code ?? '',
      name:             c.name,
      tin_number:       c.tin_number ?? '',
      brn_ssm:          c.brn_ssm ?? '',
      sst_registration: c.sst_registration ?? '',
      phone:            c.phone ?? '',
      email:            c.email ?? '',
      billing_address:  c.billing_address ?? '',
      billing_city:     c.billing_city ?? '',
      billing_postcode: c.billing_postcode ?? '',
      billing_state:    c.billing_state ?? '',
      billing_country:  c.billing_country,
      payment_terms_days: String(c.payment_terms_days),
      credit_limit:     String(c.credit_limit),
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
        customer_code:    form.customer_code.trim() || null,
        name:             form.name.trim(),
        tin_number:       form.tin_number.trim() || null,
        brn_ssm:          form.brn_ssm.trim() || null,
        sst_registration: form.sst_registration.trim() || null,
        phone:            form.phone.trim() || null,
        email:            form.email.trim() || null,
        billing_address:  form.billing_address.trim() || null,
        billing_city:     form.billing_city.trim() || null,
        billing_postcode: form.billing_postcode.trim() || null,
        billing_state:    form.billing_state || null,
        billing_country:  form.billing_country || 'Malaysia',
        payment_terms_days: parseInt(form.payment_terms_days) || 30,
        credit_limit:     parseFloat(form.credit_limit) || 0,
      }

      if (editId) {
        const { data, error } = await supabase.from('customers').update(payload).eq('id', editId).select().single()
        if (error) throw error
        setCustomers(prev => prev.map(c => c.id === editId ? data as Customer : c))
        toast.success('Customer updated')
      } else {
        const { data, error } = await supabase.from('customers').insert({ ...payload, is_active: true }).select().single()
        if (error) throw error
        setCustomers(prev => [...prev, data as Customer].sort((a, b) => a.name.localeCompare(b.name)))
        toast.success('Customer created')
      }
      closeForm()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save customer')
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(c: Customer) {
    const { error } = await supabase.from('customers').update({ is_active: !c.is_active }).eq('id', c.id)
    if (error) { toast.error(error.message); return }
    setCustomers(prev => prev.map(x => x.id === c.id ? { ...x, is_active: !x.is_active } : x))
  }

  // ══════════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-50 p-3">
            <Users className="h-6 w-6 text-brand-600" />
          </div>
          <div>
            <h1>Customers</h1>
            <p className="text-sm text-gray-500 mt-0.5">{customers.length} customers</p>
          </div>
        </div>
        {isAdmin && (
          <button onClick={openCreate} className="btn-primary">
            <Plus className="h-4 w-4" /> Add Customer
          </button>
        )}
      </div>

      {/* Form */}
      {showForm && (
        <div className="card p-6 space-y-5 border-brand-200">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{editId ? 'Edit Customer' : 'New Customer'}</h2>
            <button onClick={closeForm}><X className="h-5 w-5 text-gray-400 hover:text-gray-600" /></button>
          </div>
          <form onSubmit={handleSave} className="space-y-4">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Identity</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="label">Customer Code</label>
                <input className="input-field font-mono" placeholder="e.g. CUST-001" {...f('customer_code')} />
              </div>
              <div className="md:col-span-2">
                <label className="label">Business Name *</label>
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

            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide pt-2">Billing Address</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-3">
                <label className="label">Address</label>
                <input className="input-field" {...f('billing_address')} />
              </div>
              <div>
                <label className="label">City</label>
                <input className="input-field" {...f('billing_city')} />
              </div>
              <div>
                <label className="label">Postcode</label>
                <input className="input-field font-mono" {...f('billing_postcode')} />
              </div>
              <div>
                <label className="label">State</label>
                <select className="input-field" {...f('billing_state')}>
                  <option value="">— Select —</option>
                  {MY_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide pt-2">Credit Terms</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="label">Payment Terms (days)</label>
                <input type="number" min="0" className="input-field" {...f('payment_terms_days')} />
              </div>
              <div>
                <label className="label">Credit Limit (MYR)</label>
                <input type="number" step="0.01" min="0" className="input-field" {...f('credit_limit')} />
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
        <input className="input-field pl-9" placeholder="Search by name, code or phone…"
          value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                <th className="text-left px-5 py-3">Customer</th>
                <th className="text-left px-4 py-3">Contact</th>
                <th className="text-left px-4 py-3">TIN</th>
                <th className="text-right px-4 py-3">Credit Limit</th>
                <th className="text-center px-4 py-3">Terms</th>
                <th className="text-center px-4 py-3">Active</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-16 text-gray-400">
                    {search ? 'No customers match your search' : 'No customers yet'}
                  </td>
                </tr>
              ) : filtered.map(c => (
                <tr key={c.id} className={cn('hover:bg-gray-50 transition-colors', !c.is_active && 'opacity-50')}>
                  <td className="px-5 py-3.5">
                    <p className="font-medium text-gray-900">{c.name}</p>
                    <p className="text-xs text-gray-400 font-mono">{c.customer_code ?? '—'}</p>
                  </td>
                  <td className="px-4 py-3.5 text-gray-600 text-xs">
                    <p>{c.phone ?? '—'}</p>
                    <p className="text-gray-400">{c.email ?? ''}</p>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-gray-500">{c.tin_number ?? '—'}</td>
                  <td className="px-4 py-3.5 text-right tabular-nums">{formatCurrency(c.credit_limit)}</td>
                  <td className="px-4 py-3.5 text-center text-xs text-gray-500">{c.payment_terms_days}d</td>
                  <td className="px-4 py-3.5 text-center">
                    {isAdmin ? (
                      <button onClick={() => toggleActive(c)} className="text-gray-400 hover:text-gray-700 transition-colors">
                        {c.is_active
                          ? <ToggleRight className="h-5 w-5 text-brand-600" />
                          : <ToggleLeft  className="h-5 w-5" />
                        }
                      </button>
                    ) : (
                      <span className={cn('text-xs', c.is_active ? 'text-green-600' : 'text-gray-400')}>
                        {c.is_active ? 'Active' : 'Inactive'}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="flex items-center justify-end gap-3">
                      <Link
                        href={`/customers/${c.id}`}
                        className="text-gray-400 hover:text-brand-600 transition-colors"
                        title="View statement"
                      >
                        <FileText className="h-4 w-4" />
                      </Link>
                      {isAdmin && (
                        <button onClick={() => openEdit(c)} className="text-gray-400 hover:text-brand-600 transition-colors">
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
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
