import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { readJsonSafely, writeJsonAtomically } from '../lib/shared-paths.ts'

const rootDir = path.resolve(import.meta.dirname, '..')

async function readRepoFile(relPath) {
  return fs.readFile(path.join(rootDir, relPath), 'utf8')
}

test('sync-agencies route enforces seller session auth, array validation, and shared-agencies persistence', async () => {
  const src = await readRepoFile('app/api/sync-agencies/route.ts')
  assert.equal((src.match(/requireSellerSessionApi\(\)/g) || []).length, 2)
  assert.match(src, /!Array\.isArray\(agencies\)/)
  assert.match(src, /status:\s*400/)
  assert.match(src, /getSharedFilePath\('shared-agencies\.json'\)/)
  assert.match(src, /writeJsonAtomically\(filePath,\s*agencies\)/)
})

test('POS transfers and returns screens query live product and agency master sources', async () => {
  const transfersSrc = await readRepoFile('app/transfers/new/page.tsx')
  assert.match(transfersSrc, /fetch\("\/api\/sync-agencies",\s*\{\s*cache:\s*"no-store"\s*\}\)/)
  assert.match(transfersSrc, /getAgenciesTable\(\)/)
  assert.match(transfersSrc, /getAllSystemAgencies\(\)/)
  assert.match(transfersSrc, /salges_agences_updated/)

  const returnsSrc = await readRepoFile('app/(dashboard)/returns/page.tsx')
  assert.match(returnsSrc, /getProductsForSelect\(\)/)
  assert.doesNotMatch(returnsSrc, /<option[^>]*>منتج أ<\/option>/)
  assert.doesNotMatch(returnsSrc, /<option[^>]*>منتج د<\/option>/)
})

test('shared-agencies JSON round-trips atomically without losing agency records', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'salges-pos-agencies-'))
  const filePath = path.join(tmpDir, 'shared-agencies.json')
  try {
    const sample = [
      { id: 'ag-depot', nom: 'DEPOT', active: true },
      { id: 'ag-027', nom: '027:ABDELAILAH BOUKATCHA', active: true },
    ]
    await writeJsonAtomically(filePath, sample)
    const loaded = await readJsonSafely(filePath, [])
    assert.deepEqual(loaded, sample)
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})
