import { cn, lhdnStatusColor } from '@/lib/utils'

interface InvoiceStatusBadgeProps {
  status: string
  className?: string
}

const LABELS: Record<string, string> = {
  draft:     'Draft',
  pending:   'Pending',
  submitted: 'Submitted',
  validated: 'Validated',
  rejected:  'Rejected',
  cancelled: 'Cancelled',
}

export default function InvoiceStatusBadge({ status, className }: InvoiceStatusBadgeProps) {
  return (
    <span className={cn('badge', lhdnStatusColor(status), className)}>
      {LABELS[status] ?? status}
    </span>
  )
}
