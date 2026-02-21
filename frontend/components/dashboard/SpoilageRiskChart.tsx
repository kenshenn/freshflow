'use client'

/**
 * FreshFlow — Spoilage Risk Chart
 * Stacked bar chart showing critical (≤3 days) vs warning (≤7 days) stock quantities.
 * Data source: spoilage_risk_summary Supabase view.
 */

import { useEffect, useState } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer, Cell,
} from 'recharts'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { SpoilageRiskRow } from '@/types/database'

interface ChartEntry {
  name:         string
  critical_qty: number
  warning_qty:  number
  nearestExpiry: string | null
}

export default function SpoilageRiskChart() {
  const supabase = createClient()
  const [data,    setData]    = useState<ChartEntry[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const { data: rows } = await supabase
        .from('spoilage_risk_summary')
        .select('*')
        .order('nearest_expiry', { ascending: true })
        .limit(10)

      if (rows) {
        setData((rows as SpoilageRiskRow[]).map(r => ({
          name:          r.product_name.length > 16
            ? r.product_name.slice(0, 14) + '…'
            : r.product_name,
          critical_qty:  r.critical_qty,
          warning_qty:   r.warning_qty,
          nearestExpiry: r.nearest_expiry,
        })))
      }
      setLoading(false)
    }
    load()

    // Real-time subscription
    const channel = supabase
      .channel('spoilage_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_batches' }, load)
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
      </div>
    )
  }

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-gray-400">
        <AlertTriangle className="h-8 w-8 mb-2" />
        <p className="text-sm">No batches nearing expiry</p>
      </div>
    )
  }

  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis
          dataKey="name"
          tick={{ fontSize: 12, fill: '#6b7280' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fontSize: 12, fill: '#6b7280' }}
          axisLine={false}
          tickLine={false}
          label={{ value: 'Qty / KG', angle: -90, position: 'insideLeft', fontSize: 11, fill: '#9ca3af' }}
        />
        <Tooltip
          contentStyle={{ borderRadius: '8px', fontSize: '12px', border: '1px solid #e5e7eb' }}
          formatter={(value: number, name: string) => [
            `${value} units`,
            name === 'critical_qty' ? '≤ 3 days' : '4–7 days',
          ]}
        />
        <Legend
          formatter={(value) => value === 'critical_qty' ? '≤ 3 days (Critical)' : '4–7 days (Warning)'}
          wrapperStyle={{ fontSize: '12px' }}
        />
        <Bar dataKey="critical_qty" stackId="a" fill="#ef4444" radius={[0, 0, 0, 0]} />
        <Bar dataKey="warning_qty"  stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}
