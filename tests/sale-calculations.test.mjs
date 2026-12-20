import test from 'node:test'
import assert from 'node:assert/strict'

import {
  calculateChangeBreakdown,
  computeCartGrossTotal,
  computeColisageUnits,
  computeExchangeTotal,
  computeLineTotal,
  computeNetInvoiceTotal,
  computePaymentSettlement,
  computeUnitPrice,
  fmtCartonsUnits,
  fmtPu,
  isFreshMilkProduct,
  nearbyRadiusFor,
  splitUnitsToColisage,
} from '@/lib/sales/sale-calculations'

test('sale-calculations: unit price applies 10% wholesale discount for gros only', () => {
  assert.equal(computeUnitPrice(3.7, 'detail'), 3.7)
  assert.equal(computeUnitPrice(10, 'gros'), 9)
  assert.equal(computeUnitPrice(3.7, 'gros'), 3.33)
})

test('sale-calculations: colisage conversion cartons x packaging_qty + units', () => {
  assert.equal(computeColisageUnits(2, 5, 12), 29)
  assert.equal(computeColisageUnits(3, 0, 24), 72)
  assert.equal(computeColisageUnits(-1, 4, 12), 4)
  assert.deepEqual(splitUnitsToColisage(29, 12), { cartons: 2, units: 5 })
  assert.deepEqual(splitUnitsToColisage(7, 1), { cartons: 0, units: 7 })
  assert.equal(fmtCartonsUnits(29, 12, true), '2 الصندوق 5 حبة')
  assert.equal(fmtCartonsUnits(29, 12, false), '2 التغليف 5 U')
})

test('sale-calculations: line discounts, gross cart, in-sale exchange, and net invoice total', () => {
  assert.equal(computeLineTotal(24, 3.7, 0), 88.8)
  assert.equal(computeLineTotal(10, 10, 15), 85)
  assert.equal(computeLineTotal(10, 10, 120), 0) // clamped at 100%

  const gross = computeCartGrossTotal([
    { quantity: 24, unitPrice: 3.7, discount: 0 }, // 88.80
    { quantity: 10, unitPrice: 10, discount: 10 }, // 90.00
  ])
  assert.equal(gross, 178.8)

  const exchange = computeExchangeTotal([
    { quantity: 4, unitPrice: 2.2 }, // 8.80
  ])
  assert.equal(exchange, 8.8)

  assert.equal(computeNetInvoiceTotal(gross, exchange), 170)
  assert.equal(computeNetInvoiceTotal(50, 80), 0) // clamped >= 0
})

test('sale-calculations: payment settlement for ESPECE, CHEQ/EFF, and CREDIT', () => {
  // Cash with change
  assert.deepEqual(computePaymentSettlement(170, 'ESPECE', 200), {
    effectiveReg: 170,
    balanceDue: 0,
    changeToReturn: 30,
  })
  // Cash partial
  assert.deepEqual(computePaymentSettlement(170, 'ESPECE', 100), {
    effectiveReg: 100,
    balanceDue: 70,
    changeToReturn: 0,
  })
  // Cheque full
  assert.deepEqual(computePaymentSettlement(170, 'CHEQ/EFF', 170), {
    effectiveReg: 170,
    balanceDue: 0,
    changeToReturn: 0,
  })
  // Credit full (0 paid) & partial advance (50 paid)
  assert.deepEqual(computePaymentSettlement(170, 'CREDIT', 0), {
    effectiveReg: 0,
    balanceDue: 170,
    changeToReturn: 0,
  })
  assert.deepEqual(computePaymentSettlement(170, 'CREDIT', 50), {
    effectiveReg: 50,
    balanceDue: 120,
    changeToReturn: 0,
  })
})

test('sale-calculations: change breakdown, formatting, milk detection, and GPS radius', () => {
  assert.deepEqual(calculateChangeBreakdown(137.5), [
    { value: 100, count: 1 },
    { value: 20, count: 1 },
    { value: 10, count: 1 },
    { value: 5, count: 1 },
    { value: 2, count: 1 },
    { value: 0.5, count: 1 },
  ])
  assert.equal(fmtPu(3.7), '3,70')
  assert.equal(fmtPu(3), '3,00')
  assert.equal(fmtPu(3.4858), '3,4858')
  assert.equal(isFreshMilkProduct({ code: '1010', designation: 'SALIM' }), true)
  assert.equal(isFreshMilkProduct({ code: '1290', designation: 'DANETTE CHOC' }), false)
  assert.equal(nearbyRadiusFor(40), 150)
  assert.equal(nearbyRadiusFor(220), 220)
  assert.equal(nearbyRadiusFor(900), 300)
})
