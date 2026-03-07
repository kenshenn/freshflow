'use client'

import { useState } from 'react'
import { CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'

interface InitialConfig {
  configured:          boolean
  phone_number_id?:    string
  token_preview?:      string
  is_active?:          boolean
  business_account_id?: string
}

interface Props {
  initialConfig: InitialConfig | null
}

export default function WhatsAppConfigForm({ initialConfig }: Props) {
  const [accessToken,  setAccessToken]  = useState('')
  const [phoneId,      setPhoneId]      = useState('')
  const [saving,       setSaving]       = useState(false)
  const [testing,      setTesting]      = useState(false)
  const [testResult,   setTestResult]   = useState<{ ok: boolean; display_phone_number?: string; verified_name?: string; error?: string } | null>(null)

  async function handleTest() {
    if (!accessToken.trim() || !phoneId.trim()) {
      toast.error('Enter access token and phone number ID first')
      return
    }
    setTesting(true)
    setTestResult(null)
    try {
      const res = await fetch(`${BACKEND_URL}/api/whatsapp/test`, {
        method:  'POST',
        headers: { ...(await getAuthHeaders()), 'Content-Type': 'application/json' },
        body:    JSON.stringify({ access_token: accessToken, phone_number_id: phoneId }),
      })
      const data = await res.json()
      if (!res.ok) {
        setTestResult({ ok: false, error: data.detail ?? 'Test failed' })
      } else {
        setTestResult({ ok: true, ...data })
      }
    } catch {
      setTestResult({ ok: false, error: 'Connection error' })
    } finally {
      setTesting(false)
    }
  }

  async function handleSave() {
    if (!accessToken.trim() || !phoneId.trim()) {
      toast.error('Access token and phone number ID are required')
      return
    }
    setSaving(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/whatsapp/config`, {
        method:  'POST',
        headers: { ...(await getAuthHeaders()), 'Content-Type': 'application/json' },
        body:    JSON.stringify({ access_token: accessToken, phone_number_id: phoneId }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { detail?: string }).detail ?? 'Save failed')
      }
      toast.success('WhatsApp credentials saved')
      window.location.reload()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Current status */}
      <div className="card p-5">
        <h3 className="text-sm font-semibold text-gray-900 mb-3">Connection Status</h3>
        {initialConfig?.configured ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              <span className="text-sm font-medium text-green-700">Connected</span>
            </div>
            {initialConfig.phone_number_id && (
              <p className="text-xs text-gray-500">Phone ID: <span className="font-mono">{initialConfig.phone_number_id}</span></p>
            )}
            {initialConfig.token_preview && (
              <p className="text-xs text-gray-500">Token: <span className="font-mono">{initialConfig.token_preview}</span></p>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <span className="text-sm font-medium text-amber-700">Not configured</span>
          </div>
        )}
      </div>

      {/* Update credentials form */}
      <div className="card p-5 space-y-4">
        <h3 className="text-sm font-semibold text-gray-900">
          {initialConfig?.configured ? 'Update Credentials' : 'Set Up WhatsApp'}
        </h3>

        <div>
          <label className="label">Access Token</label>
          <input
            type="password"
            value={accessToken}
            onChange={e => setAccessToken(e.target.value)}
            className="input-field"
            placeholder="EAAxxxxxxx…"
            autoComplete="off"
          />
          <p className="text-xs text-gray-400 mt-1">From Meta Business → WhatsApp → API Setup</p>
        </div>

        <div>
          <label className="label">Phone Number ID</label>
          <input
            type="text"
            value={phoneId}
            onChange={e => setPhoneId(e.target.value)}
            className="input-field"
            placeholder="1234567890"
          />
          <p className="text-xs text-gray-400 mt-1">Numeric ID from WhatsApp Business API</p>
        </div>

        {/* Test result */}
        {testResult && (
          <div className={`rounded-lg border px-4 py-3 text-sm ${testResult.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
            {testResult.ok ? (
              <span>
                ✓ Connected — <strong>{testResult.verified_name}</strong> ({testResult.display_phone_number})
              </span>
            ) : (
              <span>✗ {testResult.error}</span>
            )}
          </div>
        )}

        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="btn-secondary"
          >
            {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {testing ? 'Testing…' : 'Test Connection'}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="btn-primary"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {saving ? 'Saving…' : 'Save Credentials'}
          </button>
        </div>
      </div>
    </div>
  )
}
