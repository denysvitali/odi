import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../client'
import { documentDetails } from '../documentDetails'

afterEach(() => vi.restoreAllMocks())

it('adapts indexed document fields and nested Swiss QR bills at the API boundary', async () => {
  window._settings = { apiUrl: 'https://api.test/api/v1', opensearchUrl: '' }
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    Response.json({
      title: 'Synthetic invoice',
      date: '2026-02-01T00:00:00Z',
      barcode: {
        text: '',
        qr_bill: {
          CreditorInformation: { IBAN: 'TEST' },
          Creditor: { Name: 'Example', StrtNmOrAdrLine1: 'Street', BldgNbOrAdrLine2: '1' },
          UltimateDebtor: { Name: 'Customer', PostalCode: '1000', Town: 'Town' },
          PaymentAmount: { Amount: { Base: 12, Cents: 5 }, Currency: 'CHF' },
          PaymentReference: { Reference: 'ABC', Type: 'SCOR' },
          AdditionalInformation: { Unstructured: 'Test' }
        }
      },
      additionalBarcodes: [{ text: 'sample', qr_bill: null }]
    })
  )
  const doc = await api.getDocumentDetails('test/scan_1')
  expect(fetch.mock.calls[0][0]).toBe('https://api.test/api/v1/documents/test%2Fscan_1')
  expect(doc).toMatchObject({
    id: 'test/scan_1',
    title: 'Synthetic invoice',
    primaryDate: '2026-02-01T00:00:00Z',
    barcodes: [
      {
        qrBill: {
          iban: 'TEST',
          creditor: { name: 'Example', address: 'Street 1' },
          debtor: { name: 'Customer', postalCode: '1000', city: 'Town' },
          amount: 12.05,
          currency: 'CHF',
          reference: 'ABC',
          referenceType: 'SCOR',
          additionalInformation: 'Test'
        }
      },
      { text: 'sample' }
    ]
  })
})

it('preserves normalized fields and handles absent or malformed codes', () => {
  const details = {
    id: 'scan_1',
    primaryDate: '2026-01-01',
    barcodes: [{ text: '', qrBill: { iban: 'TEST', amount: 0, currency: 'EUR' } }]
  }
  expect(documentDetails(details.id, details)).toEqual(details)
  expect(documentDetails('scan_1', { additionalBarcodes: null }).barcodes).toEqual([])
  const doc = documentDetails('scan_1', {
    barcode: { qr_bill: { PaymentAmount: { Currency: 'CHF', Amount: null } } },
    additionalBarcodes: [
      null,
      { text: {} },
      { qr_bill: { PaymentAmount: { Amount: { Base: 9, Cents: 0 }, Currency: '?' } } }
    ]
  })
  expect(doc.barcodes).toHaveLength(2)
  expect(doc.barcodes?.map((b) => b.qrBill?.amount)).toEqual([undefined, undefined])
})
