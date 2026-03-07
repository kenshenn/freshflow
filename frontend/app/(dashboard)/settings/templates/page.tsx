'use client'

import { useState, useEffect } from 'react'
import { Trash2, FileText, Plus } from 'lucide-react'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'
import { formatDate } from '@/lib/utils'

interface Template {
  id:        string
  name:      string
  is_active: boolean
  created_at: string
  customer:  { name: string } | null
}

export default function TemplatesPage() {
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading,   setLoading]   = useState(true)

  useEffect(() => { load() }, [])

  async function load() {
    const res = await fetch(`${BACKEND_URL}/api/invoice-templates/`, { headers: await getAuthHeaders() })
    if (res.ok) setTemplates(await res.json())
    setLoading(false)
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Delete template "${name}"?`)) return
    await fetch(`${BACKEND_URL}/api/invoice-templates/${id}`, { method: 'DELETE', headers: await getAuthHeaders() })
    setTemplates(prev => prev.filter(t => t.id !== id))
  }

  async function handleGenerate(id: string) {
    const res = await fetch(`${BACKEND_URL}/api/invoice-templates/${id}/generate`, {
      method: 'POST',
      headers: await getAuthHeaders(),
    })
    if (!res.ok) return
    const data = await res.json()
    sessionStorage.setItem('invoiceTemplate', JSON.stringify(data))
    window.location.href = '/invoices/new?from_template=1'
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1>Invoice Templates</h1>
          <p className="text-sm text-gray-500 mt-1">Save recurring invoice patterns for quick re-use</p>
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <p className="p-8 text-center text-sm text-gray-400">Loading…</p>
        ) : templates.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="h-8 w-8 text-gray-300 mx-auto mb-3" />
            <p className="text-sm text-gray-400">No templates yet. Open an invoice and click &ldquo;Save as Template&rdquo;.</p>
          </div>
        ) : (
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Name</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Customer</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Created</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {templates.map(t => (
                <tr key={t.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{t.name}</td>
                  <td className="px-4 py-3 text-gray-500">{t.customer?.name ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-400">{formatDate(t.created_at)}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => handleGenerate(t.id)}
                        className="btn-primary py-1 px-3 text-xs flex items-center gap-1"
                      >
                        <Plus className="h-3.5 w-3.5" /> Generate Invoice
                      </button>
                      <button
                        onClick={() => handleDelete(t.id, t.name)}
                        className="text-gray-400 hover:text-red-500 p-1"
                        title="Delete template"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
