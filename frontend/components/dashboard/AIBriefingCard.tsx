'use client'

import { useState } from 'react'
import { Sparkles, RefreshCw, Loader2 } from 'lucide-react'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'

export default function AIBriefingCard() {
  const [briefing, setBriefing] = useState<string | null>(null)
  const [loading,  setLoading]  = useState(false)
  const [fetched,  setFetched]  = useState(false)

  async function load() {
    if (loading) return
    setLoading(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/ai/briefing`, {
        headers: await getAuthHeaders(),
      })
      if (res.ok) {
        const data = await res.json()
        setBriefing(data.briefing)
      }
    } catch {
      setBriefing('Unable to generate briefing at this time.')
    } finally {
      setLoading(false)
      setFetched(true)
    }
  }

  return (
    <div className="card p-5 border-l-4 border-brand-400">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-brand-500" />
          <h3 className="text-sm font-semibold text-gray-900">AI Morning Briefing</h3>
          <span className="text-xs text-gray-400">· powered by Gemini</span>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="text-xs text-brand-600 hover:text-brand-700 flex items-center gap-1 disabled:opacity-50"
          aria-label={fetched ? 'Refresh briefing' : 'Generate briefing'}
        >
          {loading
            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
            : fetched
              ? <RefreshCw className="h-3.5 w-3.5" />
              : <Sparkles className="h-3.5 w-3.5" />}
          {loading ? 'Thinking…' : fetched ? 'Refresh' : 'Generate'}
        </button>
      </div>

      {briefing ? (
        <p className="text-sm text-brand-800 leading-relaxed">{briefing}</p>
      ) : (
        <p className="text-sm text-gray-400 italic">
          Click &ldquo;Generate&rdquo; to get today&apos;s most important action — cached for 4 hours.
        </p>
      )}
    </div>
  )
}
