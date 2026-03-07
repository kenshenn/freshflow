'use client'

import { useState, useMemo } from 'react'
import { DollarSign, TrendingUp, AlertTriangle, Trash2, Sparkles, FileDown } from 'lucide-react'
import { getAuthHeaders } from '@/lib/api'
import { cn } from '@/lib/utils'
import { downloadCSV, today } from '@/lib/export'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

// ── Types ──────────────────────────────────────────────────────────────────

interface MarginSummary {
  total_revenue:  number
  total_cogs:     number
  gross_profit:   number
  margin_pct:     number
  spoilage_cost:  number
}

interface ProductMargin {
  product_id:      string
  product_name:    string
  unit_of_measure: string
  invoice_count:   number
  total_qty_sold:  number
  total_revenue:   number
  total_cogs:      number
  gross_profit:    number
  total_discounts: number
  margin_pct:      number
}

interface CustomerProfitability {
  customer_id:        string
  customer_name:      string
  payment_terms_days: number | null
  invoice_count:      number
  total_revenue:      number
  total_cogs:         number
  gross_profit:       number
  margin_pct:         number
}

interface SpoilageCost {
  product_id:          string
  product_name:        string
  total_wasted_qty:    number
  total_spoilage_cost: number
  waste_events:        number
}

interface SupplierPerformance {
  supplier_id:       string
  supplier_name:     string
  total_po_count:    number
  fill_rate_pct:     number
  avg_lead_days:     number | null
  performance_score: number
}

interface Props {
  summary:   MarginSummary
  products:  ProductMargin[]
  customers: CustomerProfitability[]
  spoilage:  SpoilageCost[]
  suppliers: SupplierPerformance[]
}

// ── Helpers ────────────────────────────────────────────────────────────────

function formatCurrency(val: number) {
  return `RM ${Number(val).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function MarginBadge({ pct }: { pct: number }) {
  const cls =
    pct >= 30  ? 'bg-green-100 text-green-800' :
    pct >= 15  ? 'bg-amber-100 text-amber-800'  :
                 'bg-red-100   text-red-800'
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', cls)}>
      {Number(pct).toFixed(1)}%
    </span>
  )
}

function FillRateBadge({ pct }: { pct: number }) {
  const cls =
    pct >= 90 ? 'bg-green-100 text-green-800' :
    pct >= 70 ? 'bg-amber-100 text-amber-800' :
                'bg-red-100   text-red-800'
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', cls)}>
      {Number(pct).toFixed(1)}%
    </span>
  )
}

type Tab = 'products' | 'customers' | 'spoilage' | 'suppliers'

// ── Component ──────────────────────────────────────────────────────────────

export default function MarginDashboard({ summary, products, customers, spoilage, suppliers }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>('products')
  const [search,    setSearch]    = useState('')
  const [aiSummary, setAiSummary] = useState<string | null>(null)
  const [loadingAI, setLoadingAI] = useState(false)

  // ── Filter rows by search ────────────────────────────────────────────────
  const filteredProducts = useMemo(() =>
    products.filter(p => p.product_name.toLowerCase().includes(search.toLowerCase())),
    [products, search]
  )

  const filteredCustomers = useMemo(() =>
    customers.filter(c => c.customer_name.toLowerCase().includes(search.toLowerCase())),
    [customers, search]
  )

  const filteredSpoilage = useMemo(() =>
    spoilage.filter(s => s.product_name.toLowerCase().includes(search.toLowerCase())),
    [spoilage, search]
  )

  const filteredSuppliers = useMemo(() =>
    suppliers.filter(s => s.supplier_name.toLowerCase().includes(search.toLowerCase())),
    [suppliers, search]
  )

  // ── CSV export ───────────────────────────────────────────────────────────
  function exportCSV() {
    if (activeTab === 'products') {
      downloadCSV(`margins-products-${today()}.csv`,
        ['Product', 'UoM', 'Sold Qty', 'Revenue (RM)', 'COGS (RM)', 'Gross Profit (RM)', 'Margin %'],
        filteredProducts.map(r => [r.product_name, r.unit_of_measure, Number(r.total_qty_sold).toFixed(2),
          Number(r.total_revenue).toFixed(2), Number(r.total_cogs).toFixed(2),
          Number(r.gross_profit).toFixed(2), Number(r.margin_pct).toFixed(2)]),
      )
    } else if (activeTab === 'customers') {
      downloadCSV(`margins-customers-${today()}.csv`,
        ['Customer', 'Invoices', 'Revenue (RM)', 'COGS (RM)', 'Gross Profit (RM)', 'Margin %'],
        filteredCustomers.map(r => [r.customer_name, r.invoice_count,
          Number(r.total_revenue).toFixed(2), Number(r.total_cogs).toFixed(2),
          Number(r.gross_profit).toFixed(2), Number(r.margin_pct).toFixed(2)]),
      )
    } else if (activeTab === 'spoilage') {
      downloadCSV(`margins-spoilage-${today()}.csv`,
        ['Product', 'Wasted Qty', 'Spoilage Cost (RM)', 'Waste Events'],
        filteredSpoilage.map(r => [r.product_name, Number(r.total_wasted_qty).toFixed(2),
          Number(r.total_spoilage_cost).toFixed(2), r.waste_events]),
      )
    } else {
      downloadCSV(`margins-suppliers-${today()}.csv`,
        ['Supplier', 'POs', 'Fill Rate %', 'Avg Lead Days', 'Performance Score'],
        filteredSuppliers.map(r => [r.supplier_name, r.total_po_count,
          Number(r.fill_rate_pct).toFixed(1),
          r.avg_lead_days !== null ? Number(r.avg_lead_days).toFixed(1) : 'N/A',
          Number(r.performance_score).toFixed(1)]),
      )
    }
  }

  // ── AI insight ───────────────────────────────────────────────────────────
  async function fetchAISummary() {
    setLoadingAI(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/margins/ai-summary`, {
        method:  'POST',
        headers: await getAuthHeaders(),
      })
      if (!res.ok) throw new Error('AI request failed')
      const data = await res.json()
      setAiSummary(data.summary)
    } catch {
      setAiSummary('Unable to generate AI insight at this time. Please try again.')
    } finally {
      setLoadingAI(false)
    }
  }

  // ── KPI cards ────────────────────────────────────────────────────────────
  const kpis = [
    {
      label: 'Total Revenue',
      value: formatCurrency(summary.total_revenue ?? 0),
      icon:  DollarSign,
      color: 'text-blue-600 bg-blue-50',
    },
    {
      label: 'Gross Profit',
      value: formatCurrency(summary.gross_profit ?? 0),
      icon:  TrendingUp,
      color: (summary.gross_profit ?? 0) >= 0 ? 'text-green-600 bg-green-50' : 'text-red-600 bg-red-50',
    },
    {
      label: 'Overall Margin',
      value: `${Number(summary.margin_pct ?? 0).toFixed(1)}%`,
      icon:  TrendingUp,
      color:
        (summary.margin_pct ?? 0) >= 30 ? 'text-green-600 bg-green-50' :
        (summary.margin_pct ?? 0) >= 15 ? 'text-amber-600 bg-amber-50' :
                                          'text-red-600   bg-red-50',
    },
    {
      label: 'Spoilage Cost',
      value: formatCurrency(summary.spoilage_cost ?? 0),
      icon:  (summary.spoilage_cost ?? 0) > 0 ? AlertTriangle : Trash2,
      color: (summary.spoilage_cost ?? 0) > 0 ? 'text-red-600 bg-red-50' : 'text-gray-500 bg-gray-50',
    },
  ]

  const TABS: { key: Tab; label: string }[] = [
    { key: 'products',  label: 'Products'  },
    { key: 'customers', label: 'Customers' },
    { key: 'spoilage',  label: 'Spoilage'  },
    { key: 'suppliers', label: 'Suppliers' },
  ]

  return (
    <div className="space-y-6">

      {/* ── KPI cards ─────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {kpis.map(kpi => (
          <div key={kpi.label} className="card p-4 flex items-start gap-3">
            <div className={cn('rounded-lg p-2 shrink-0', kpi.color)}>
              <kpi.icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-gray-500 truncate">{kpi.label}</p>
              <p className="text-lg font-bold text-gray-900 tabular-nums">{kpi.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ── Search + Tabs ──────────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center gap-3">
          <input
            type="search"
            placeholder="Search by name…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="input-field sm:w-64"
            aria-label="Search"
          />
          <div className="flex items-center gap-2 flex-wrap sm:ml-auto">
            <div className="flex gap-1">
              {TABS.map(tab => (
                <button
                  key={tab.key}
                  onClick={() => { setActiveTab(tab.key); setSearch('') }}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
                    activeTab === tab.key
                      ? 'bg-brand-600 text-white'
                      : 'text-gray-600 hover:bg-gray-100',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={exportCSV} className="btn-secondary py-1.5 text-xs">
              <FileDown className="h-3.5 w-3.5" />
              CSV
            </button>
          </div>
        </div>

        {/* ── Products tab ─────────────────────────────────────────────── */}
        {activeTab === 'products' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Product margin breakdown</caption>
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  {['Product', 'UoM', 'Sold Qty', 'Revenue', 'COGS', 'Gross Profit', 'Margin'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-gray-400 text-sm">
                      No data found.
                    </td>
                  </tr>
                ) : filteredProducts.map(row => (
                  <tr key={row.product_id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-gray-900">{row.product_name}</td>
                    <td className="px-4 py-3 text-gray-500">{row.unit_of_measure}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{Number(row.total_qty_sold).toFixed(2)}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{formatCurrency(row.total_revenue)}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{formatCurrency(row.total_cogs)}</td>
                    <td className="px-4 py-3 tabular-nums font-medium text-gray-900">{formatCurrency(row.gross_profit)}</td>
                    <td className="px-4 py-3"><MarginBadge pct={row.margin_pct} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Customers tab ────────────────────────────────────────────── */}
        {activeTab === 'customers' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Customer profitability breakdown</caption>
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  {['Customer', 'Invoices', 'Revenue', 'COGS', 'Gross Profit', 'Margin'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-gray-400 text-sm">
                      No data found.
                    </td>
                  </tr>
                ) : filteredCustomers.map(row => (
                  <tr key={row.customer_id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-gray-900">{row.customer_name}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{row.invoice_count}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{formatCurrency(row.total_revenue)}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{formatCurrency(row.total_cogs)}</td>
                    <td className="px-4 py-3 tabular-nums font-medium text-gray-900">{formatCurrency(row.gross_profit)}</td>
                    <td className="px-4 py-3"><MarginBadge pct={row.margin_pct} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Spoilage tab ─────────────────────────────────────────────── */}
        {activeTab === 'spoilage' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Spoilage cost breakdown by product</caption>
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  {['Product', 'Wasted Qty', 'Spoilage Cost', 'Waste Events'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredSpoilage.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-gray-400 text-sm">
                      No spoilage recorded.
                    </td>
                  </tr>
                ) : filteredSpoilage.map(row => (
                  <tr key={row.product_id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-gray-900">{row.product_name}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{Number(row.total_wasted_qty).toFixed(2)}</td>
                    <td className="px-4 py-3 tabular-nums font-semibold text-red-700">{formatCurrency(row.total_spoilage_cost)}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{row.waste_events}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Suppliers tab ────────────────────────────────────────────── */}
        {activeTab === 'suppliers' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Supplier performance analytics</caption>
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  {['Supplier', 'POs', 'Fill Rate', 'Avg Lead Days', 'Performance Score'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-gray-400 text-sm">
                      No data yet — receive some purchase orders to see supplier performance.
                    </td>
                  </tr>
                ) : filteredSuppliers.map(row => (
                  <tr key={row.supplier_id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-gray-900">{row.supplier_name}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{row.total_po_count}</td>
                    <td className="px-4 py-3"><FillRateBadge pct={row.fill_rate_pct} /></td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">
                      {row.avg_lead_days !== null ? `${Number(row.avg_lead_days).toFixed(1)}d` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn(
                        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
                        row.performance_score >= 70 ? 'bg-green-100 text-green-800' :
                        row.performance_score >= 40 ? 'bg-amber-100 text-amber-800' :
                                                      'bg-red-100   text-red-800',
                      )}>
                        {Number(row.performance_score).toFixed(0)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── AI Insight card ────────────────────────────────────────────── */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">AI Profit Insight</h2>
            <p className="text-xs text-gray-500 mt-0.5">Powered by Gemini 1.5 Flash</p>
          </div>
          <button
            onClick={fetchAISummary}
            disabled={loadingAI}
            className="btn-primary flex items-center gap-2 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            {loadingAI ? 'Analysing…' : 'Generate AI Insight'}
          </button>
        </div>

        {aiSummary && (
          <div className="rounded-lg border border-brand-100 bg-brand-50 p-4">
            <p className="text-sm text-brand-800 leading-relaxed">{aiSummary}</p>
          </div>
        )}

        {!aiSummary && !loadingAI && (
          <p className="text-sm text-gray-400 italic">
            Click &quot;Generate AI Insight&quot; to get a Gemini-powered analysis of your margins and spoilage.
          </p>
        )}
      </div>

    </div>
  )
}
