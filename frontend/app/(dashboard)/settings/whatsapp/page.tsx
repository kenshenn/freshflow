import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, MessageCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import WhatsAppConfigForm from '@/components/settings/WhatsAppConfigForm'

export const metadata: Metadata = { title: 'WhatsApp Business — FreshFlow' }

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

export default async function WhatsAppSettingsPage() {
  const supabase = await createClient()
  const { data: { session } } = await supabase.auth.getSession()
  const headers = { Authorization: `Bearer ${session?.access_token ?? ''}` }

  let config = null
  try {
    const res = await fetch(`${BASE}/api/whatsapp/config`, { headers, cache: 'no-store' })
    if (res.ok) config = await res.json()
  } catch { /* backend unreachable */ }

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link href="/settings" className="text-gray-400 hover:text-gray-700 transition-colors">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="flex items-center gap-2">
          <MessageCircle className="h-6 w-6 text-green-600" />
          <div>
            <h1>WhatsApp Business</h1>
            <p className="text-sm text-gray-500 mt-0.5">Send invoices and payment reminders via WhatsApp</p>
          </div>
        </div>
      </div>

      <WhatsAppConfigForm initialConfig={config} />

      {/* Setup guide */}
      <div className="card p-5 space-y-4">
        <h3 className="text-sm font-semibold text-gray-900">Setup Guide</h3>

        <div>
          <p className="text-sm font-medium text-gray-700 mb-2">1. Required message templates (pre-approve in Meta Business Manager):</p>
          <div className="space-y-3">
            <div className="rounded-lg bg-gray-50 border border-gray-200 px-4 py-3">
              <p className="text-xs font-mono font-semibold text-brand-700">invoice_notification</p>
              <ol className="mt-1.5 space-y-0.5 text-xs text-gray-600 list-decimal list-inside">
                <li>Customer name</li>
                <li>Invoice number</li>
                <li>Invoice amount (e.g. &quot;MYR 1,250.00&quot;)</li>
                <li>Due date</li>
              </ol>
            </div>
            <div className="rounded-lg bg-gray-50 border border-gray-200 px-4 py-3">
              <p className="text-xs font-mono font-semibold text-brand-700">payment_reminder</p>
              <ol className="mt-1.5 space-y-0.5 text-xs text-gray-600 list-decimal list-inside">
                <li>Customer name</li>
                <li>Invoice number</li>
                <li>Outstanding amount</li>
                <li>Days overdue (number)</li>
              </ol>
            </div>
          </div>
        </div>

        <div>
          <p className="text-sm font-medium text-gray-700 mb-1">2. Where to find your credentials:</p>
          <ul className="text-xs text-gray-600 space-y-1 list-disc list-inside">
            <li>Log in to <strong>developers.facebook.com</strong></li>
            <li>Navigate to your app → WhatsApp → API Setup</li>
            <li>Copy the <strong>Temporary access token</strong> (or create a permanent system user token)</li>
            <li>Copy the <strong>Phone number ID</strong> (numeric, e.g. 123456789012345)</li>
          </ul>
        </div>

        <a
          href="https://developers.facebook.com/docs/whatsapp/business-management-api/get-started"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-brand-600 hover:underline"
        >
          Set up templates in Meta Business Manager →
        </a>
      </div>
    </div>
  )
}
