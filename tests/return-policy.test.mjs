import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_RETURN_POLICY,
  computeClientReturnRatioPct,
  evaluateReturnRequest,
  isGlobalOverrideActive,
  normalizeReturnPolicy,
} from '../lib/return-policy.ts'

test('POS Rule 1: client return ratio formula sum(retours) / (sum(ventes) + sum(retours))', () => {
  assert.equal(computeClientReturnRatioPct(0, 0), 0)
  assert.equal(computeClientReturnRatioPct(100, 900), 10)
  assert.equal(computeClientReturnRatioPct(25, 475), 5)
})

test('POS Rules 1..5 end-to-end evaluation', () => {
  const now = new Date('2026-12-02T14:00:00Z')
  const policy = normalizeReturnPolicy({
    ...DEFAULT_RETURN_POLICY,
    defaultClientMaxRatioPct: 5,
    defaultClientMonthlyCapDH: 400,
    defaultSellerDailyCapDH: 300,
    sellerDailyCaps: { '105': { dailyCapDH: 500 } },
  })

  // Excluded article (Beurre) blocked when globalOverride is OFF
  const beurreBlocked = evaluateReturnRequest({
    policy,
    clientCode: 'C100',
    sellerCode: '105',
    pendingReturnAmountDH: 50,
    items: [{ code: 'B01', designation: 'Beurre Frais 250g' }],
    context: {
      clientTotalSalesDH: 10000,
      clientTotalReturnsDH: 0,
      clientMonthlyReturnsDH: 0,
      sellerDailyReturnsDH: 0,
    },
    now,
  })
  assert.equal(beurreBlocked.allowed, false)
  assert.ok(beurreBlocked.violations.some((v) => v.code === 'EXCLUDED_ARTICLE'))

  // Global override ON -> Beurre allowed
  const policyOverride = normalizeReturnPolicy({
    ...policy,
    globalOverride: { enabled: true, expiresAt: '2026-12-03T00:00:00Z' },
  })
  assert.equal(isGlobalOverrideActive(policyOverride, now), true)
  const beurreAllowed = evaluateReturnRequest({
    policy: policyOverride,
    clientCode: 'C100',
    sellerCode: '105',
    pendingReturnAmountDH: 50,
    items: [{ code: 'B01', designation: 'Beurre Frais 250g' }],
    context: {
      clientTotalSalesDH: 10000,
      clientTotalReturnsDH: 0,
      clientMonthlyReturnsDH: 0,
      sellerDailyReturnsDH: 0,
    },
    now,
  })
  assert.equal(beurreAllowed.allowed, true)

  // Seller 105 custom cap 500 DH: 460 + 50 = 510 > 500 -> blocked
  const sellerBlocked = evaluateReturnRequest({
    policy,
    clientCode: 'C100',
    sellerCode: '105',
    pendingReturnAmountDH: 50,
    items: [{ code: '1001', designation: 'YAOURT' }],
    context: {
      clientTotalSalesDH: 10000,
      clientTotalReturnsDH: 0,
      clientMonthlyReturnsDH: 0,
      sellerDailyReturnsDH: 460,
    },
    now,
  })
  assert.equal(sellerBlocked.allowed, false)
  assert.ok(sellerBlocked.violations.some((v) => v.code === 'SELLER_DAILY_CAP_EXCEEDED'))
})

test('POS server actions and mobile screens wire return policy enforcement', () => {
  const opsSrc = fs.readFileSync(path.resolve(process.cwd(), 'lib/actions/operations.ts'), 'utf8')
  const salesSrc = fs.readFileSync(path.resolve(process.cwd(), 'lib/actions/sales.ts'), 'utf8')
  const newReturnSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/returns/new/page.tsx'), 'utf8')
  const exchangesSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/exchanges/page.tsx'), 'utf8')
  const salesNewSrc = [
    fs.readFileSync(path.resolve(process.cwd(), 'app/sales/new/page.tsx'), 'utf8'),
    fs.readFileSync(path.resolve(process.cwd(), 'hooks/useNewSaleController.ts'), 'utf8'),
  ].join('\n')

  assert.ok(opsSrc.includes('validateReturnAgainstPolicy'))
  assert.ok(salesSrc.includes('validateReturnAgainstPolicy'))
  assert.ok(newReturnSrc.includes('/api/return-policy'))
  assert.ok(newReturnSrc.includes('ReturnPolicyBanner'))
  assert.ok(exchangesSrc.includes('/api/return-policy'))
  assert.ok(salesNewSrc.includes('/api/return-policy'))
})
