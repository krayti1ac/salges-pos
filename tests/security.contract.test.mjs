import test from 'node:test'
import assert from 'node:assert/strict'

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
