'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { FileX, ExternalLink, FileDown } from 'lucide-react'
import { getAuthHeaders } from '@/lib/api'
import { cn, formatCurrency } from '@/lib/utils'
import { downloadCSV, today } from '@/lib/export'
import type { CreditNote, CreditNoteStatus } from '@/types/database'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? ''

const STATUS_STYLES: Record<CreditNoteStatus, string> = {
  draft:   'bg-gray-100  text-gray-700',
  issued:  'bg-blue-100  text-blue-700',
  applied: 'bg-green-100 text-green-700',
}

const LHDN_STYLES: Record<string, string> = {
  draft:     'bg-gray-100  text-gray-500',
  pending:   'bg-yellow-100 text-yellow-700',
  submitted: 'bg-blue-100  text-blue-700',
  validated: 'bg-green-100 text-green-700',
  rejected:  'bg-red-100   text-red-700',
}

export default function CreditNotesPage() {
  const [notes,   setNotes]   = useState<CreditNote[]>([])
  const [loading, setLoading] = useState(true)
  const [search,  setSearch]  = useState('')

  useEffect(() => {
    getAuthHeaders()
      .then(h => fetch(`${BACKEND_URL}/api/credit-notes/`, { headers: h }))
      .then(r => r.json())
      .then(setNotes)
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  function exportCSV() {
    const cols = ['CN Number', 'Invoice', 'Customer', 'Date', 'Amount (RM)', 'Status', 'LHDN Status']
    const rows = filtered.map(n => [
      n.credit_note_number,
      n.original_invoice?.invoice_number ?? '',
      n.customer?.name ?? '',
      n.issue_date,
      Number(n.total_amount).toFixed(2),
      n.status,
      n.lhdn_status,
    ])
    downloadCSV(`credit-notes-${today()}.csv`, cols, rows)
  }

  const filtered = notes.filter(cn => {
    if (!search) return true
    const q = search.toLowerCase()
    return (
      cn.credit_note_number.toLowerCase().includes(q) ||
      (cn.customer?.name ?? '').toLowerCase().includes(q) ||
      (cn.original_invoice?.invoice_number ?? '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1>Credit Notes</h1>
          <p className="text-sm text-gray-500 mt-1">
            Issued credit notes and their LHDN submission status.
          </p>
        </div>
        <button type="button" onClick={exportCSV} className="btn-secondary shrink-0" disabled={filtered.length === 0}>
          <FileDown className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Search */}
      <div className="card p-4">
        <input
          type="search"
          placeholder="Search by CN number, customer or invoice…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="input-field max-w-sm"
        />
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-sm text-gray-400">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <FileX className="h-10 w-10 mx-auto text-gray-200" />
            <p className="text-sm text-gray-400">
              {search ? 'No credit notes match your search.' : 'No credit notes yet.'}
            </p>
            <p className="text-xs text-gray-400">
              Credit notes are created from the Invoice detail page.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <caption className="sr-only">Credit notes list</caption>
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  {['CN Number', 'Invoice', 'Customer', 'Date', 'Amount (RM)', 'Status', 'LHDN', ''].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(note => (
                  <tr key={note.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 font-mono font-medium text-brand-700">
                      {note.credit_note_number}
                    </td>
                    <td className="px-4 py-3 text-gray-600 font-mono text-xs">
                      {note.original_invoice?.invoice_number ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-900 font-medium">
                      {note.customer?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-600 tabular-nums">
                      {note.issue_date}
                    </td>
                    <td className="px-4 py-3 font-medium tabular-nums text-right">
                      {formatCurrency(note.total_amount)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUS_STYLES[note.status])}>
                        {note.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', LHDN_STYLES[note.lhdn_status] ?? 'bg-gray-100 text-gray-500')}>
                        {note.lhdn_status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/credit-notes/${note.id}`}
                        className="inline-flex items-center gap-1 text-xs text-brand-600 hover:underline"
                      >
                        View <ExternalLink className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
