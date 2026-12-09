import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs/promises'
import { evaluateClientCredit } from '../lib/credit/creditManager.ts'
import { createSellerSession, verifySellerSessionToken } from '../lib/auth/seller-session.ts'
import { writeJsonAtomically, readJsonSafely } from '../lib/shared-paths.ts'

test('evaluateClientCredit enforces cash-only, blocked, and credit limit rules', () => {
  const cashOnly = evaluateClientCredit({ balance: 0, credit_limit: 5000, is_cash_only: true }, 100)
  assert.equal(cashOnly.status, 'CASH_ONLY')
  assert.equal(cashOnly.canSellOnCredit, false)
  assert.equal(cashOnly.isBlocked, true)

  const blocked = evaluateClientCredit({ balance: 0, credit_limit: 5000, is_credit_blocked: true }, 100)
  assert.equal(blocked.status, 'BLOCKED')
  assert.equal(blocked.canSellOnCredit, false)

  const overLimit = evaluateClientCredit({ balance: 800, credit_limit: 1000 }, 250)
  assert.equal(overLimit.status, 'OVER_LIMIT')
  assert.equal(overLimit.canSellOnCredit, false)
  assert.equal(overLimit.overdueAmount, 50)

  const ok = evaluateClientCredit({ balance: 200, credit_limit: 1000 }, 100)
  assert.equal(ok.status, 'OK')
  assert.equal(ok.canSellOnCredit, true)
  assert.equal(ok.newBalanceAfterSale, 300)
})

test('seller-session signs and verifies tokens and rejects tampered tokens', () => {
  const { token, session } = createSellerSession({
    seller: { id: 'seller-1', full_name: 'Test Seller', seller_code: '105' },
    agency: { id: 'ag-1', code: '105', name: 'Nador' },
    permissions: { can_sell: true },
    maxAgeSeconds: 3600,
  })

  const verified = verifySellerSessionToken(token)
  assert.ok(verified)
  assert.equal(verified.seller.id, session.seller.id)
  assert.equal(verified.seller.seller_code, '105')

  const [payload, sig] = token.split('.')
  const tampered = `${payload}.${sig.slice(0, -1)}${sig.endsWith('a') ? 'b' : 'a'}`
  assert.equal(verifySellerSessionToken(tampered), null)
})

test('writeJsonAtomically serializes concurrent writes safely', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'salges-pos-lock-'))
  const filePath = path.join(tmpDir, 'concurrent.json')
  try {
    await Promise.all(
      Array.from({ length: 10 }, (_, idx) => writeJsonAtomically(filePath, { step: idx }))
    )
    const finalData = await readJsonSafely(filePath, { step: -1 })
    assert.equal(typeof finalData.step, 'number')
    assert.ok(finalData.step >= 0 && finalData.step < 10)
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})
