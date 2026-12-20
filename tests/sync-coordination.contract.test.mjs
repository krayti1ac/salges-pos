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

test('sync-emballages route enforces seller session auth, validation, and atomic shared persistence', async () => {
  const src = await readRepoFile('app/api/sync-emballages/route.ts')
  assert.equal((src.match(/requireSellerSessionApi\(\)/g) || []).length, 2)
  assert.match(src, /!Array\.isArray\(emballages\)/)
  assert.match(src, /status:\s*400/)
  assert.match(src, /getSharedFilePath\('shared-emballages\.json'\)/)
  assert.match(src, /writeJsonAtomically\(filePath,\s*emballages\)/)
})

test('sales sync endpoint mirrors synced POS invoices to shared-pos-sales.json safely', async () => {
  const src = await readRepoFile('app/api/sales/sync/route.ts')
  assert.match(src, /requireSellerSessionApi\(\)/)
  assert.match(src, /getSharedFilePath\('shared-pos-sales\.json'\)/)
  assert.match(src, /(?:write|update)JsonAtomically(?:<[\s\S]*?>)?\(salesPath/)
})

test('shared-emballages JSON round-trips atomically', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'salges-pos-emballages-'))
  const filePath = path.join(tmpDir, 'shared-emballages.json')
  try {
    const sample = [
      { id: 'emb-1', code: 'C24', designation: 'Casier 24 unités', active: true },
      { id: 'emb-2', code: 'P12', designation: 'Palette 12 packs', active: true },
    ]
    await writeJsonAtomically(filePath, sample)
    const loaded = await readJsonSafely(filePath, [])
    assert.deepEqual(loaded, sample)
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})

test('user-emballages standardizes the 6 default consigned abbreviations (C24, D40, C.PLF, TETRA, PA, CAL)', async () => {
  const src = await readRepoFile('lib/user-emballages.ts')
  for (const abbr of ['C24', 'D40', 'C.PLF', 'TETRA', 'PA', 'CAL']) {
    assert.ok(src.includes(`abreviation: '${abbr}'`), `Missing default abreviation '${abbr}' in SALGES_pos/lib/user-emballages.ts`)
    assert.ok(src.includes(`return '${abbr}'`), `Missing fallback abbreviation '${abbr}' in getDefaultEmballageAbbreviation`)
  }
  assert.ok(!src.includes("abreviation: 'PALETTE'"), "Stale 'PALETTE' default must use 'PA'")
  assert.ok(!src.includes("abreviation: 'C.LAIT'"), "Stale 'C.LAIT' default must use 'CAL'")
})
