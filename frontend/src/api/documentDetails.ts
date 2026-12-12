import type { Barcode, DocumentDetails, QRBillData } from '@/types/documents'

// GET /documents/:id returns the indexed Go document, without the OpenSearch ID.
// Older responses may already use primaryDate and the combined barcodes list.
export interface DocumentSource extends Partial<DocumentDetails> {
  date?: string
  barcode?: unknown
  additionalBarcodes?: unknown[] | null
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value))
    return value as Record<string, unknown>
}

function string(value: unknown) {
  return typeof value === 'string' ? value : undefined
}

function party(value: unknown): QRBillData['creditor'] {
  const p = record(value)
  if (!p) return
  const address = [string(p.StrtNmOrAdrLine1), string(p.BldgNbOrAdrLine2)].filter(Boolean)
  return {
    name: string(p.Name ?? p.name),
    address: string(p.address) ?? (address.join(' ') || undefined),
    postalCode: string(p.PostalCode ?? p.postalCode),
    city: string(p.Town ?? p.city),
    country: string(p.CountryCode ?? p.country)
  }
}

// go-swiss-qr-bill serializes exported field names and represents a missing
// amount as null. An absent amount must remain distinct from a zero-value bill.
function qrBill(value: unknown): QRBillData | undefined {
  const bill = record(value)
  if (!bill) return
  const payment = record(bill.PaymentAmount)
  const { Base, Cents } = record(payment?.Amount) ?? {}
  const currency = string(payment?.Currency ?? bill.currency)
  const reference = record(bill.PaymentReference)
  const result: QRBillData = {
    creditor: party(bill.Creditor ?? bill.creditor),
    debtor: party(bill.UltimateDebtor ?? bill.debtor),
    iban: string(record(bill.CreditorInformation)?.IBAN ?? bill.iban),
    reference: string(reference?.Reference ?? bill.reference),
    referenceType: string(reference?.Type ?? bill.referenceType),
    additionalInformation: string(
      record(bill.AdditionalInformation)?.Unstructured ?? bill.additionalInformation
    )
  }
  if (currency && /^[A-Z]{3}$/i.test(currency)) result.currency = currency
  if (!payment && typeof bill.amount === 'number' && Number.isFinite(bill.amount)) {
    if (!currency || result.currency) result.amount = bill.amount
  } else if (
    result.currency &&
    typeof Base === 'number' &&
    Number.isSafeInteger(Base) &&
    Base >= 0 &&
    typeof Cents === 'number' &&
    Number.isInteger(Cents) &&
    Cents >= 0 &&
    Cents < 100
  ) {
    result.amount = Base + Cents / 100
  }
  return result
}

export function documentDetails(id: string, source: DocumentSource): DocumentDetails {
  const { date, barcode, additionalBarcodes, barcodes, ...details } = source
  const codes = Array.isArray(barcodes)
    ? barcodes
    : [barcode, ...(Array.isArray(additionalBarcodes) ? additionalBarcodes : [])]
  return {
    ...details,
    id,
    primaryDate: string(details.primaryDate) ?? string(date),
    barcodes: codes.flatMap((code): Barcode[] => {
      const item = record(code)
      const text = string(item?.text) ?? ''
      const bill = qrBill(item?.qr_bill ?? item?.qrBill)
      if (bill) return [{ text, qrBill: bill }]
      return text ? [{ text }] : []
    })
  }
}
