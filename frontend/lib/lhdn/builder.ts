/**
 * FreshFlow — LHDN MyInvois e-Invoice Builder
 * Produces a MyInvois-compliant JSON payload (UBL 2.1 JSON binding).
 * Reference: LHDN MyInvois API Guideline v3.x
 */

import { format } from 'date-fns'
import type {
  LHDNInvoicePayload,
  LHDNBuilderInput,
  LHDNParty,
  LHDNInvoiceLine,
  LHDNTaxTotal,
} from '@/types/lhdn'

// ─────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────

function v<T>(value: T): [{ _: T }] {
  return [{ _: value }]
}

function amount(n: number, currency = 'MYR'): [{ _: number; currencyID: string }] {
  return [{ _: parseFloat(n.toFixed(2)), currencyID: currency }]
}

function buildAddress(
  addressLine1: string,
  addressLine2: string | undefined,
  city: string,
  postcode: string,
  stateCode: string,
  countryCode: string,
) {
  const lines = addressLine2
    ? [{ Line: v(addressLine1) }, { Line: v(addressLine2) }]
    : [{ Line: v(addressLine1) }]

  return [{
    CityName:             v(city),
    PostalZone:           v(postcode),
    CountrySubentityCode: v(stateCode),
    AddressLine:          lines,
    Country:              [{ IdentificationCode: v(countryCode) }],
  }]
}

function buildParty(p: {
  name: string
  tin: string
  brn?: string
  sst?: string
  phone?: string
  email?: string
  addressLine1: string
  addressLine2?: string
  city: string
  postcode: string
  stateCode: string
  countryCode: string
}): [LHDNParty] {
  const ids = [{ ID: [{ _: p.tin, schemeID: 'TIN' }] }]
  if (p.brn) ids.push({ ID: [{ _: p.brn, schemeID: 'BRN' }] })
  if (p.sst) ids.push({ ID: [{ _: p.sst, schemeID: 'SST' }] })

  const party: LHDNParty = {
    PartyIdentification: ids,
    PostalAddress: buildAddress(
      p.addressLine1, p.addressLine2,
      p.city, p.postcode, p.stateCode, p.countryCode,
    ),
    PartyLegalEntity: [{ RegistrationName: v(p.name) }],
  }

  if (p.phone) {
    party.Contact = [{
      Telephone: v(p.phone),
      ...(p.email ? { ElectronicMail: v(p.email) } : {}),
    }]
  }

  return [party]
}

function buildTaxTotal(taxAmount: number, taxableAmount: number, sstRate: number): [LHDNTaxTotal] {
  const isExempt  = sstRate === 0
  const catId     = isExempt ? 'E' : 'S'
  const schemeId  = isExempt ? 'OTH' : 'SST'

  return [{
    TaxAmount:   amount(taxAmount),
    TaxSubtotal: [{
      TaxableAmount: amount(taxableAmount),
      TaxAmount:     amount(taxAmount),
      TaxCategory: [{
        ID:        v(catId),
        Percent:   v(sstRate),
        TaxScheme: [{ ID: v(schemeId) }],
      }],
    }],
  }]
}

function buildLine(
  line: LHDNBuilderInput['lines'][number],
  currency: string,
): LHDNInvoiceLine {
  const invoiceLine: LHDNInvoiceLine = {
    ID:                  v(String(line.id)),
    InvoicedQuantity:    [{ _: line.qty, unitCode: line.unitCode }],
    LineExtensionAmount: amount(line.subtotal, currency),
    Item: [{
      CommodityClassification: [
        { ItemClassificationCode: [{ _: line.classCode, listID: 'CLASS' }] },
        { ItemClassificationCode: [{ _: line.msicCode,  listID: 'PTC'   }] },
      ],
      Description: v(line.description),
    }],
    Price: [{ PriceAmount: amount(line.unitPrice, currency) }],
    TaxTotal: buildTaxTotal(line.sstAmount, line.subtotal, line.sstRate),
    ItemPriceExtension: [{ Amount: amount(line.lineTotal, currency) }],
  }

  if (line.discount && line.discount > 0) {
    invoiceLine.AllowanceCharge = [{
      ChargeIndicator: v(false),
      Amount:          amount(line.discount, currency),
    }]
  }

  return invoiceLine
}

// ─────────────────────────────────────────────────────────────────
// Main Builder
// ─────────────────────────────────────────────────────────────────

/**
 * Builds the LHDN MyInvois compliant JSON payload.
 * All 55 mandatory fields are populated from the input DTO.
 */
export function buildLHDNPayload(input: LHDNBuilderInput): LHDNInvoicePayload {
  const now    = new Date()
  const issueTime = format(now, "HH:mm:ss") + 'Z'
  const currency  = input.currency ?? 'MYR'

  return {
    _D: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
    _A: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
    _B: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
    Invoice: [{
      // ── Document ──────────────────────────────────────────
      ID:                   v(input.invoiceNumber),
      IssueDate:            v(input.invoiceDate),
      IssueTime:            v(issueTime),
      InvoiceTypeCode:      [{ _: input.invoiceTypeCode, listVersionID: '1.0' }],
      DocumentCurrencyCode: v(currency),
      TaxCurrencyCode:      v(currency),

      // ── Supplier ──────────────────────────────────────────
      AccountingSupplierParty: [{
        AdditionalAccountID: [{
          _: input.supplier.msic,
          schemeAgencyName: 'CertEX',
        }],
        Party: buildParty(input.supplier),
      }],

      // ── Customer ──────────────────────────────────────────
      AccountingCustomerParty: [{
        Party: buildParty({
          name:         input.buyer.name,
          tin:          input.buyer.tin,
          brn:          input.buyer.brn,
          sst:          input.buyer.sst,
          addressLine1: input.buyer.addressLine1,
          addressLine2: input.buyer.addressLine2,
          city:         input.buyer.city,
          postcode:     input.buyer.postcode,
          stateCode:    input.buyer.stateCode,
          countryCode:  input.buyer.countryCode,
        }),
      }],

      // ── Payment ───────────────────────────────────────────
      ...(input.payment ? {
        PaymentMeans: [{
          PaymentMeansCode: v(input.payment.meansCode),
          ...(input.payment.accountNo ? {
            PayeeFinancialAccount: [{ ID: v(input.payment.accountNo) }],
          } : {}),
        }],
        ...(input.payment.terms ? {
          PaymentTerms: [{ Note: v(input.payment.terms) }],
        } : {}),
      } : {}),

      // ── Tax Total ─────────────────────────────────────────
      TaxTotal: buildTaxTotal(
        input.totals.taxAmount,
        input.totals.taxExclusive,
        // Use highest SST rate across lines as the summary rate
        Math.max(...input.lines.map(l => l.sstRate), 0),
      ),

      // ── Legal Monetary Total ──────────────────────────────
      LegalMonetaryTotal: [{
        LineExtensionAmount:  amount(input.totals.lineExtension,  currency),
        TaxExclusiveAmount:   amount(input.totals.taxExclusive,   currency),
        TaxInclusiveAmount:   amount(input.totals.taxInclusive,   currency),
        AllowanceTotalAmount: amount(input.totals.allowanceTotal, currency),
        PayableAmount:        amount(input.totals.payable,        currency),
      }],

      // ── Invoice Lines ─────────────────────────────────────
      InvoiceLine: input.lines.map(l => buildLine(l, currency)),
    }],
  }
}

// ─────────────────────────────────────────────────────────────────
// Validation helper
// ─────────────────────────────────────────────────────────────────

export function validateLHDNPayload(payload: LHDNInvoicePayload): string[] {
  const errors: string[] = []
  const inv = payload.Invoice[0]

  if (!inv.ID?.[0]?._)                     errors.push('Missing invoice ID')
  if (!inv.IssueDate?.[0]?._)              errors.push('Missing issue date')
  if (!inv.InvoiceTypeCode?.[0]?._)        errors.push('Missing invoice type code')

  const supplier = inv.AccountingSupplierParty[0]?.Party[0]
  if (!supplier?.PartyIdentification?.some(p => p.ID[0]?.schemeID === 'TIN'))
    errors.push('Supplier TIN is required')

  const buyer = inv.AccountingCustomerParty[0]?.Party[0]
  if (!buyer?.PartyIdentification?.some(p => p.ID[0]?.schemeID === 'TIN'))
    errors.push('Buyer TIN is required')

  if (!inv.InvoiceLine?.length)            errors.push('At least one invoice line is required')

  inv.InvoiceLine?.forEach((line, i) => {
    if (!line.Item[0]?.Description?.[0]?._)
      errors.push(`Line ${i + 1}: missing description`)
    if (!line.InvoicedQuantity?.[0]?.unitCode)
      errors.push(`Line ${i + 1}: missing unit code`)
  })

  return errors
}
