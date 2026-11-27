import test from 'node:test'
import assert from 'node:assert/strict'

// Contract: session token shape is base64urlPayload.base64urlSignature (2 parts).
test('seller session token format contract', () => {
  const sample = 'eyJ2IjoxLCJpYXQiOjEsImV4cCI6MiwiZGF0YSI6e319.abcDEF012-_'
  const parts = sample.split('.')
  assert.equal(parts.length, 2)
  assert.match(parts[0], /^[A-Za-z0-9_-]+$/)
  assert.match(parts[1], /^[A-Za-z0-9_-]+$/)
})
