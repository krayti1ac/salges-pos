import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'

const rootDir = path.resolve(import.meta.dirname, '..')

async function readRepoFile(relPath) {
  return fs.readFile(path.join(rootDir, relPath), 'utf8')
}

test('inventory/current guards thermal print modal behind showPrintModal state', async () => {
  const src = await readRepoFile('app/inventory/current/page.tsx')
  assert.match(src, /useState\(false\)/)
  assert.match(src, /\{showPrintModal\s*&&\s*\(/)
})

test('all POS list screens provide a list/table view mode toggle', async () => {
  const viewModeTogglePages = [
    'app/inventory/page.tsx',
    'app/inventory/current/page.tsx',
    'app/inventory/morning/page.tsx',
    'app/inventory/unload/page.tsx',
    'app/inventory/change/page.tsx',
    'app/crates/page.tsx',
    'app/discharge/page.tsx',
    'app/sectors/page.tsx',
    'app/clients/page.tsx',
    'app/sales/new/page.tsx',
    'app/sales/history/page.tsx',
    'app/sales/credit/page.tsx',
    'app/sales/by-product/page.tsx',
    'app/sales/pre-orders/page.tsx',
    'app/chargement/page.tsx',
    'app/orders/history/page.tsx',
    'app/delivery/page.tsx',
    'app/returns/history/page.tsx',
    'app/exchanges/page.tsx',
    'app/expenses/page.tsx',
    'app/caisse/page.tsx',
    'app/caisse/collection/page.tsx',
    'app/transfers/page.tsx',
    'app/(dashboard)/sales/page.tsx',
  ]

  for (const relPath of viewModeTogglePages) {
    const src = await readRepoFile(relPath)
    assert.match(
      src,
      /<ViewModeToggle\b/,
      `${relPath} must render <ViewModeToggle> to switch between list/cards and table views`
    )
  }

  const salesNewSrc = (
    await Promise.all([
      readRepoFile('app/sales/new/page.tsx'),
      readRepoFile('hooks/useNewSaleController.ts'),
      readRepoFile('components/sales/SaleProductCatalog.tsx'),
    ])
  ).join('\n')
  assert.match(salesNewSrc, /"list"\s*\|\s*"table"\s*\|\s*"grid"|viewMode\s*===\s*"table"/)
})

test('supabase pos-sync exposes full end-to-end RPC bridge', async () => {
  const src = await readRepoFile('lib/supabase/pos-sync.ts')
  for (const fnName of [
    'posSyncClientToSupabase',
    'posSyncVisitToSupabase',
    'posSyncSaleToSupabase',
    'posCancelSaleInSupabase',
    'posSyncPaymentToSupabase',
    'posSyncOperationToSupabase',
    'posSyncSectorsToSupabase',
    'posSyncAffectationsToSupabase',
  ]) {
    assert.ok(src.includes(`export async function ${fnName}`), `Missing ${fnName} in lib/supabase/pos-sync.ts`)
  }
})
