'use client'

import { useState } from 'react'
import { Link2 } from 'lucide-react'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'

interface Props {
  customerId: string
}

export default function PortalLinkButton({ customerId }: Props) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'copied' | 'error'>('idle')

  async function handleGenerate() {
    setStatus('loading')
    try {
      const res = await fetch(`${BACKEND_URL}/api/portal/generate-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({ customer_id: customerId, days_valid: 30 }),
      })
      if (!res.ok) throw new Error('Failed')
      const { token } = await res.json()
      const url = `${window.location.origin}/portal/${token}`
      await navigator.clipboard.writeText(url)
      setStatus('copied')
      setTimeout(() => setStatus('idle'), 3000)
    } catch {
      setStatus('error')
      setTimeout(() => setStatus('idle'), 3000)
    }
  }

  return (
    <button
      onClick={handleGenerate}
      disabled={status === 'loading'}
      className="btn-secondary flex items-center gap-2"
    >
      <Link2 className="h-4 w-4" />
      {status === 'loading' ? 'Generating…'
       : status === 'copied' ? 'Link Copied!'
       : status === 'error'  ? 'Failed — retry'
       : 'Share Portal Link'}
    </button>
  )
}
