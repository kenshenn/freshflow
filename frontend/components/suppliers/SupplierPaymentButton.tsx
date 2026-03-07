'use client'

import { useState } from 'react'
import { PlusCircle } from 'lucide-react'
import SupplierPaymentModal from './SupplierPaymentModal'

interface Props {
  supplierId: string
}

export default function SupplierPaymentButton({ supplierId }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button onClick={() => setOpen(true)} className="btn-primary flex items-center gap-2">
        <PlusCircle className="h-4 w-4" />
        Record Payment
      </button>
      {open && (
        <SupplierPaymentModal
          supplierId={supplierId}
          onClose={() => setOpen(false)}
          onSuccess={() => window.location.reload()}
        />
      )}
    </>
  )
}
