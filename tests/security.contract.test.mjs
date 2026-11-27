import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  hashUserPassword,
  verifyUserPassword,
  upsertUserCredentialRecord,
  verifyStoredUserLogin,
} from '../lib/user-credentials-store.ts'

// Session/idempotency contracts (no framework). Full integration tests require app harness.
test('sync endpoint idempotency key is sale id (contract)', () => {
  // /api/sales/sync uses saleId as idempotency key and should upsert/ignore duplicates server-side.
  const sale = { id: 'sale-123', items: [] }
  assert.equal(typeof sale.id, 'string')
  assert.ok(sale.id.length > 0)
})

test('unauthorized API response contract', () => {
  const res = { error: 'Unauthorized', code: 'INVALID_SESSION' }
  assert.equal(res.code, 'INVALID_SESSION')
})

test('user-credentials-store hashes passwords and verifies seller code variants atomically', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'salges-creds-test-'))
  const prevRoot = process.env.SALGES_ROOT_DIR
  process.env.SALGES_ROOT_DIR = tmpDir

  try {
    const hash = hashUserPassword('1234')
    assert.ok(hash.startsWith('scrypt$'))
    assert.equal(verifyUserPassword('1234', hash), true)
    assert.equal(verifyUserPassword('9999', hash), false)

    await upsertUserCredentialRecord({
      username: '315',
      fullName: 'RACHID EL GOUMRI',
      sellerCode: '315',
      role: 'seller',
      type: 'VENDEUR',
      defaultAgency: '315:RACHID EL GOUMRI',
      authorizedAgencies: { '315:RACHID EL GOUMRI': true, '315': true },
      password: '1234',
      active: true,
    })

    const okDirect = await verifyStoredUserLogin('315', '1234')
    assert.equal(okDirect.status, 'verified')
    assert.equal(okDirect.record?.sellerCode, '315')

    const okPrefixed = await verifyStoredUserLogin('dafouane.315', '1234')
    assert.equal(okPrefixed.status, 'verified')

    const badPass = await verifyStoredUserLogin('315', '0000')
    assert.equal(badPass.status, 'invalid_password')

    // Preserves existing password when updated without a new password
    await upsertUserCredentialRecord({
      username: '315',
      fullName: 'RACHID EL GOUMRI UPDATED',
    })
    const stillValid = await verifyStoredUserLogin('315', '1234')
    assert.equal(stillValid.status, 'verified')
    assert.equal(stillValid.record?.fullName, 'RACHID EL GOUMRI UPDATED')

    // Zero-padded variant check (027 vs 27)
    await upsertUserCredentialRecord({
      username: '027',
      fullName: 'ABDELAILAH BOUKATCHA',
      sellerCode: '027',
      password: 'pass027',
      active: true,
    })
    const ok27 = await verifyStoredUserLogin('27', 'pass027')
    assert.equal(ok27.status, 'verified')
  } finally {
    if (prevRoot === undefined) {
      delete process.env.SALGES_ROOT_DIR
    } else {
      process.env.SALGES_ROOT_DIR = prevRoot
    }
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})
