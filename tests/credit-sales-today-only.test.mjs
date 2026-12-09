import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  filterOldCreditClients,
  filterTodaySettledSalesHistory,
  filterTodayUnsettledCreditSales,
  getClientOldCreditSummary,
  getInvoicePaidAmount,
  getInvoiceRemainingAmount,
  isCreditInvoiceFullySettled,
} from '../lib/credit-sales.ts'
import { resolvePosHeaderMeta } from '../lib/pos-header-meta.ts'

const TODAY = '2026-12-06'
const YESTERDAY = '2026-12-05'

test('filterTodayUnsettledCreditSales keeps only today unsettled CREDIT invoices', () => {
  const sales = [
    {
      id: 'sale-today-unpaid',
      invoice_number: 'BL-001',
      total: 300,
      reg_amount: 0,
      payment_method: 'CREDIT',
      created_at: `${TODAY}T09:30:00`,
      client: { id: 'c1', name: 'Client A', code: 'C001', balance: 300 },
    },
    {
      id: 'sale-today-partial',
      invoice_number: 'BL-002',
      total: 400,
      reg_amount: 150,
      payment_method: 'CREDIT',
      created_at: `${TODAY}T10:15:00`,
      client: { id: 'c2', name: 'Client B', code: 'C002', balance: 500 },
    },
    {
      id: 'sale-today-settled-reg',
      invoice_number: 'BL-003',
      total: 250,
      reg_amount: 250,
      payment_method: 'CREDIT',
      created_at: `${TODAY}T11:00:00`,
      client: { id: 'c3', name: 'Client C', code: 'C003', balance: 600 },
    },
    {
      id: 'sale-today-settled-balance-zero',
      invoice_number: 'BL-004',
      total: 180,
      reg_amount: 0,
      payment_method: 'CREDIT',
      created_at: `${TODAY}T11:30:00`,
      client: { id: 'c4', name: 'Client D', code: 'C004', balance: 0 },
    },
    {
      id: 'sale-yesterday-credit',
      invoice_number: 'BL-005',
      total: 500,
      reg_amount: 0,
      payment_method: 'CREDIT',
      created_at: `${YESTERDAY}T16:00:00`,
      client: { id: 'c5', name: 'Client E', code: 'C005', balance: 500 },
    },
    {
      id: 'sale-today-cash',
      invoice_number: 'BL-006',
      total: 120,
      reg_amount: 120,
      payment_method: 'ESPECE',
      created_at: `${TODAY}T12:00:00`,
      client: { id: 'c6', name: 'Client F', code: 'C006', balance: 0 },
    },
    {
      id: 'sale-today-cancelled',
      invoice_number: 'BL-007',
      total: 200,
      reg_amount: 0,
      payment_method: 'CREDIT',
      cancelled: true,
      created_at: `${TODAY}T12:30:00`,
      client: { id: 'c7', name: 'Client G', code: 'C007', balance: 200 },
    },
  ]

  const result = filterTodayUnsettledCreditSales(sales, { todayDate: TODAY })
  assert.deepEqual(
    result.map((s) => s.id),
    ['sale-today-unpaid', 'sale-today-partial']
  )

  assert.equal(getInvoiceRemainingAmount(sales[0]), 300)
  assert.equal(getInvoiceRemainingAmount(sales[1]), 250)
  assert.equal(isCreditInvoiceFullySettled(sales[2]), true)
  assert.equal(isCreditInvoiceFullySettled(sales[3]), true)
})

test('local settlement hides invoice immediately once fully settled without double-counting', () => {
  const sale = {
    id: 'sale-100',
    invoice_number: 'BL-100',
    total: 200,
    reg_amount: 50,
    payment_method: 'CREDIT',
    created_at: `${TODAY}T08:45:00`,
    client: { id: 'c10', name: 'Client X', code: 'C010', balance: 700 },
  }

  // Partial local settlement matching server reg_amount does not double count
  const partialSettlement = [
    { saleId: 'sale-100', invoiceNumber: 'BL-100', paidAmount: 50, invoicePaidAfter: 50 },
  ]
  assert.equal(getInvoicePaidAmount(sale, partialSettlement), 50)
  assert.equal(getInvoiceRemainingAmount(sale, partialSettlement), 150)
  assert.equal(
    filterTodayUnsettledCreditSales([sale], {
      todayDate: TODAY,
      settlements: partialSettlement,
    }).length,
    1
  )

  // Full settlement of this invoice (even though client still has 500 DH old debt)
  const fullSettlement = [
    { saleId: 'sale-100', invoiceNumber: 'BL-100', paidAmount: 150, invoicePaidAfter: 200 },
    ...partialSettlement,
  ]
  assert.equal(getInvoiceRemainingAmount(sale, fullSettlement), 0)
  assert.equal(isCreditInvoiceFullySettled(sale, fullSettlement), true)
  assert.equal(
    filterTodayUnsettledCreditSales([sale], {
      todayDate: TODAY,
      settlements: fullSettlement,
    }).length,
    0
  )
})

test('/sales/credit page shows the shared record date bar, hides settled invoices, and links to /sales/history', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'app/sales/credit/page.tsx'),
    'utf8'
  )
  assert.ok(src.includes('<RecordDateBar'), 'credit page must show the shared record date bar (Journal des Trajets style)')
  assert.ok(src.includes('selectedDate'), 'credit page must filter by the selected date')
  assert.ok(src.includes('filterTodayUnsettledCreditSales'), 'credit page must filter unsettled credit sales')
  assert.ok(src.includes('sale_id:'), 'credit page must pass sale_id to /api/payments')
  assert.ok(src.includes('invoice_number:'), 'credit page must pass invoice_number to /api/payments')
  assert.ok(src.includes('href="/sales/history"'), 'credit page must link to /sales/history')
  assert.equal(resolvePosHeaderMeta('/sales/credit', true).code, 'CRED')
})

test('filterTodaySettledSalesHistory keeps only today cash, cheque, and fully settled credit invoices', () => {
  const sales = [
    {
      id: 'cash-today',
      invoice_number: 'BL-201',
      total: 150,
      reg_amount: 150,
      payment_method: 'ESPECE',
      created_at: `${TODAY}T08:30:00`,
      client: { id: 'c1', name: 'Client A', code: 'C001', balance: 0 },
    },
    {
      id: 'cheque-today',
      invoice_number: 'BL-202',
      total: 350,
      reg_amount: 350,
      payment_method: 'CHEQ/EFF',
      created_at: `${TODAY}T09:15:00`,
      client: { id: 'c2', name: 'Client B', code: 'C002', balance: 0 },
    },
    {
      id: 'credit-settled-today',
      invoice_number: 'BL-203',
      total: 220,
      reg_amount: 220,
      payment_method: 'CREDIT',
      created_at: `${TODAY}T10:00:00`,
      client: { id: 'c3', name: 'Client C', code: 'C003', balance: 400 },
    },
    {
      id: 'credit-unpaid-today',
      invoice_number: 'BL-204',
      total: 280,
      reg_amount: 0,
      payment_method: 'CREDIT',
      created_at: `${TODAY}T10:30:00`,
      client: { id: 'c4', name: 'Client D', code: 'C004', balance: 280 },
    },
    {
      id: 'credit-partial-today',
      invoice_number: 'BL-205',
      total: 300,
      reg_amount: 100,
      payment_method: 'CREDIT',
      created_at: `${TODAY}T11:00:00`,
      client: { id: 'c5', name: 'Client E', code: 'C005', balance: 200 },
    },
    {
      id: 'cash-yesterday',
      invoice_number: 'BL-206',
      total: 180,
      reg_amount: 180,
      payment_method: 'ESPECE',
      created_at: `${YESTERDAY}T15:00:00`,
      client: { id: 'c6', name: 'Client F', code: 'C006', balance: 0 },
    },
  ]

  const all = filterTodaySettledSalesHistory(sales, { todayDate: TODAY })
  assert.deepEqual(
    all.map((s) => s.id),
    ['cash-today', 'cheque-today', 'credit-settled-today']
  )

  const cashOnly = filterTodaySettledSalesHistory(sales, {
    todayDate: TODAY,
    paymentFilter: 'ESPECE',
  })
  assert.deepEqual(
    cashOnly.map((s) => s.id),
    ['cash-today']
  )

  const chequeOnly = filterTodaySettledSalesHistory(sales, {
    todayDate: TODAY,
    paymentFilter: 'CHEQ/EFF',
  })
  assert.deepEqual(
    chequeOnly.map((s) => s.id),
    ['cheque-today']
  )

  const settledCreditOnly = filterTodaySettledSalesHistory(sales, {
    todayDate: TODAY,
    paymentFilter: 'CREDIT',
  })
  assert.deepEqual(
    settledCreditOnly.map((s) => s.id),
    ['credit-settled-today']
  )

  // Local settlement moves a partial credit invoice into sales history once fully paid
  const afterLocalSettlement = filterTodaySettledSalesHistory(sales, {
    todayDate: TODAY,
    settlements: [
      { saleId: 'credit-partial-today', invoiceNumber: 'BL-205', paidAmount: 200, invoicePaidAfter: 300 },
    ],
  })
  assert.deepEqual(
    afterLocalSettlement.map((s) => s.id),
    ['cash-today', 'cheque-today', 'credit-settled-today', 'credit-partial-today']
  )
})

test('/sales/history page shows the shared record date bar and uses filterTodaySettledSalesHistory', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'app/sales/history/page.tsx'),
    'utf8'
  )
  assert.ok(src.includes('<RecordDateBar'), 'sales history page must show the shared record date bar (Journal des Trajets style)')
  assert.ok(src.includes('selectedDate'), 'sales history page must filter by the selected date')
  assert.ok(
    src.includes('filterTodaySettledSalesHistory'),
    'sales history page must filter cash, cheque, and settled credit invoices for the selected date'
  )
  assert.ok(src.includes('href="/sales/credit"'), 'sales history page must link to /sales/credit')
})

test('filterOldCreditClients keeps ONLY clients with old credit balance > 0 (excluding today credit)', () => {
  const clients = [
    { id: 'c1', code: 'C001', name: 'Old Only', balance: 450 },
    { id: 'c2', code: 'C002', name: 'Today Credit Only', balance: 200 },
    { id: 'c3', code: 'C003', name: 'Old + Today Credit', balance: 700 },
    { id: 'c4', code: 'C004', name: 'Zero Balance', balance: 0 },
    { id: 'c5', code: 'C005', name: 'Negative Balance', balance: -50 },
  ]

  const todaySales = [
    {
      id: 's1',
      invoice_number: 'BL-301',
      total: 200,
      reg_amount: 0,
      payment_method: 'CREDIT',
      created_at: `${TODAY}T09:00:00`,
      client: { id: 'c2', code: 'C002', name: 'Today Credit Only', balance: 200 },
    },
    {
      id: 's2',
      invoice_number: 'BL-302',
      total: 200,
      reg_amount: 0,
      payment_method: 'CREDIT',
      created_at: `${TODAY}T10:00:00`,
      client: { id: 'c3', code: 'C003', name: 'Old + Today Credit', balance: 700 },
    },
    // Yesterday's credit invoice must NOT be subtracted from old credit
    {
      id: 's3',
      invoice_number: 'BL-303',
      total: 450,
      reg_amount: 0,
      payment_method: 'CREDIT',
      created_at: `${YESTERDAY}T16:00:00`,
      client: { id: 'c1', code: 'C001', name: 'Old Only', balance: 450 },
    },
  ]

  const entries = filterOldCreditClients(clients, todaySales, { todayDate: TODAY })
  assert.deepEqual(
    entries.map((e) => ({ id: e.client.id, old: e.oldCreditBalance, today: e.todayCreditBalance })),
    [
      { id: 'c3', old: 500, today: 200 },
      { id: 'c1', old: 450, today: 0 },
    ]
  )

  // Client whose only debt is today's credit has oldCreditBalance === 0
  const c2Summary = getClientOldCreditSummary(clients[1], todaySales, { todayDate: TODAY })
  assert.equal(c2Summary.oldCreditBalance, 0)
  assert.equal(c2Summary.todayCreditBalance, 200)
})

test('/caisse/collection page enforces old credit > 0 only and removes all-clients toggle', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'app/caisse/collection/page.tsx'),
    'utf8'
  )
  assert.ok(src.includes('filterOldCreditClients'), 'collection page must use filterOldCreditClients')
  assert.ok(!src.includes('setDebtorsOnly'), 'collection page must not allow showing zero-balance clients')
  assert.ok(src.includes('href="/sales/credit"'), 'collection page must link to /sales/credit for today credit')
})
