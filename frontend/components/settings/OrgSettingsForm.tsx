'use client'

/**
 * FreshFlow — Organization Settings Form
 * Lets owners / admins update their org profile.
 * PATCH /api/organizations/me
 */

import { useState } from 'react'
import { toast } from 'sonner'
import { Save, Loader2, Building2, BadgeCheck, CheckCircle2, XCircle } from 'lucide-react'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'
import type { Organization } from '@/types/database'

const MY_STATES = [
  'Johor', 'Kedah', 'Kelantan', 'Melaka', 'Negeri Sembilan',
  'Pahang', 'Perak', 'Perlis', 'Pulau Pinang', 'Sabah',
  'Sarawak', 'Selangor', 'Terengganu',
  'Kuala Lumpur', 'Labuan', 'Putrajaya',
]

const PLAN_BADGE: Record<string, string> = {
  starter:    'bg-gray-100 text-gray-600',
  pro:        'bg-brand-100 text-brand-700',
  enterprise: 'bg-purple-100 text-purple-700',
}

interface Props {
  org: Organization
}

type FormState = {
  name:       string
  msic_code:  string
  tin_number: string
  brn_ssm:    string
  sst_reg:    string
  phone:      string
  email:      string
  address:    string
  city:       string
  postcode:   string
  state:      string
}

export default function OrgSettingsForm({ org }: Props) {
  const [form, setForm] = useState<FormState>({
    name:       org.name       ?? '',
    msic_code:  org.msic_code  ?? '46310',
    tin_number: org.tin_number ?? '',
    brn_ssm:    org.brn_ssm   ?? '',
    sst_reg:    org.sst_reg   ?? '',
    phone:      org.phone      ?? '',
    email:      org.email      ?? '',
    address:    org.address    ?? '',
    city:       org.city       ?? '',
    postcode:   org.postcode   ?? '',
    state:      org.state      ?? 'Selangor',
  })
  const [saving, setSaving] = useState(false)

  function set(field: keyof FormState, val: string) {
    setForm(prev => ({ ...prev, [field]: val }))
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) {
      toast.error('Business name is required')
      return
    }

    setSaving(true)
    try {
      const headers = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}/api/organizations/me`, {
        method:  'PATCH',
        headers,
        body: JSON.stringify({
          name:       form.name.trim()      || undefined,
          msic_code:  form.msic_code.trim() || undefined,
          tin_number: form.tin_number.trim() || undefined,
          brn_ssm:    form.brn_ssm.trim()   || undefined,
          sst_reg:    form.sst_reg.trim()   || undefined,
          phone:      form.phone.trim()     || undefined,
          email:      form.email.trim()     || undefined,
          address:    form.address.trim()   || undefined,
          city:       form.city.trim()      || undefined,
          postcode:   form.postcode.trim()  || undefined,
          state:      form.state            || undefined,
        }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { detail?: string }).detail ?? 'Save failed')
      }

      toast.success('Settings saved')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save settings')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">

      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-gray-100 p-2.5">
          <Building2 className="h-6 w-6 text-gray-600" />
        </div>
        <div>
          <h1>Organization Settings</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Update your business profile, tax IDs, and contact details.
          </p>
        </div>
      </div>

      {/* Read-only info card */}
      <div className="card p-4 flex flex-wrap gap-4 text-sm">
        <div>
          <p className="text-xs text-gray-400 mb-0.5">Slug</p>
          <p className="font-mono text-gray-700">{org.slug}</p>
        </div>
        <div>
          <p className="text-xs text-gray-400 mb-0.5">Country</p>
          <p className="font-mono text-gray-700">{org.country}</p>
        </div>
        <div>
          <p className="text-xs text-gray-400 mb-0.5">Plan</p>
          <span className={`badge ${PLAN_BADGE[org.plan] ?? PLAN_BADGE.starter}`}>
            <BadgeCheck className="h-3 w-3 inline mr-1" />
            {org.plan}
          </span>
        </div>
        <div>
          <p className="text-xs text-gray-400 mb-0.5">Member since</p>
          <p className="text-gray-700">
            {new Date(org.created_at).toLocaleDateString('en-MY', { year: 'numeric', month: 'short', day: 'numeric' })}
          </p>
        </div>
      </div>

      {/* LHDN e-Invoice Readiness Checklist */}
      {(() => {
        const requiredFields = [
          { key: 'tin_number' as const, label: 'TIN Number' },
          { key: 'brn_ssm'   as const, label: 'BRN / SSM Registration' },
          { key: 'msic_code' as const, label: 'MSIC Code' },
        ]
        const recommendedFields = [
          { key: 'address'  as const, label: 'Business Address' },
          { key: 'city'     as const, label: 'City' },
          { key: 'postcode' as const, label: 'Postcode' },
          { key: 'state'    as const, label: 'State' },
          { key: 'sst_reg'  as const, label: 'SST Registration' },
        ]
        const reqComplete = requiredFields.filter(f => !!form[f.key]).length
        const badgeColor = reqComplete === requiredFields.length
          ? 'bg-green-100 text-green-700'
          : reqComplete > 0
          ? 'bg-amber-100 text-amber-700'
          : 'bg-red-100 text-red-700'

        return (
          <div className="card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
                LHDN e-Invoice Readiness
              </h2>
              <span className={`badge ${badgeColor}`}>
                {reqComplete} / {requiredFields.length} required complete
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">Required</p>
              {requiredFields.map(f => (
                <div key={f.key} className="flex items-center gap-3">
                  {form[f.key]
                    ? <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                    : <XCircle     className="h-4 w-4 text-red-400 shrink-0" />}
                  <span className="text-sm text-gray-700">{f.label}</span>
                  <span className="text-xs text-gray-400 ml-auto truncate max-w-xs">
                    {form[f.key] || 'Missing'}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-gray-500 uppercase tracking-wide">Recommended</p>
              {recommendedFields.map(f => (
                <div key={f.key} className="flex items-center gap-3">
                  {form[f.key]
                    ? <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                    : <XCircle     className="h-4 w-4 text-gray-300 shrink-0" />}
                  <span className="text-sm text-gray-600">{f.label}</span>
                  <span className="text-xs text-gray-400 ml-auto truncate max-w-xs">
                    {form[f.key] || '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )
      })()}

      <form onSubmit={handleSave} className="space-y-6">

        {/* Business identity */}
        <section className="card p-6 space-y-4">
          <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Business Identity</h2>

          <div>
            <label className="label">Business Name <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={form.name}
              onChange={e => set('name', e.target.value)}
              className="input-field"
              placeholder="e.g. Ahmad Fresh Produce Sdn Bhd"
              required
            />
          </div>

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
              <p className="text-xs text-gray-400 mt-1">46310 = Wholesale of fruit &amp; veg</p>
            </div>
          </div>
        </section>

        {/* Tax IDs */}
        <section className="card p-6 space-y-4">
          <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Tax &amp; Registration</h2>
          <p className="text-xs text-gray-500">Required for LHDN MyInvois e-invoice submission.</p>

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
        </section>

        {/* Contact */}
        <section className="card p-6 space-y-4">
          <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Contact</h2>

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
        </section>

        {/* Save */}
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>

      </form>
    </div>
  )
}
