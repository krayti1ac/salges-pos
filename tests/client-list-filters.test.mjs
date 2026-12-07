import test from 'node:test'
import assert from 'node:assert/strict'

import {
  computeClientListCounters,
  filterClientsForTab,
  groupOverdueClientsByDuration,
  isClientClosedOrNoSale,
} from '../lib/client-list-filters.ts'

const TODAY = '2026-12-07'

test('5-tab client list filters match exact user rules', () => {
  const items = [
    // Scheduled today, NOT yet visited today (4 days ago -> ONLY in TODAY, NEVER in OVERDUE_WEEK)
    {
      client: { id: 'today-unvisited', last_visit_at: '2026-12-03T10:00:00', last_visit_outcome: 'SALE' },
      isScheduledToday: true,
    },
    // Scheduled today, ALREADY visited today -> VISITED (NOT in TODAY)
    {
      client: { id: 'today-visited', last_visit_at: `${TODAY}T09:15:00`, last_visit_outcome: 'SALE' },
      isScheduledToday: true,
    },
    // NOT scheduled today, visited during this week (3 days ago -> NOT > 3d overdue)
    {
      client: { id: 'week-unscheduled', last_visit_at: '2026-12-04T12:00:00', last_visit_outcome: 'SALE' },
      isScheduledToday: false,
    },
    // Visited 10 days ago -> OVERDUE_WEEK (over_1w)
    {
      client: { id: 'overdue-10d', last_visit_at: '2026-11-27T10:00:00', last_visit_outcome: 'SALE' },
      isScheduledToday: false,
    },
    // Never visited -> OVERDUE_WEEK (never)
    {
      client: { id: 'never-visited', last_visit_at: null, last_visit_outcome: null },
      isScheduledToday: false,
    },
    // Marked via Red Eye in Direct Sales (NO_SALE) -> CLOSED
    {
      client: {
        id: 'red-eye-closed',
        last_visit_at: `${TODAY}T10:00:00`,
        last_visit_outcome: 'NO_SALE',
        notes: 'المحل مغلق',
      },
      isScheduledToday: true,
    },
    // Permanently closed shop (FERME) -> CLOSED
    {
      client: {
        id: 'perm-closed',
        last_visit_at: '2026-11-01T10:00:00',
        shop_status: 'FERME',
      },
      isScheduledToday: false,
    },
  ]

  assert.equal(isClientClosedOrNoSale(items[5].client), true)
  assert.equal(isClientClosedOrNoSale(items[6].client), true)
  assert.equal(isClientClosedOrNoSale(items[0].client), false)

  const counters = computeClientListCounters(items, TODAY)
  assert.equal(counters.today, 1)
  assert.equal(counters.visited, 1)
  assert.equal(counters.weekUnscheduled, 1)
  assert.equal(counters.overdueWeek, 2)
  assert.equal(counters.closed, 2)

  assert.deepEqual(
    filterClientsForTab(items, 'TODAY', TODAY).map((i) => i.client.id),
    ['today-unvisited']
  )
  assert.deepEqual(
    filterClientsForTab(items, 'VISITED', TODAY).map((i) => i.client.id),
    ['today-visited']
  )
  assert.deepEqual(
    filterClientsForTab(items, 'WEEK_UNSCHEDULED', TODAY).map((i) => i.client.id),
    ['week-unscheduled']
  )
  assert.deepEqual(
    filterClientsForTab(items, 'OVERDUE_WEEK', TODAY).map((i) => i.client.id),
    ['overdue-10d', 'never-visited']
  )
  assert.deepEqual(
    filterClientsForTab(items, 'CLOSED', TODAY).map((i) => i.client.id),
    ['red-eye-closed', 'perm-closed']
  )
})

test('groupOverdueClientsByDuration groups in progressive order: >3d, >1w, >2w, >1m, never', () => {
  const overdueItems = [
    { client: { id: 'c-never', last_visit_at: null }, isScheduledToday: false },
    { client: { id: 'c-45d', last_visit_at: '2026-10-23T10:00:00' }, isScheduledToday: false },
    { client: { id: 'c-20d', last_visit_at: '2026-11-17T10:00:00' }, isScheduledToday: false },
    { client: { id: 'c-10d', last_visit_at: '2026-11-27T10:00:00' }, isScheduledToday: false },
    { client: { id: 'c-5d', last_visit_at: '2026-12-02T10:00:00' }, isScheduledToday: false },
  ]

  const groups = groupOverdueClientsByDuration(overdueItems, TODAY)
  assert.deepEqual(
    groups.map((g) => ({ key: g.key, ids: g.items.map((i) => i.client.id) })),
    [
      { key: 'over_3d', ids: ['c-5d'] },
      { key: 'over_1w', ids: ['c-10d'] },
      { key: 'over_2w', ids: ['c-20d'] },
      { key: 'over_1m', ids: ['c-45d'] },
      { key: 'never', ids: ['c-never'] },
    ]
  )
})
