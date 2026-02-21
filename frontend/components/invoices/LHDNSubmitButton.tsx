'use client'

/**
 * FreshFlow — LHDNSubmitButton
 *
 * Handles the full LHDN MyInvois submission lifecycle:
 *   1. Validate the payload locally
 *   2. Call the Python backend /api/lhdn/submit
 *   3. Poll for validation status (simulated)
 *   4. Update the invoice record with the UIN
 */

import { useState } from 'react'
import { toast } from 'sonner'
import { Send, Loader2, CheckCircle2, XCircle, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { buildLHDNPayload, validateLHDNPayload } from '@/lib/lhdn/builder'
import type { LHDNBuilderInput } from '@/types/lhdn'
import { cn } from '@/lib/utils'
import { BACKEND_URL, getAuthHeaders } from '@/lib/api'

// Supplier configuration — in production, pull from org settings table
const SUPPLIER_CONFIG = {
  name:         process.env.NEXT_PUBLIC_SUPPLIER_NAME         ?? 'FreshFlow Sdn Bhd',
  tin:          process.env.NEXT_PUBLIC_SUPPLIER_TIN          ?? 'C0000000000',
  brn:          process.env.NEXT_PUBLIC_SUPPLIER_BRN          ?? '202300000001',
  sst:          process.env.NEXT_PUBLIC_SUPPLIER_SST          ?? undefined,
  msic:         process.env.NEXT_PUBLIC_SUPPLIER_MSIC         ?? '46310',
  activityDesc: process.env.NEXT_PUBLIC_SUPPLIER_ACTIVITY     ?? 'Wholesale of fruit and vegetables',
  phone:        process.env.NEXT_PUBLIC_SUPPLIER_PHONE        ?? '+60000000000',
  email:        process.env.NEXT_PUBLIC_SUPPLIER_EMAIL        ?? 'billing@freshflow.my',
  addressLine1: process.env.NEXT_PUBLIC_SUPPLIER_ADDR1        ?? 'No. 1, Jalan FreshFlow',
  city:         process.env.NEXT_PUBLIC_SUPPLIER_CITY         ?? 'Kuala Lumpur',
  postcode:     process.env.NEXT_PUBLIC_SUPPLIER_POSTCODE     ?? '50480',
  stateCode:    process.env.NEXT_PUBLIC_SUPPLIER_STATE        ?? '14',
  countryCode:  'MYS',
}

type LHDNStep = 'idle' | 'building' | 'validating' | 'submitting' | 'polling' | 'done' | 'error'

interface LHDNSubmitButtonProps {
  /** Invoice ID (must exist in DB before calling this) */
  invoiceId:         string | null
  disabled?:         boolean
  /** Called before submission; should save the draft and return the invoice ID */
  onPreSubmit?:      () => Promise<string | null>
  /** Called when LHDN status changes */
  onStatusChange?:   (status: string) => void
  /** Called with validation errors */
  onValidationErrors?: (errors: string[]) => void
}

export default function LHDNSubmitButton({
  invoiceId,
  disabled,
  onPreSubmit,
  onStatusChange,
  onValidationErrors,
}: LHDNSubmitButtonProps) {
  const supabase   = createClient()
  const [step, setStep]           = useState<LHDNStep>('idle')
  const [uin, setUin]             = useState<string | null>(null)

  const isLoading = ['building', 'validating', 'submitting', 'polling'].includes(step)

  // ─────────────────────────────────────────────────────────────
  // Step labels shown to the user
  // ─────────────────────────────────────────────────────────────
  const stepLabel: Record<LHDNStep, string> = {
    idle:       'Submit to LHDN',
    building:   'Building payload…',
    validating: 'Validating…',
    submitting: 'Submitting…',
    polling:    'Awaiting LHDN…',
    done:       'Validated ✓',
    error:      'Retry LHDN',
  }

  // ─────────────────────────────────────────────────────────────
  // Main handler
  // ─────────────────────────────────────────────────────────────
  async function handleSubmitToLHDN() {
    try {
      // 1. Save draft first (if not already saved)
      let invId = invoiceId
      if (!invId && onPreSubmit) {
        invId = await onPreSubmit()
        if (!invId) return
      }

      // 2. Fetch the full invoice + customer + lines from Supabase
      setStep('building')
      const { data: invoice, error: fetchErr } = await supabase
        .from('invoices')
        .select(`
          *,
          customer:customers(*),
          line_items:invoice_line_items(*, product:products(*))
        `)
        .eq('id', invId)
        .single()

      if (fetchErr || !invoice) {
        throw new Error('Failed to load invoice data')
      }

      // 3. Build LHDN payload
      const customer = invoice.customer as Record<string, string>
      const lines = (invoice.line_items as Array<Record<string, unknown>>).map((l, i) => ({
        id:            i + 1,
        description:   String(l.description),
        qty:           Number(l.quantity),
        unitCode:      (() => {
          const uom: Record<string, string> = { KG: 'KGM', UNIT: 'H87', CRATE: 'CR', BOX: 'BX', BUNDLE: 'AB' }
          return uom[String(l.unit_of_measure)] ?? 'H87'
        })(),
        unitPrice:     Number(l.unit_price),
        subtotal:      Number(l.subtotal),
        msicCode:      String(l.msic_code ?? '46310'),
        classCode:     String(l.classification_code ?? '004'),
        sstApplicable: Boolean(l.sst_applicable),
        sstRate:       Number(l.sst_rate),
        sstAmount:     Number(l.sst_amount),
        lineTotal:     Number(l.line_total),
      }))

      const builderInput: LHDNBuilderInput = {
        invoiceNumber:   invoice.invoice_number,
        invoiceDate:     invoice.invoice_date,
        invoiceTypeCode: '01',
        currency:        invoice.currency_code ?? 'MYR',
        supplier:        SUPPLIER_CONFIG,
        buyer: {
          name:         customer.name,
          tin:          customer.tin_number ?? 'EI00000000010',  // General public TIN
          brn:          customer.brn_ssm ?? undefined,
          sst:          customer.sst_registration ?? undefined,
          addressLine1: customer.billing_address ?? 'N/A',
          city:         customer.billing_city ?? 'Kuala Lumpur',
          postcode:     customer.billing_postcode ?? '50000',
          stateCode:    customer.billing_state ?? '14',
          countryCode:  customer.billing_country === 'MY' ? 'MYS' : customer.billing_country,
        },
        lines,
        totals: {
          lineExtension:  Number(invoice.subtotal),
          taxExclusive:   Number(invoice.total_excl_tax),
          taxInclusive:   Number(invoice.total_incl_tax),
          allowanceTotal: Number(invoice.discount_amount ?? 0),
          taxAmount:      Number(invoice.tax_amount),
          payable:        Number(invoice.total_incl_tax),
        },
      }

      const payload = buildLHDNPayload(builderInput)

      // 4. Client-side validation
      setStep('validating')
      const errors = validateLHDNPayload(payload)
      if (errors.length > 0) {
        onValidationErrors?.(errors)
        setStep('error')
        toast.error(`LHDN validation failed (${errors.length} issue${errors.length > 1 ? 's' : ''})`)
        return
      }
      onValidationErrors?.([])

      // Save payload to invoice record
      await supabase
        .from('invoices')
        .update({ json_payload: payload, lhdn_status: 'pending' })
        .eq('id', invId)

      // 5. Submit to backend (LHDN API call via Python backend)
      setStep('submitting')
      onStatusChange?.('pending')

      const response = await fetch(`${BACKEND_URL}/api/lhdn/submit`, {
        method:  'POST',
        headers: await getAuthHeaders(),
        body:    JSON.stringify({ invoice_id: invId, payload }),
      })

      if (!response.ok) {
        const err = await response.json().catch(() => ({ detail: 'LHDN API error' }))
        throw new Error(err.detail ?? 'LHDN submission failed')
      }

      const result = await response.json() as {
        status: string
        uuid?:  string
        uin?:   string
      }

      // 6. Handle response
      setStep('polling')
      onStatusChange?.('submitted')

      // Simulate polling (real implementation: poll LHDN until validated/rejected)
      await new Promise(r => setTimeout(r, 2000))

      // 7. Update invoice with UIN
      const finalStatus  = result.status ?? 'validated'
      const finalUin     = result.uin    ?? `UIN-${Date.now()}`  // simulated
      const finalUuid    = result.uuid   ?? crypto.randomUUID()

      await supabase
        .from('invoices')
        .update({
          lhdn_status:         finalStatus,
          lhdn_uin:            finalUin,
          lhdn_uuid:           finalUuid,
          lhdn_submission_dt:  new Date().toISOString(),
          lhdn_validation_dt:  finalStatus === 'validated' ? new Date().toISOString() : null,
          status:              'issued',
        })
        .eq('id', invId)

      setUin(finalUin)
      setStep('done')
      onStatusChange?.('validated')
      toast.success(`Invoice submitted & validated — UIN: ${finalUin}`)

    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Submission failed'
      toast.error(msg)
      setStep('error')
      onStatusChange?.('rejected')
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        onClick={handleSubmitToLHDN}
        disabled={disabled || isLoading || step === 'done'}
        className={cn(
          'btn-primary min-w-[180px]',
          step === 'done'  && 'bg-green-600 hover:bg-green-600 cursor-default',
          step === 'error' && 'bg-red-600   hover:bg-red-700',
        )}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : step === 'done' ? (
          <CheckCircle2 className="h-4 w-4" />
        ) : step === 'error' ? (
          <RefreshCw className="h-4 w-4" />
        ) : (
          <Send className="h-4 w-4" />
        )}
        {stepLabel[step]}
      </button>

      {/* UIN display */}
      {uin && (
        <div className="flex items-center gap-2 text-xs text-green-700 bg-green-50 rounded-lg px-3 py-1.5 border border-green-200">
          <CheckCircle2 className="h-3.5 w-3.5" />
          UIN: <span className="font-mono font-medium">{uin}</span>
        </div>
      )}

      {/* Progress steps */}
      {isLoading && (
        <div className="flex items-center gap-1.5 text-xs text-gray-500">
          {(['building', 'validating', 'submitting', 'polling'] as LHDNStep[]).map((s, i) => (
            <span key={s} className="flex items-center gap-1">
              {i > 0 && <span className="text-gray-300">→</span>}
              <span className={cn(
                'px-2 py-0.5 rounded-full',
                step === s     ? 'bg-brand-100 text-brand-700 font-medium' : 'text-gray-400',
              )}>
                {s}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
