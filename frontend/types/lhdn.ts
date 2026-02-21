// =============================================================
// LHDN MyInvois 2026 — TypeScript type definitions
// Based on UBL 2.1 / LHDN e-Invoice Guideline v3.x
// Arrays are used instead of single-element tuples so TypeScript
// can infer return types from builder helper functions cleanly.
// =============================================================

/** Wraps a primitive value in LHDN's "_" notation */
export interface LHDNValue<T> {
  _: T
}

/** Wraps a value with an associated code scheme attribute */
export interface LHDNCodeValue {
  _: string
  schemeID?: string
  listID?: string
  listVersionID?: string
  name?: string
}

// ------------------------------------------------------------------
// Address
// ------------------------------------------------------------------
export interface LHDNAddress {
  CityName:             LHDNValue<string>[]
  PostalZone:           LHDNValue<string>[]
  CountrySubentityCode: LHDNValue<string>[]    // Malaysian state code 01-16
  AddressLine:          Array<{ Line: LHDNValue<string>[] }>
  Country:              Array<{ IdentificationCode: LHDNValue<string>[] }>
}

// ------------------------------------------------------------------
// Party
// ------------------------------------------------------------------
export interface LHDNPartyIdentification {
  ID: LHDNCodeValue[]   // schemeID: 'TIN' | 'BRN' | 'SST' | 'NRIC' etc.
}

export interface LHDNParty {
  PartyIdentification: LHDNPartyIdentification[]
  PostalAddress:       LHDNAddress[]
  PartyLegalEntity:    Array<{ RegistrationName: LHDNValue<string>[] }>
  Contact?:            Array<{ Telephone: LHDNValue<string>[]; ElectronicMail?: LHDNValue<string>[] }>
}

// ------------------------------------------------------------------
// Tax
// ------------------------------------------------------------------
export interface LHDNTaxCategory {
  ID:        LHDNValue<string>[]   // 'E' (exempt) | 'S' (standard SST) | 'Z' (zero)
  Percent:   LHDNValue<number>[]
  TaxScheme: Array<{ ID: LHDNValue<string>[] }>   // 'OTH' | 'SST'
}

export interface LHDNTaxSubtotal {
  TaxableAmount: Array<{ _: number; currencyID: string }>
  TaxAmount:     Array<{ _: number; currencyID: string }>
  TaxCategory:   LHDNTaxCategory[]
}

export interface LHDNTaxTotal {
  TaxAmount:   Array<{ _: number; currencyID: string }>
  TaxSubtotal: LHDNTaxSubtotal[]
}

// ------------------------------------------------------------------
// Invoice Line
// ------------------------------------------------------------------
export interface LHDNInvoiceLine {
  ID:                  LHDNValue<string>[]
  InvoicedQuantity:    Array<{ _: number; unitCode: string }>
  LineExtensionAmount: Array<{ _: number; currencyID: string }>
  Item: Array<{
    CommodityClassification: Array<{
      ItemClassificationCode: LHDNCodeValue[]
    }>
    Description: LHDNValue<string>[]
  }>
  Price: Array<{
    PriceAmount: Array<{ _: number; currencyID: string }>
  }>
  TaxTotal:           LHDNTaxTotal[]
  ItemPriceExtension: Array<{ Amount: Array<{ _: number; currencyID: string }> }>
  AllowanceCharge?:   Array<{
    ChargeIndicator:           LHDNValue<boolean>[]
    Amount:                    Array<{ _: number; currencyID: string }>
    MultiplierFactorNumeric?:  LHDNValue<number>[]
  }>
}

// ------------------------------------------------------------------
// Full Invoice Payload (the 55-field root document)
// ------------------------------------------------------------------
export interface LHDNInvoicePayload {
  /** UBL namespace declarations */
  _D: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2'
  _A: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2'
  _B: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2'

  Invoice: Array<{
    // ── FIELD GROUP 1: Document identification ──────────────
    ID:                   LHDNValue<string>[]
    IssueDate:            LHDNValue<string>[]   // YYYY-MM-DD
    IssueTime:            LHDNValue<string>[]   // HH:MM:SSZ
    InvoiceTypeCode:      LHDNCodeValue[]        // '01'=invoice, '02'=credit, '03'=debit
    DocumentCurrencyCode: LHDNValue<string>[]
    TaxCurrencyCode:      LHDNValue<string>[]

    // ── FIELD GROUP 2: References ──────────────────────────
    BillingReference?: Array<{
      InvoiceDocumentReference: Array<{ ID: LHDNValue<string>[] }>
    }>

    // ── FIELD GROUP 3: Supplier ────────────────────────────
    AccountingSupplierParty: Array<{
      AdditionalAccountID?: Array<{ _: string; schemeAgencyName: string }>
      Party: LHDNParty[]
    }>

    // ── FIELD GROUP 4: Customer ────────────────────────────
    AccountingCustomerParty: Array<{
      Party: LHDNParty[]
    }>

    // ── FIELD GROUP 5: Delivery ────────────────────────────
    Delivery?: Array<{
      DeliveryParty?: Array<{ PartyLegalEntity: Array<{ RegistrationName: LHDNValue<string>[] }> }>
      Shipment?:      Array<{ ID: LHDNValue<string>[] }>
    }>

    // ── FIELD GROUP 6: Payment means ──────────────────────
    PaymentMeans?: Array<{
      PaymentMeansCode: LHDNValue<string>[]
      PayeeFinancialAccount?: Array<{
        ID: LHDNValue<string>[]
        FinancialInstitutionBranch?: Array<{ ID: LHDNValue<string>[] }>
      }>
    }>

    // ── FIELD GROUP 7: Payment terms ──────────────────────
    PaymentTerms?: Array<{ Note: LHDNValue<string>[] }>

    // ── FIELD GROUP 8: Prepayment ──────────────────────────
    PrepaidPayment?: Array<{
      ID:         LHDNValue<string>[]
      PaidAmount: Array<{ _: number; currencyID: string }>
      PaidDate?:  LHDNValue<string>[]
      PaidTime?:  LHDNValue<string>[]
    }>

    // ── FIELD GROUP 9: Allowances / charges ───────────────
    AllowanceCharge?: Array<{
      ChargeIndicator:          LHDNValue<boolean>[]
      AllowanceChargeReason:    LHDNValue<string>[]
      Amount:                   Array<{ _: number; currencyID: string }>
      MultiplierFactorNumeric?: LHDNValue<number>[]
    }>

    // ── FIELD GROUP 10: Tax total ──────────────────────────
    TaxTotal: LHDNTaxTotal[]

    // ── FIELD GROUP 11: Legal monetary total ──────────────
    LegalMonetaryTotal: Array<{
      LineExtensionAmount:  Array<{ _: number; currencyID: string }>
      TaxExclusiveAmount:   Array<{ _: number; currencyID: string }>
      TaxInclusiveAmount:   Array<{ _: number; currencyID: string }>
      AllowanceTotalAmount: Array<{ _: number; currencyID: string }>
      PayableAmount:        Array<{ _: number; currencyID: string }>
    }>

    // ── FIELD GROUP 12: Line items ─────────────────────────
    InvoiceLine: LHDNInvoiceLine[]
  }>
}

// ------------------------------------------------------------------
// Builder input (internal DTO)
// ------------------------------------------------------------------
export interface LHDNBuilderInput {
  invoiceNumber:   string
  invoiceDate:     string      // YYYY-MM-DD
  invoiceTypeCode: '01' | '02' | '03'
  currency:        string

  supplier: {
    name:          string
    tin:           string
    brn:           string
    sst?:          string
    msic:          string
    activityDesc:  string
    phone:         string
    email?:        string
    addressLine1:  string
    addressLine2?: string
    city:          string
    postcode:      string
    stateCode:     string   // '01'..'16'
    countryCode:   string   // 'MYS'
  }

  buyer: {
    name:          string
    tin:           string
    brn?:          string
    sst?:          string
    addressLine1:  string
    addressLine2?: string
    city:          string
    postcode:      string
    stateCode:     string
    countryCode:   string
  }

  lines: Array<{
    id:            string | number
    description:   string
    qty:           number
    unitCode:      string      // 'KGM' | 'H87' | 'CR'
    unitPrice:     number
    subtotal:      number
    msicCode:      string
    classCode:     string
    sstApplicable: boolean
    sstRate:       number
    sstAmount:     number
    lineTotal:     number
    discount?:     number
  }>

  totals: {
    lineExtension:  number
    taxExclusive:   number
    taxInclusive:   number
    allowanceTotal: number
    taxAmount:      number
    payable:        number
  }

  payment?: {
    meansCode:  string
    accountNo?: string
    terms?:     string
  }
}

// Malaysian state codes for LHDN
export const MY_STATE_CODES: Record<string, string> = {
  '01': 'Johor',
  '02': 'Kedah',
  '03': 'Kelantan',
  '04': 'Melaka',
  '05': 'Negeri Sembilan',
  '06': 'Pahang',
  '07': 'Pulau Pinang',
  '08': 'Perak',
  '09': 'Perlis',
  '10': 'Selangor',
  '11': 'Terengganu',
  '12': 'Sabah',
  '13': 'Sarawak',
  '14': 'Wilayah Persekutuan Kuala Lumpur',
  '15': 'Wilayah Persekutuan Labuan',
  '16': 'Wilayah Persekutuan Putrajaya',
}

// UoM → UN/ECE unit codes
export const UNIT_CODES: Record<string, string> = {
  KG:     'KGM',
  UNIT:   'H87',
  CRATE:  'CR',
  BOX:    'BX',
  BUNDLE: 'AB',
}
