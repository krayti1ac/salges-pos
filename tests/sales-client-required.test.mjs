import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const SALES_PAGE_PATH = path.resolve(process.cwd(), 'app/sales/new/page.tsx')

test('Sales screen requires selecting a client before selecting or adding any product', () => {
  const source = fs.readFileSync(SALES_PAGE_PATH, 'utf8')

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
