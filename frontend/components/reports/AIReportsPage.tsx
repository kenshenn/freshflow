'use client'

/**
 * FreshFlow — AI Reports Page
 * Three-tab interface for Gemini-powered inventory insights:
 *   Day-End Report | Anomaly Detection | Restock Planner
 */

import { useState } from 'react'
import Link from 'next/link'
import {
  Brain, AlertTriangle, Package, FileText,
  Loader2, CheckCircle2, ChevronDown, ChevronUp,
  Sparkles, ShoppingCart,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import type { AIInsight, InsightType } from '@/types/database'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'

// ── Types ─────────────────────────────────────────────────────────

interface AnomalyItem {
  severity: 'info' | 'warning' | 'critical'
  batch_id: string | null
  description: string
  recommendation: string
}

interface RestockItem {
  product_id: string
  product_name: string
  current_qty: number
  recommended_order_qty: number
  urgency: 'high' | 'medium' | 'low'
  reasoning: string
}

type GenerateResult =
  | { type: 'day_end_report'; report: string }
  | { type: 'anomaly'; count: number; anomalies: AnomalyItem[] }
  | { type: 'restock'; count: number; insights: RestockItem[] }

// ── Constants ─────────────────────────────────────────────────────

const TABS = [
  {
    id: 'day_end_report' as InsightType,
    label: 'Day-End Report',
    icon: FileText,
    endpoint: '/api/ai/day-end-report',
    description: 'Generate a concise executive summary of today\'s revenue, LHDN compliance, and spoilage risk.',
    buttonLabel: 'Generate Report',
  },
  {
    id: 'anomaly' as InsightType,
    label: 'Anomaly Detection',
    icon: AlertTriangle,
    endpoint: '/api/ai/anomalies',
    description: 'Scan today\'s inventory movement logs for unusual patterns, potential data errors, or theft signals.',
    buttonLabel: 'Run Anomaly Scan',
  },
  {
    id: 'restock' as InsightType,
    label: 'Restock Planner',
    icon: Package,
    endpoint: '/api/ai/restock',
    description: 'AI-recommended purchase quantities based on current stock levels, minimum alerts, and expiry velocity.',
    buttonLabel: 'Generate Restock Plan',
  },
] as const

const SEVERITY_BADGE: Record<string, string> = {
  info: 'bg-blue-100 text-blue-700',
  warning: 'bg-amber-100 text-amber-700',
  critical: 'bg-red-100 text-red-700',
}

const URGENCY_BADGE: Record<string, string> = {
  high: 'bg-red-100 text-red-700',
  medium: 'bg-amber-100 text-amber-700',
  low: 'bg-green-100 text-green-700',
}

// ── Helpers ───────────────────────────────────────────────────────

function formatTs(iso: string) {
  return new Intl.DateTimeFormat('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

function insightPreview(insight: AIInsight): string {
  if (insight.insight_type === 'day_end_report') {
    return insight.ai_response.slice(0, 140) + (insight.ai_response.length > 140 ? '…' : '')
  }
  try {
    const obj = JSON.parse(insight.ai_response)
    return obj.description ?? obj.product_name ?? insight.ai_response.slice(0, 140)
  } catch {
    return insight.ai_response.slice(0, 140)
  }
}

// ── Sub-components ────────────────────────────────────────────────

function DayEndResult({ report }: { report: string }) {
  return (
    <div className="card p-6 border-l-4 border-purple-400">
      <div className="flex items-center gap-2 mb-3">
        <Sparkles className="h-4 w-4 text-purple-600" />
        <span className="text-sm font-semibold text-purple-700">Day-End Report</span>
        <span className="badge bg-blue-100 text-blue-700 text-xs">info</span>
      </div>
      <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-line">{report}</p>
    </div>
  )
}

function AnomalyResults({ anomalies }: { anomalies: AnomalyItem[] }) {
  if (anomalies.length === 0) {
    return (
      <div className="card p-6 flex flex-col items-center justify-center gap-2 text-gray-400">
        <CheckCircle2 className="h-8 w-8 text-green-400" />
        <p className="text-sm font-medium text-green-700">No anomalies detected — all clear!</p>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {anomalies.map((a, i) => (
        <div key={i} className="card p-4 border-l-4 border-amber-400">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900">{a.description}</p>
              <p className="text-xs text-gray-500 mt-1">{a.recommendation}</p>
            </div>
            <span className={cn('badge text-xs shrink-0', SEVERITY_BADGE[a.severity] ?? SEVERITY_BADGE.info)}>
              {a.severity}
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}

function RestockResults({ items }: { items: RestockItem[] }) {
  if (items.length === 0) {
    return (
      <div className="card p-6 flex flex-col items-center gap-2 text-gray-400">
        <CheckCircle2 className="h-8 w-8 text-green-400" />
        <p className="text-sm font-medium text-green-700">All stock levels look healthy.</p>
      </div>
    )
  }
  return (
    <div className="card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 border-b border-gray-100">
          <tr>
            <th className="text-left px-4 py-3 font-medium text-gray-600">Product</th>
            <th className="text-right px-4 py-3 font-medium text-gray-600">Current Qty</th>
            <th className="text-right px-4 py-3 font-medium text-gray-600">Order Qty</th>
            <th className="text-center px-4 py-3 font-medium text-gray-600">Urgency</th>
            <th className="text-left px-4 py-3 font-medium text-gray-600">Reasoning</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {items.map((item, i) => (
            <tr key={i} className="hover:bg-gray-50">
              <td className="px-4 py-3 font-medium text-gray-900">{item.product_name}</td>
              <td className="px-4 py-3 text-right tabular-nums text-gray-700">{item.current_qty}</td>
              <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-900">{item.recommended_order_qty}</td>
              <td className="px-4 py-3 text-center">
                <span className={cn('badge text-xs', URGENCY_BADGE[item.urgency] ?? URGENCY_BADGE.low)}>
                  {item.urgency}
                </span>
              </td>
              <td className="px-4 py-3 text-gray-500 text-xs">{item.reasoning}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ResultDisplay({ result }: { result: GenerateResult }) {
  if (result.type === 'day_end_report') return <DayEndResult report={result.report} />
  if (result.type === 'anomaly') return <AnomalyResults anomalies={result.anomalies} />
  return <RestockResults items={result.insights} />
}

// ── History Section ───────────────────────────────────────────────

function HistorySection({
  insights,
  onMarkActioned,
}: {
  insights: AIInsight[]
  onMarkActioned: (id: string) => void
}) {
  const [expanded, setExpanded] = useState(false)

  if (insights.length === 0) {
    return (
      <p className="text-sm text-gray-400 text-center py-4">
        No history yet — generate your first insight above.
      </p>
    )
  }

  const visible = expanded ? insights : insights.slice(0, 5)

  return (
    <div className="space-y-2">
      {visible.map(insight => (
        <div
          key={insight.id}
          className={cn(
            'flex items-start gap-3 rounded-lg border px-4 py-3 transition-opacity',
            insight.is_actioned ? 'border-gray-100 bg-gray-50 opacity-60' : 'border-gray-200 bg-white',
          )}
        >
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-0.5">
              <span className={cn('badge text-xs', SEVERITY_BADGE[insight.severity] ?? SEVERITY_BADGE.info)}>
                {insight.severity}
              </span>
              <span className="text-xs text-gray-400">{formatTs(insight.created_at)}</span>
              {insight.is_actioned && (
                <span className="flex items-center gap-1 text-xs text-green-600">
                  <CheckCircle2 className="h-3 w-3" /> Actioned
                </span>
              )}
            </div>
            <p className={cn('text-sm text-gray-700', insight.is_actioned && 'line-through text-gray-400')}>
              {insightPreview(insight)}
            </p>
          </div>
          {!insight.is_actioned && (
            <button
              onClick={() => onMarkActioned(insight.id)}
              className="shrink-0 text-xs text-gray-500 hover:text-green-600 border border-gray-200 rounded px-2 py-1 hover:border-green-300 transition-colors"
            >
              Mark done
            </button>
          )}
        </div>
      ))}

      {insights.length > 5 && (
        <button
          onClick={() => setExpanded(e => !e)}
          className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 mx-auto"
        >
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          {expanded ? 'Show less' : `Show ${insights.length - 5} more`}
        </button>
      )}
    </div>
  )
}

// ── Main Component ────────────────────────────────────────────────

interface Props {
  initialInsights: AIInsight[]
}

export default function AIReportsPage({ initialInsights }: Props) {
  const [activeTab, setActiveTab] = useState<InsightType>('day_end_report')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<GenerateResult | null>(null)
  const [resultTs, setResultTs] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [insights, setInsights] = useState<AIInsight[]>(initialInsights)
  const [creatingPOs, setCreatingPOs] = useState(false)

  const tab = TABS.find(t => t.id === activeTab)!

  async function generate() {
    setLoading(true)
    setResult(null)
    setError(null)

    try {
      const authHeaders = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}${tab.endpoint}`, { method: 'POST', headers: authHeaders })
      if (!res.ok) throw new Error(`Backend error: ${res.status}`)
      const json = await res.json()

      // Shape the result for display
      if (activeTab === 'day_end_report') {
        setResult({ type: 'day_end_report', report: json.report })
      } else if (activeTab === 'anomaly') {
        setResult({ type: 'anomaly', count: json.count, anomalies: json.anomalies ?? [] })
      } else {
        setResult({ type: 'restock', count: json.count, insights: json.insights ?? [] })
      }
      setResultTs(new Date().toISOString())

      // Reload history for this tab from backend
      const histRes = await fetch(`${BACKEND_URL}/api/ai/insights?insight_type=${activeTab}&limit=30`, { headers: authHeaders })
      if (histRes.ok) {
        const histJson = await histRes.json()
        if (histJson.insights) {
          setInsights(prev => {
            const other = prev.filter(i => i.insight_type !== activeTab)
            return [...histJson.insights, ...other].sort(
              (a, b) => b.created_at.localeCompare(a.created_at),
            )
          })
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach the AI backend. Make sure it is running.')
    } finally {
      setLoading(false)
    }
  }

  async function markActioned(id: string) {
    // Optimistic update
    setInsights(prev => prev.map(i => i.id === id ? { ...i, is_actioned: true } : i))
    try {
      const authHeaders = await getAuthHeaders()
      await fetch(`${BACKEND_URL}/api/ai/insights/${id}/action`, { method: 'PATCH', headers: authHeaders })
    } catch {
      // Revert on failure
      setInsights(prev => prev.map(i => i.id === id ? { ...i, is_actioned: false } : i))
    }
  }

  async function handleCreatePOs() {
    if (result?.type !== 'restock' || result.insights.length === 0) return

    setCreatingPOs(true)
    try {
      const authHeaders = await getAuthHeaders()
      const res = await fetch(`${BACKEND_URL}/api/purchase-orders/from-suggestions`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ suggestions: result.insights }),
      })
      const data = await res.json() as { created_pos: number; po_ids: string[]; skipped: { product_name: string; reason: string }[] }
      if (!res.ok) throw new Error((data as { detail?: string }).detail ?? 'PO creation failed')

      const skippedMsg = data.skipped.length > 0
        ? ` (${data.skipped.length} skipped — no known supplier)`
        : ''
      toast.success(`${data.created_pos} draft PO(s) created${skippedMsg}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create POs')
    } finally {
      setCreatingPOs(false)
    }
  }

  function switchTab(id: InsightType) {
    setActiveTab(id)
    setResult(null)
    setResultTs(null)
    setError(null)
  }

  const tabInsights = insights.filter(i => i.insight_type === activeTab)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-purple-100 p-2.5">
          <Brain className="h-6 w-6 text-purple-600" />
        </div>
        <div>
          <h1>AI Reports</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Gemini-powered insights for your inventory
          </p>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 border-b border-gray-200">
        {TABS.map(t => {
          const active = t.id === activeTab
          return (
            <button
              key={t.id}
              onClick={() => switchTab(t.id)}
              className={cn(
                'flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors',
                active
                  ? 'border-purple-600 text-purple-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700',
              )}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Generate panel */}
      <div className="card p-6">
        <p className="text-sm text-gray-600 mb-5">{tab.description}</p>

        <div className="flex items-center gap-4 flex-wrap">
          <button
            onClick={generate}
            disabled={loading}
            className="btn-primary flex items-center gap-2"
          >
            {loading
              ? <Loader2 className="h-4 w-4 animate-spin" />
              : <Sparkles className="h-4 w-4" />}
            {loading ? 'Generating…' : tab.buttonLabel}
          </button>

          {loading && (
            <p className="text-sm text-gray-400 animate-pulse">
              Asking Gemini — this may take a few seconds…
            </p>
          )}

          {resultTs && !loading && (
            <p className="text-sm text-gray-500 font-medium">
              Last run: {formatTs(resultTs)}
            </p>
          )}
        </div>

        {error && (
          <div className="mt-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3">
            <p className="text-sm text-red-700">{error}</p>
          </div>
        )}
      </div>

      {/* Result */}
      {result && <ResultDisplay result={result} />}

      {/* Restock: Create POs bulk action */}
      {result?.type === 'restock' && result.insights.length > 0 && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleCreatePOs}
            disabled={creatingPOs}
            className="btn-secondary flex items-center gap-2 text-brand-700 border-brand-300 hover:bg-brand-50"
          >
            {creatingPOs
              ? <Loader2 className="h-4 w-4 animate-spin" />
              : <ShoppingCart className="h-4 w-4" />}
            {creatingPOs ? 'Creating POs…' : `Create Draft PO(s) for ${result.insights.length} item(s)`}
          </button>
          <Link href="/purchase-orders" className="text-xs text-brand-600 hover:underline">
            View all purchase orders →
          </Link>
        </div>
      )}

      {/* History */}
      <div className="card p-6">
        <h2 className="text-base font-semibold mb-4">
          History
          {tabInsights.length > 0 && (
            <span className="ml-2 text-xs font-normal text-gray-400">
              ({tabInsights.length} {tab.label.toLowerCase()} records)
            </span>
          )}
        </h2>
        <HistorySection insights={tabInsights} onMarkActioned={markActioned} />
      </div>
    </div>
  )
}
