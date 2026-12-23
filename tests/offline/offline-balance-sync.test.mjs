import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeOfflineBalanceDelta,
  classifyOfflineSale,
  describeOfflineSaleType,
} from '@/lib/offline/offline-balance-utils'

test('offline-balance: cash sale (paid >= total) yields zero balance delta', () => {
  // نقدي كامل: paid >= total
  assert.equal(computeOfflineBalanceDelta({ total: 170, paid: 170 }), 0)
  assert.equal(computeOfflineBalanceDelta({ total: 100, paid: 150 }), 0) // مع تغيير
  assert.equal(computeOfflineBalanceDelta({ total: 0, paid: 0 }), 0)
})

test('offline-balance: full credit sale (paid = 0) yields total as balance delta', () => {
  // آجل كامل: paid = 0
  assert.equal(computeOfflineBalanceDelta({ total: 170, paid: 0 }), 170)
  assert.equal(computeOfflineBalanceDelta({ total: 500, paid: 0 }), 500)
})

test('offline-balance: partial sale (0 < paid < total) yields total - paid', () => {
  // دفع جزئي: 0 < paid < total
  assert.equal(computeOfflineBalanceDelta({ total: 170, paid: 50 }), 120)
  assert.equal(computeOfflineBalanceDelta({ total: 100, paid: 30 }), 70)
  assert.equal(computeOfflineBalanceDelta({ total: 100, paid: 99 }), 1)
})

test('offline-balance: collection subtracts amount from balance (negative delta)', () => {
  // تحصيل: نمرر المبلغ المحصّل في `paid` مع isCollection=true
  assert.equal(computeOfflineBalanceDelta({ total: 0, paid: 100, isCollection: true }), -100)
  assert.equal(computeOfflineBalanceDelta({ total: 0, paid: 50, isCollection: true }), -50)
  assert.equal(computeOfflineBalanceDelta({ total: 0, paid: 0, isCollection: true }), 0)
})

test('offline-balance: edge cases - undefined/negative handled safely', () => {
  // قيم حدّية: نمرر قيماً قد تكون NaN أو سالبة، الدالة تتعامل معها بـ Math.max(0, ...)
  assert.equal(computeOfflineBalanceDelta({ total: 100, paid: -10 }), 110) // paid سالب ← total - (-10) = 110
  assert.equal(computeOfflineBalanceDelta({ total: -50, paid: 0 }), 0) // total سالب ← max(0, -50) = 0
  assert.equal(computeOfflineBalanceDelta({ total: NaN, paid: 0 }), 0) // NaN ← max(0, NaN) = 0
})

test('offline-balance: classifyOfflineSale returns correct type', () => {
  assert.equal(classifyOfflineSale(170, 170), 'cash')
  assert.equal(classifyOfflineSale(100, 150), 'cash')
  assert.equal(classifyOfflineSale(170, 0), 'credit')
  assert.equal(classifyOfflineSale(170, 50), 'partial')
  assert.equal(classifyOfflineSale(100, 30), 'partial')
  assert.equal(classifyOfflineSale(100, 99), 'partial')
})

test('offline-balance: describeOfflineSaleType maps types to Arabic labels', () => {
  assert.equal(describeOfflineSaleType('cash'), 'نقدي كامل')
  assert.equal(describeOfflineSaleType('credit'), 'آجل كامل')
  assert.equal(describeOfflineSaleType('partial'), 'دفع جزئي')
  assert.equal(describeOfflineSaleType('collection'), 'تحصيل')
})

test('offline-balance: no double-counting when sync replays — balance delta is idempotent per operation', () => {
  // محاكاة: نفس العملية تُمرّر مرتين لا تضاعف الرصيد لأن الدالة نقية ولا تحتفظ بحالة
  const delta1 = computeOfflineBalanceDelta({ total: 170, paid: 50 }) // 120
  const delta2 = computeOfflineBalanceDelta({ total: 170, paid: 50 }) // 120
  assert.equal(delta1, delta2)

  // التحصيل أيضاً
  const coll1 = computeOfflineBalanceDelta({ total: 0, paid: 100, isCollection: true })
  const coll2 = computeOfflineBalanceDelta({ total: 0, paid: 100, isCollection: true })
  assert.equal(coll1, -100)
  assert.equal(coll2, -100)
})

test('offline-balance: collection reduces client balance (offline queue simulation)', () => {
  // محاكاة طابور التحصيل أوفلاين: الرصيد الحالي 500، التحصيل 120 → الرصيد الجديد 380
  const currentBalance = 500
  const collected = 120
  const delta = computeOfflineBalanceDelta({ total: 0, paid: collected, isCollection: true })
  assert.equal(delta, -collected)
  const newBalance = Math.max(0, currentBalance + delta)
  assert.equal(newBalance, 380)
})

test('offline-balance: collection cannot reduce balance below zero', () => {
  // الرصيد الحالي 50، التحصيل 200 → لا يمكن أن يصبح الرصيد سالباً
  const currentBalance = 50
  const collected = 200
  const delta = computeOfflineBalanceDelta({ total: 0, paid: collected, isCollection: true })
  const newBalance = Math.max(0, currentBalance + delta)
  assert.equal(newBalance, 0)
})

test('offline-balance: cash sale with change does not affect client balance', () => {
  // بيع نقدي مع تغيير: total=100, paid=150 → delta=0 (لا يؤثر على رصيد الزبون)
  assert.equal(computeOfflineBalanceDelta({ total: 100, paid: 150 }), 0)
})

test('offline-balance: partial credit sale affects balance by remaining amount', () => {
  // بيع جزئي آجل: total=200, paid=80 → delta=120 (يُضاف لرصيد الزبون)
  assert.equal(computeOfflineBalanceDelta({ total: 200, paid: 80 }), 120)
})