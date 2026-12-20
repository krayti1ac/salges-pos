import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const SALES_MODULE_PATHS = [
  'app/sales/new/page.tsx',
  'components/sales/sale-types.ts',
  'hooks/useNewSaleController.ts',
  'components/sales/SaleProductCatalog.tsx',
].map((rel) => path.resolve(process.cwd(), rel))

test('Sales screen requires selecting a client before selecting or adding any product', () => {
  const source = SALES_MODULE_PATHS.map((p) => fs.readFileSync(p, 'utf8')).join('\n')

  assert.match(source, /const EMPTY_CLIENT:\s*Client\s*=\s*\{[\s\S]*?id:\s*""[\s\S]*?name:\s*""/)
  assert.ok(source.includes('const [client, setClient] = useState<Client>(EMPTY_CLIENT)'))
  assert.ok(source.includes('const hasSelectedClient = Boolean('))
  assert.ok(source.includes('const requireSelectedClient = useCallback'))

  const guardMatches = source.match(/if \(!requireSelectedClient\(\)\) return/g) || []
  assert.ok(
    guardMatches.length >= 7,
    `Expected requireSelectedClient() guard across handlers & product clicks, found ${guardMatches.length}`
  )

  assert.ok(source.includes('if (!hasSelectedClient) {'))
  const resetMatches = source.match(/setClient\(EMPTY_CLIENT\)/g) || []
  assert.ok(
    resetMatches.length >= 2,
    `Expected setClient(EMPTY_CLIENT) reset in both online and offline sale completion paths, found ${resetMatches.length}`
  )
})
