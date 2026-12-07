import test from 'node:test'
import assert from 'node:assert/strict'

import {
  computeClientWeeklyVisitRates,
  formatWeeklyVisitRate,
} from '../lib/client-visit-rate.ts'

const TODAY = '2026-12-07'

test('computeClientWeeklyVisitRates computes real weekly averages from invoices & visits, deduplicating same-day events', () => {
  const clients = [
    { id: 'c1', code: '001', last_visit_at: null },
    { id: 'c2', code: '002', last_visit_at: null },
    { id: 'c3', code: '003', last_visit_at: null },
  ]

  // 4 full weeks of history (oldest event is 25 days ago -> effectiveWeeks = 4)
  const events = [
    // c1: 8 distinct days across 4 weeks (plus a duplicate invoice on same day + a cancelled invoice) -> 8 / 4 = 2.0/week
    { clientId: 'c1', date: '2026-11-12T10:00:00' },
    { clientId: 'c1', date: '2026-11-12T14:00:00' }, // same day duplicate -> ignored
    { clientId: 'c1', date: '2026-11-15T10:00:00' },
    { clientId: 'c1', date: '2026-11-19T10:00:00' },
    { clientId: 'c1', date: '2026-11-22T10:00:00' },
    { clientId: 'c1', date: '2026-11-26T10:00:00' },
    { clientId: 'c1', date: '2026-11-29T10:00:00' },
    { clientId: 'c1', date: '2026-12-03T10:00:00' },
    { clientId: 'c1', date: '2026-12-06T10:00:00' },
    { clientId: 'c1', date: '2026-12-07T10:00:00', cancelled: true }, // cancelled -> ignored

    // c2: matched by clientCode, 2 distinct days across 4 weeks -> 2 / 4 = 0.5/week
    { clientCode: '002', date: '2026-11-20T09:00:00' },
    { clientCode: '002', date: '2026-12-04T09:00:00' },

    // c3: event older than 28 days -> outside rolling window -> 0/week
    { clientId: 'c3', date: '2026-10-01T09:00:00' },
  ]

  const rates = computeClientWeeklyVisitRates(clients, events, { todayDate: TODAY, windowWeeks: 4 })

  assert.equal(rates.get('c1')?.effectiveWeeks, 4)
  assert.equal(rates.get('c1')?.visitDaysCount, 8)
  assert.equal(rates.get('c1')?.weeklyRate, 2)

  assert.equal(rates.get('c2')?.visitDaysCount, 2)
  assert.equal(rates.get('c2')?.weeklyRate, 0.5)

  assert.equal(rates.get('c3')?.visitDaysCount, 0)
  assert.equal(rates.get('c3')?.weeklyRate, 0)

  assert.equal(formatWeeklyVisitRate(2, true), '2 زيارة/أسبوع')
  assert.equal(formatWeeklyVisitRate(0.5, true), '0.5 زيارة/أسبوع')
  assert.equal(formatWeeklyVisitRate(1.5, false), '1.5 vis./sem.')
})

test('computeClientWeeklyVisitRates scales effectiveWeeks down to 1 when history is within 1 week', () => {
  const clients = [{ id: 'c1', code: '001', last_visit_at: null }]
  const events = [
    { clientId: 'c1', date: '2026-12-04T10:00:00' },
    { clientId: 'c1', date: '2026-12-07T10:00:00' },
  ]

  const rates = computeClientWeeklyVisitRates(clients, events, { todayDate: TODAY, windowWeeks: 4 })
  assert.equal(rates.get('c1')?.effectiveWeeks, 1)
  assert.equal(rates.get('c1')?.weeklyRate, 2)
})
