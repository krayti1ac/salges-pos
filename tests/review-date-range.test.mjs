import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { getTodayLocalDate, toLocalDateKey, isDateInRange } from '../lib/date-range.ts'

test('getTodayLocalDate returns local YYYY-MM-DD format', () => {
  const sample = new Date(2026, 11, 2, 0, 15, 0) // Dec 2, 2026 00:15 local
  assert.equal(getTodayLocalDate(sample), '2026-12-02')
})

test('toLocalDateKey preserves YYYY-MM-DD strings and formats timestamps', () => {
  assert.equal(toLocalDateKey('2026-12-02'), '2026-12-02')
  assert.equal(toLocalDateKey(new Date(2026, 5, 9, 14, 30)), '2026-06-09')
  assert.equal(toLocalDateKey(''), '')
  assert.equal(toLocalDateKey(null), '')
  assert.equal(toLocalDateKey('invalid-date'), '')
})

test('isDateInRange filters inclusively from startDate to endDate', () => {
  assert.equal(isDateInRange('2026-12-02', '2026-12-02', '2026-12-02'), true)
  assert.equal(isDateInRange('2026-12-01', '2026-12-02', '2026-12-02'), false)
  assert.equal(isDateInRange('2026-12-03', '2026-12-02', '2026-12-02'), false)
  assert.equal(isDateInRange('2026-12-02', '2026-12-01', '2026-12-05'), true)
  // Handles reversed bounds safely
  assert.equal(isDateInRange('2026-12-03', '2026-12-05', '2026-12-01'), true)
  assert.equal(isDateInRange('', '2026-12-01', '2026-12-05'), false)
})

test('All POS review pages default date range to today and filter by date range', () => {
  const reviewPages = [
    'app/orders/history/page.tsx',
    'app/returns/history/page.tsx',
    'app/(dashboard)/sales/page.tsx',
  ]

  for (const rel of reviewPages) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')
    const defaultTodayMatches = src.match(/getTodayLocalDate\(\)/g) || []
    assert.ok(
      defaultTodayMatches.length >= 2,
      `Expected ${rel} to default both start and end dates to getTodayLocalDate(), found ${defaultTodayMatches.length}`
    )
    assert.ok(src.includes('isDateInRange('), `Expected ${rel} to filter records with isDateInRange`)
  }
})

test('All phone record screens show the shared Trajets-style record date bar', () => {
  const recordPages = [
    'app/clients/map/page.tsx',
    'app/sales/history/page.tsx',
    'app/sales/credit/page.tsx',
    'app/sales/by-product/page.tsx',
    'app/returns/history/page.tsx',
    'app/exchanges/history/page.tsx',
    'app/orders/history/page.tsx',
    'app/expenses/history/page.tsx',
    'app/caisse/movements/page.tsx',
    'app/transfers/page.tsx',
    'app/summary/page.tsx',
  ]

  for (const rel of recordPages) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')
    assert.ok(
      src.includes('RecordDateBar') || src.includes('RecordDateRangeBar'),
      `Expected ${rel} to show the shared record date bar like Journal des Trajets`
    )
  }
})
