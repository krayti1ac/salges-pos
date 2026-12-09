import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const rootDir = path.resolve(import.meta.dirname, '..')

async function readPosFile(relPath) {
  return fs.readFile(path.join(rootDir, relPath), 'utf8')
}

test('SALGES_pos actions wire resilient shared-truck-store for offline/hybrid execution', async () => {
  const salesSrc = await readPosFile('lib/actions/sales.ts')
  assert.match(salesSrc, /deductSharedTruckStockForSale/)
  assert.match(salesSrc, /recordSharedPosSaleAndClientBalance/)
  assert.match(salesSrc, /readSharedPosSales/)
  assert.match(salesSrc, /readSharedPosOperations/)

  const invSrc = await readPosFile('lib/actions/inventory.ts')
  assert.match(invSrc, /getSharedSellerTruckItems/)
  assert.match(invSrc, /adjustSharedTruckStockMovement/)

  const opsSrc = await readPosFile('lib/actions/operations.ts')
  assert.match(opsSrc, /appendSharedPosOperation/)
  assert.match(opsSrc, /readSharedPosOperations/)

  const clientsSrc = await readPosFile('lib/actions/clients.ts')
  assert.match(clientsSrc, /appendSharedPosOperation/)

  const storeSrc = await readPosFile('lib/shared-truck-store.ts')
  assert.match(storeSrc, /shared-truck-inventory\.json/)
  assert.match(storeSrc, /shared-pos-sales\.json/)
  assert.match(storeSrc, /shared-pos-operations\.json/)
  assert.match(storeSrc, /updateJsonAtomically/)
})

test('SALGES_pos shared-paths updateJsonAtomically safely merges truck inventory & client balances', async () => {
  const { readJsonSafely, updateJsonAtomically } = await import('../lib/shared-paths.ts')
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'salges-pos-loop-'))
  const truckFile = path.join(tmpDir, 'shared-truck-inventory.json')
  try {
    await updateJsonAtomically(truckFile, { updatedAt: '', sellers: {} }, (cur) => ({
      ...cur,
      updatedAt: '2026-11-26T00:00:00Z',
      sellers: {
        '105': {
          sellerCode: '105',
          items: [{ code: '1010', ref: 'C1035', stockMatin: 100, stock: 100, soldQty: 0 }],
        },
      },
    }))

    await updateJsonAtomically(truckFile, { updatedAt: '', sellers: {} }, (cur) => {
      const ledger = cur.sellers['105']
      ledger.items[0].stock -= 12
      ledger.items[0].soldQty += 12
      return cur
    })

    const loaded = await readJsonSafely(truckFile, { sellers: {} })
    assert.equal(loaded.sellers['105'].items[0].stock, 88)
    assert.equal(loaded.sellers['105'].items[0].soldQty, 12)
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {})
  }
})
