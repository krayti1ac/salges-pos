import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { resolvePosHeaderMeta } from '../lib/pos-header-meta.ts'

const POS_ROOT = process.cwd()

function collectAppPages(dir) {
  const results = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectAppPages(full))
    } else if (entry.isFile() && entry.name === 'page.tsx') {
      results.push(full)
    }
  }
  return results
}

test('resolvePosHeaderMeta resolves static and dynamic POS routes in French and Arabic', () => {
  const routes = [
    '/',
    '/sales/new',
    '/sales/history',
    '/sales/pre-orders',
    '/orders/history',
    '/delivery',
    '/clients',
    '/clients/new',
    '/clients/123/edit',
    '/clients/123',
    '/caisse',
    '/inventory',
    '/inventory/change',
    '/exchanges',
    '/returns/new',
    '/returns/history',
    '/transfers',
    '/transfers/new',
    '/expenses',
    '/summary',
    '/settings',
    '/sales',
    '/sales/abc',
  ]

  for (const route of routes) {
    const fr = resolvePosHeaderMeta(route, false)
    const ar = resolvePosHeaderMeta(route, true)
    assert.ok(fr.code.length > 0, `Expected non-empty FR code for ${route}`)
    assert.ok(fr.title.length > 0, `Expected non-empty FR title for ${route}`)
    assert.ok(ar.code.length > 0, `Expected non-empty AR code for ${route}`)
    assert.ok(ar.title.length > 0, `Expected non-empty AR title for ${route}`)
    assert.equal(fr.code, ar.code, `Expected identical code for ${route}`)
  }

  assert.equal(resolvePosHeaderMeta('/clients/123/edit', false).code, 'M-CLI')
  assert.equal(resolvePosHeaderMeta('/clients/123', false).code, 'F-CLI')
  assert.equal(resolvePosHeaderMeta('/sales/abc', false).code, 'FACT')
  assert.equal(resolvePosHeaderMeta('/unknown-route', false).code, 'POS')
})

test('every POS app page except /login imports and renders unified PdaHeader', () => {
  const pages = collectAppPages(path.join(POS_ROOT, 'app'))
  assert.ok(pages.length >= 20, 'Expected at least 20 POS pages')

  for (const pagePath of pages) {
    const rel = path.relative(POS_ROOT, pagePath).replace(/\\/g, '/')
    if (rel === 'app/login/page.tsx') continue
    const src = fs.readFileSync(pagePath, 'utf8')
    assert.match(src, /import PdaHeader/, `${rel} must import PdaHeader`)
    assert.match(src, /<PdaHeader\b/, `${rel} must render <PdaHeader`)
  }
})

test('PdaHeader uses SALGES blue gradient, print:hidden, and does not call useSearchParams', () => {
  const headerSrc = fs.readFileSync(
    path.join(POS_ROOT, 'components', 'layout', 'PdaHeader.tsx'),
    'utf8'
  )
  assert.ok(!headerSrc.includes('useSearchParams('), 'PdaHeader must not call useSearchParams()')
  assert.ok(headerSrc.includes('print:hidden'), 'PdaHeader must hide during print')
  assert.ok(
    headerSrc.includes('from-[#003d82] via-[#0052ab] to-[#0066cc]'),
    'PdaHeader must use the SALGES blue gradient'
  )
  assert.ok(
    headerSrc.includes('data-pos-unified-header'),
    'PdaHeader must include data-pos-unified-header attribute for dark-mode scoping'
  )

  const dashboardLayoutSrc = fs.readFileSync(
    path.join(POS_ROOT, 'app', '(dashboard)', 'layout.tsx'),
    'utf8'
  )
  assert.ok(
    !dashboardLayoutSrc.includes('<Navbar'),
    'app/(dashboard)/layout.tsx must not render legacy Navbar'
  )
})
