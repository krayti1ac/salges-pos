import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  classifyClientPinColor,
  filterScheduledClientsForDate,
  orderStopsNearestNeighbor,
  resolveWeekdayFromDate,
  shiftLocalDate,
} from '../lib/route-history-map.ts'
import { resolvePosHeaderMeta } from '../lib/pos-header-meta.ts'

test('resolveWeekdayFromDate and shiftLocalDate resolve calendar days accurately without UTC drift', () => {
  const sunday = resolveWeekdayFromDate('2026-12-06')
  assert.equal(sunday?.key, 'dimanche')
  assert.equal(sunday?.dayNum, 0)
  assert.equal(sunday?.labelAr, 'الأحد')

  const monday = resolveWeekdayFromDate('2026-12-07')
  assert.equal(monday?.key, 'lundi')
  assert.equal(monday?.dayNum, 1)

  assert.equal(shiftLocalDate('2026-12-06', 1), '2026-12-07')
  assert.equal(shiftLocalDate('2026-12-01', -1), '2026-11-30')
  assert.equal(resolveWeekdayFromDate('invalid'), null)
})

test('filterScheduledClientsForDate returns only active scheduled sector clients and counts missing GPS', () => {
  const schedules = [
    { secteur: 'Hay Riad', lundi: true, mardi: false, dimanche: false },
    { secteur: 'Agdal + Hassan', lundi: false, mardi: true, dimanche: true },
  ]

  const clients = [
    {
      id: 'c1',
      code: 'C01',
      name: 'Client Hay Riad GPS',
      latitude: 33.9716,
      longitude: -6.8498,
      sector: { name: 'Hay Riad' },
    },
    {
      id: 'c2',
      code: 'C02',
      name: 'Client Hay Riad No GPS',
      latitude: 0,
      longitude: 0,
      sector: { name: 'Hay Riad' },
    },
    {
      id: 'c3',
      code: 'C03',
      name: 'Client Hay Riad Closed',
      latitude: 33.972,
      longitude: -6.85,
      sector: { name: 'Hay Riad' },
      shop_status: 'FERME',
    },
    {
      id: 'c4',
      code: 'C04',
      name: 'Client Agdal GPS',
      latitude: 34.001,
      longitude: -6.845,
      sector: { name: 'Agdal+Hassan' },
    },
  ]

  // Monday 2026-12-07 => only Hay Riad
  const mondayRes = filterScheduledClientsForDate(clients, '2026-12-07', schedules)
  assert.deepEqual(mondayRes.scheduledSectors, ['Hay Riad'])
  assert.deepEqual(mondayRes.gpsClients.map((c) => c.id), ['c1'])
  assert.equal(mondayRes.withoutGpsCount, 1)

  // Sunday 2026-12-06 => only Agdal + Hassan
  const sundayRes = filterScheduledClientsForDate(clients, '2026-12-06', schedules)
  assert.deepEqual(sundayRes.scheduledSectors, ['Agdal + Hassan'])
  assert.deepEqual(sundayRes.gpsClients.map((c) => c.id), ['c4'])
  assert.equal(sundayRes.withoutGpsCount, 0)
})

test('classifyClientPinColor enforces blue (today), green (<4d), orange (4-7d), red (>7d or never)', () => {
  const today = '2026-12-06'

  // Blue: visited today
  assert.equal(
    classifyClientPinColor({ last_visit_at: '2026-12-06T09:15:00Z' }, today).colorKey,
    'blue'
  )

  // Green: visited less than 4 days ago (1..3 days)
  assert.equal(
    classifyClientPinColor({ last_visit_at: '2026-12-05T14:00:00' }, today).colorKey,
    'green'
  )
  assert.equal(
    classifyClientPinColor({ last_visit_at: '2026-12-03T18:00:00' }, today).colorKey,
    'green'
  )

  // Orange: not visited for more than 3 days up to 1 week (4..7 days)
  assert.equal(
    classifyClientPinColor({ last_visit_at: '2026-12-02T10:00:00' }, today).colorKey,
    'orange'
  )
  assert.equal(
    classifyClientPinColor({ last_visit_at: '2026-11-29T10:00:00' }, today).colorKey,
    'orange'
  )

  // Red: not visited for more than 1 week (>7 days) or never visited
  assert.equal(
    classifyClientPinColor({ last_visit_at: '2026-11-28T10:00:00' }, today).colorKey,
    'red'
  )
  assert.equal(classifyClientPinColor({ last_visit_at: null }, today).colorKey, 'red')
})

test('orderStopsNearestNeighbor orders route stops by shortest hop', () => {
  const stops = [
    { id: 'far', latitude: 35.0, longitude: -5.0 },
    { id: 'near', latitude: 33.98, longitude: -6.85 },
    { id: 'mid', latitude: 34.1, longitude: -6.7 },
  ]
  const ordered = orderStopsNearestNeighbor(stops, { lat: 33.97, lng: -6.84 })
  assert.deepEqual(ordered.map((s) => s.id), ['near', 'mid', 'far'])
})

test('Route History Map screen is renamed to سجل الجولات, replaces old filters with date input, and uses Google Maps tiles', () => {
  const mapSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/clients/map/page.tsx'),
    'utf8'
  )
  const homeSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/page.tsx'), 'utf8')

  assert.ok(homeSrc.includes('سجل الجولات'), 'Dashboard must label /clients/map as سجل الجولات')
  assert.equal(resolvePosHeaderMeta('/clients/map', true).title, 'سجل الجولات')
  assert.equal(resolvePosHeaderMeta('/clients/map', true).code, 'MAP')

  assert.ok(mapSrc.includes('سجل الجولات'), 'Map page must render سجل الجولات')
  assert.ok(mapSrc.includes('<RecordDateBar'), 'Map page must include the shared Trajets-style date picker')
  assert.ok(!mapSrc.includes('DAY_FILTERS'), 'Old weekday filter bar must be removed')
  assert.ok(!mapSrc.includes('selectedSector'), 'Old sector dropdown filter must be removed')
  assert.ok(mapSrc.includes('google.com/vt/lyrs='), 'Map page must use Google Maps tiles')
  assert.ok(mapSrc.includes('import PdaHeader'), 'Map page must use PdaHeader')
})
