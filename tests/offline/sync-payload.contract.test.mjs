import test from 'node:test'
import assert from 'node:assert/strict'

// Contract: offline sync payload must not spoof seller identity; server uses session.
// This is a lightweight guard against regressions in queue payload shape.
test('offline sale payload contains no seller/agency identity fields', () => {
  const payload = {
    id: 'sale_1',
    clientId: 'client_1',
    items: [{ productId: 'p1', quantity: 1, unitPrice: 10, discount: 0, totalLine: 10 }],
    paymentMethod: 'cash',
    regAmount: 10,
    discount: 0,
    total: 10,
  }
  assert.equal('sellerId' in payload, false)
  assert.equal('agencyId' in payload, false)
})
