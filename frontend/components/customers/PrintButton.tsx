'use client'

import { FileDown } from 'lucide-react'

export default function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="btn-secondary"
      aria-label="Print statement"
    >
      <FileDown className="h-4 w-4" />
      Print
    </button>
  )
}
