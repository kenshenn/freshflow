'use client'

/**
 * FreshFlow — Onboarding page
 *
 * Shown when an authenticated user has no organization yet.
 * Creates an org via POST /api/organizations, then redirects to /dashboard.
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Building2, Loader2 } from 'lucide-react'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'

const MY_STATES = [
  'Johor', 'Kedah', 'Kelantan', 'Melaka', 'Negeri Sembilan',
  'Pahang', 'Perak', 'Perlis', 'Pulau Pinang', 'Sabah',
  'Sarawak', 'Selangor', 'Terengganu',
  'Kuala Lumpur', 'Labuan', 'Putrajaya',
]

export default function OnboardingPage() {
  const router = useRouter()

  const [form, setForm] = useState({
    name:      '',
    msic_code: '46310',
    tin_number: '',
    brn_ssm:   '',
    sst_reg:   '',
    phone:     '',
    email:     '',
    address:   '',
    city:      '',
    postcode:  '',
    state:     'Selangor',
    country:   'MY',
  })
  const [saving, setSaving] = useState(false)

  function set(field: keyof typeof form, val: string) {
    setForm(prev => ({ ...prev, [field]: val }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) {
      toast.error('Business name is required')
      return
    }

    setSaving(true)
    try {
      const headers = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}/api/organizations`, {
        method:  'POST',
        headers,
        body: JSON.stringify({
          name:       form.name.trim(),
          msic_code:  form.msic_code || '46310',
          tin_number: form.tin_number || null,
          brn_ssm:    form.brn_ssm   || null,
          sst_reg:    form.sst_reg   || null,
          phone:      form.phone     || null,
          email:      form.email     || null,
          address:    form.address   || null,
          city:       form.city      || null,
          postcode:   form.postcode  || null,
          state:      form.state     || null,
          country:    form.country,
        }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { detail?: string }).detail ?? 'Failed to create organization')
      }

      toast.success('Organization created!')
      router.push('/dashboard')
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="card p-8">
      <div className="flex items-center gap-3 mb-6">
        <div className="rounded-xl bg-brand-100 p-2.5">
          <Building2 className="h-6 w-6 text-brand-600" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Set up your business</h1>
          <p className="text-sm text-gray-500">You can update these details later in Settings.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">

        {/* Business name */}
        <div>
          <label className="label">
            Business Name <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={form.name}
            onChange={e => set('name', e.target.value)}
            className="input-field"
            placeholder="e.g. Ahmad Fresh Produce Sdn Bhd"
            required
          />
        </div>

        {/* MSIC + Country row */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">MSIC Code</label>
            <input
              type="text"
              value={form.msic_code}
              onChange={e => set('msic_code', e.target.value)}
              className="input-field font-mono"
              placeholder="46310"
              maxLength={5}
            />
            <p className="text-xs text-gray-400 mt-1">46310 = Wholesale of fruit & veg</p>
          </div>
          <div>
            <label className="label">Country</label>
            <input
              type="text"
              value={form.country}
              onChange={e => set('country', e.target.value)}
              className="input-field"
              placeholder="MY"
              maxLength={2}
            />
          </div>
        </div>

        {/* Tax IDs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="label">TIN Number</label>
            <input
              type="text"
              value={form.tin_number}
              onChange={e => set('tin_number', e.target.value)}
              className="input-field font-mono"
              placeholder="C1234567890"
            />
          </div>
          <div>
            <label className="label">BRN / SSM</label>
            <input
              type="text"
              value={form.brn_ssm}
              onChange={e => set('brn_ssm', e.target.value)}
              className="input-field font-mono"
              placeholder="202300012345"
            />
          </div>
          <div>
            <label className="label">SST Registration</label>
            <input
              type="text"
              value={form.sst_reg}
              onChange={e => set('sst_reg', e.target.value)}
              className="input-field font-mono"
              placeholder="W10-1234-12345678"
            />
          </div>
        </div>

        {/* Contact */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">Phone</label>
            <input
              type="tel"
              value={form.phone}
              onChange={e => set('phone', e.target.value)}
              className="input-field"
              placeholder="+60123456789"
            />
          </div>
          <div>
            <label className="label">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={e => set('email', e.target.value)}
              className="input-field"
              placeholder="billing@company.my"
            />
          </div>
        </div>

        {/* Address */}
        <div>
          <label className="label">Address</label>
          <input
            type="text"
            value={form.address}
            onChange={e => set('address', e.target.value)}
            className="input-field"
            placeholder="No. 1, Jalan Pasar Besar"
          />
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="label">Postcode</label>
            <input
              type="text"
              value={form.postcode}
              onChange={e => set('postcode', e.target.value)}
              className="input-field"
              placeholder="40150"
              maxLength={5}
            />
          </div>
          <div>
            <label className="label">City</label>
            <input
              type="text"
              value={form.city}
              onChange={e => set('city', e.target.value)}
              className="input-field"
              placeholder="Shah Alam"
            />
          </div>
          <div>
            <label className="label">State</label>
            <select
              value={form.state}
              onChange={e => set('state', e.target.value)}
              className="input-field"
            >
              {MY_STATES.map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="btn-primary w-full mt-2"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {saving ? 'Creating…' : 'Create Organization'}
        </button>
      </form>
    </div>
  )
}
