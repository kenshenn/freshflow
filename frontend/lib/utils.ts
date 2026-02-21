import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format, parseISO } from 'date-fns'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(amount: number, currency = 'MYR'): string {
  return new Intl.NumberFormat('ms-MY', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—'
  try {
    return format(parseISO(dateStr), 'dd MMM yyyy')
  } catch {
    return dateStr
  }
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '—'
  try {
    return format(parseISO(dateStr), 'dd MMM yyyy, HH:mm')
  } catch {
    return dateStr
  }
}

export function generateInvoiceNumber(prefix = 'INV'): string {
  const now  = new Date()
  const year = now.getFullYear()
  const seq  = Math.floor(Math.random() * 90000) + 10000  // placeholder; use a DB sequence in production
  return `${prefix}-${year}-${seq}`
}

export function freshnessColor(status: string): string {
  switch (status) {
    case 'good':      return 'text-green-600 bg-green-50'
    case 'warning':   return 'text-amber-600 bg-amber-50'
    case 'critical':  return 'text-red-600   bg-red-50'
    case 'expired':   return 'text-gray-500  bg-gray-100'
    default:          return 'text-gray-500  bg-gray-100'
  }
}

export function lhdnStatusColor(status: string): string {
  switch (status) {
    case 'validated':  return 'text-green-700  bg-green-100'
    case 'submitted':  return 'text-blue-700   bg-blue-100'
    case 'pending':    return 'text-amber-700  bg-amber-100'
    case 'rejected':   return 'text-red-700    bg-red-100'
    case 'cancelled':  return 'text-gray-500   bg-gray-100'
    default:           return 'text-gray-600   bg-gray-50'   // draft
  }
}
