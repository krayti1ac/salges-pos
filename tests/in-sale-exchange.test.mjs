import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'

const rootDir = path.resolve(import.meta.dirname, '..')

test('thermalPrinter formats Total Brut, Change deduit, and Net a Payer when exchangeItems exist', async () => {
  const { generateReceiptText } = await import('../lib/print/thermalPrinter.ts')
  const receipt = generateReceiptText({
    invoiceNumber: 'BL105-001234',
    header: 'SALGES — Distribution & POS',
    clientCode: 'C042',
    clientName: 'EPICERIE RIF',
    items: [
      {
        code: '1010',
        designation: 'LP SALIM ELO 47CL',
        quantity: 100,
        unitPrice: 5.0,
        total: 500.0,
      },
    ],
    exchangeItems: [
      {
        code: '1160',
        designation: 'JAMILA GRENADINE 165G',
        quantity: 4,
        unitPrice: 2.2,
        total: 8.8,
        reason: 'DLC / Périmé',
      },
    ],
    grossTotal: 500.0,
    exchangeTotal: 8.8,
    totalArticles: 100,
    total: 491.2,
    discount: 0,
    paymentMethod: 'ESPECE',
    paymentAmount: 491.2,
    balanceDue: 0,
    sellerCode: '105',
    sellerName: 'SAID KENCHOUR',
    date: '27/11/2026',
    time: '10:30:00',
    footer: 'Merci',
  })

  assert.match(receipt, /CHANGE \/ AVARIES/)
  assert.match(receipt, /Total Brut/)
  assert.match(receipt, /Change deduit/)
  assert.match(receipt, /Net a Payer/)
  assert.match(receipt, /491[,.]2/)
})

test('WhatsApp receipt builder includes Change deduction in French and Arabic', async () => {
  const { buildInvoiceWhatsAppMessage } = await import('../lib/whatsapp.ts')
  const invoice = {
    id: 'sale-1',
    invoice_number: 'BL105-999',
    header: 'SALGES',
    seller: { id: 's1', agency_id: 'a1', full_name: 'SAID KENCHOUR', seller_code: '105', phone: null },
    client: {
      id: 'c1',
      agency_id: 'a1',
      sector_id: null,
      code: '015',
      name: 'HANOUT NADOR',
      phone: '0612345678',
      ice: null,
      address: null,
      balance: 0,
      prix_type: 'detail',
      notes: null,
      is_active: true,
      created_at: '',
      updated_at: '',
    },
    items: [
      {
        id: 'i1',
        sale_id: 'sale-1',
        product_id: 'prod-1010',
        quantity: 100,
        unit_price: 5.0,
        discount: 0,
        total: 500.0,
        product: { code: '1010', designation: 'LP SALIM ELO 47CL', ref: 'C1035' },
      },
    ],
    exchange_items: [
      {
        id: 'ex-1',
        product_id: 'prod-1160',
        code: '1160',
        designation: 'JAMILA GRENADINE 165G',
        quantity: 10,
        unit_price: 2.0,
        total: 20.0,
        reason: 'DLC / Périmé',
      },
    ],
    gross_total: 500.0,
    exchange_total: 20.0,
    total: 480.0,
    discount: 0,
    reg_amount: 480.0,
    balance_due: 0,
    payment_method: 'ESPECE',
    check_number: null,
    due_date: null,
    payment: { method: 'ESPECE', regAmount: 480.0, total: 480.0, balanceDue: 0 },
    created_at: '2026-11-27T10:00:00Z',
  }

  const msgFr = buildInvoiceWhatsAppMessage(invoice, false)
  assert.match(msgFr, /Change Déduit:.*-20\.00 DH/)
  assert.match(msgFr, /NET À PAYER:.*480\.00 DH/)

  const msgAr = buildInvoiceWhatsAppMessage(invoice, true)
  assert.match(msgAr, /قيمة التبديل المخصومة:.*-20\.00 DH/)
  assert.match(msgAr, /الصافي للأداء.*480\.00 DH/)
})

test('In-sale exchange invariants across shared-truck-store, sales, operations, and sync API', async () => {
  const storeSrc = await fs.readFile(path.join(rootDir, 'lib/shared-truck-store.ts'), 'utf8')
  assert.match(storeSrc, /kind === 'RETURN_DAMAGED' \? cur\.stock : Math\.max\(0, cur\.stock \+ deltaStock\)/)

  const salesSrc = await fs.readFile(path.join(rootDir, 'lib/actions/sales.ts'), 'utf8')
  assert.match(salesSrc, /grossTotal - baseDiscount - exchangeTotal/)
  assert.match(salesSrc, /deductedFromInvoice: true/)
  assert.match(salesSrc, /adjustSharedTruckStockMovement/)

  const opsSrc = await fs.readFile(path.join(rootDir, 'lib/actions/operations.ts'), 'utf8')
  assert.match(opsSrc, /readSharedPosOperations\(sellerCtx\.sellerCode\)/)
  assert.match(opsSrc, /op\.opType === 'EXCHANGE'/)

  const syncSrc = await fs.readFile(path.join(rootDir, 'app/api/sales/sync/route.ts'), 'utf8')
  assert.match(syncSrc, /exchangeItems: parsedExchangeItems/)
  assert.match(syncSrc, /exchangeTotal: Number\(exchangeTotal\) \|\| 0/)
})
