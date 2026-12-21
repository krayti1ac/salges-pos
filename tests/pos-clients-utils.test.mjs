import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildMultiStopTourneeMapsUrl,
  calculateDistanceKm,
  computePosClientsCounters,
  filterAndSortPosClients,
  formatDistanceLabel,
  groupPosClientsForDisplay,
  hasValidClientGps,
  mergeSectorSchedules,
  resolveInitialFilterTab,
  resolveMdfEffectiveProblem,
} from '../lib/clients/pos-clients-utils.ts'

function makeEvaluated(overrides = {}) {
  const clientOverrides = overrides.client || {}
  const evalOverrides = overrides.eval || {}
  return {
    client: {
      id: 'c-1',
      code: '1001',
      name: 'EPICERIE AL AMAL',
      phone: '0661000001',
      address: 'Nador Centre',
      balance: 250,
      latitude: 35.1687,
      longitude: -2.9335,
      sector: { id: 's-1', name: 'FAT: Nador Jadid' },
      last_visit_at: '2026-12-21T08:00:00Z',
      last_visit_outcome: 'SALE',
      shop_status: 'ACTIF',
      is_active: true,
      ...clientOverrides,
    },
    eval: {
      isVisitedToday: false,
      isScheduledToday: true,
      isOverdue: false,
      daysSinceLastVisit: 0,
      scheduledDaysLabelsAr: ['الإثنين'],
      scheduledDaysLabelsFr: ['Lun'],
      ...evalOverrides,
    },
    isSectorScheduledToday: overrides.isSectorScheduledToday ?? true,
    isScheduledToday: overrides.isScheduledToday ?? true,
  }
}

test('pos-clients-utils: tab resolution, GPS validity, and distance helpers', () => {
  assert.equal(resolveInitialFilterTab('TODAY'), 'TODAY')
  assert.equal(resolveInitialFilterTab('OVERDUE'), 'OVERDUE_WEEK')
  assert.equal(resolveInitialFilterTab('WEEK'), 'WEEK_UNSCHEDULED')
  assert.equal(resolveInitialFilterTab('VISITED'), 'VISITED')
  assert.equal(resolveInitialFilterTab('CLOSED'), 'CLOSED')
  assert.equal(resolveInitialFilterTab(null), 'TODAY')

  assert.equal(hasValidClientGps({ latitude: 35.16, longitude: -2.93 }), true)
  assert.equal(hasValidClientGps({ latitude: 0, longitude: 0 }), false)
  assert.equal(hasValidClientGps({ latitude: null, longitude: -2.93 }), false)

  const d = calculateDistanceKm(35.1687, -2.9335, 35.1742, -2.9284)
  assert.ok(d > 0.5 && d < 1.5)
  assert.equal(formatDistanceLabel(0.42), '420 m')
  assert.equal(formatDistanceLabel(2.34), '2.3 km')
})

test('pos-clients-utils: counters compute Solde Globale, hit rate, coverage, and tab splits accurately', () => {
  const todayDate = '2026-12-21'
  const items = [
    // Visited today with sale
    makeEvaluated({
      client: { id: '1', code: '101', balance: 400, last_visit_at: '2026-12-21T09:00:00Z', last_visit_outcome: 'SALE' },
      eval: { isVisitedToday: true },
      isScheduledToday: true,
    }),
    // Scheduled today, not visited yet
    makeEvaluated({
      client: { id: '2', code: '102', balance: 600, last_visit_at: '2026-12-18T09:00:00Z', last_visit_outcome: 'SALE' },
      eval: { isVisitedToday: false },
      isScheduledToday: true,
    }),
    // Closed shop (excluded from active soldeGlobale)
    makeEvaluated({
      client: { id: '3', code: '103', balance: 999, shop_status: 'FERME', is_active: false, last_visit_outcome: 'NO_SALE' },
      eval: { isVisitedToday: false },
      isScheduledToday: false,
    }),
    // Overdue > 3d and not scheduled today
    makeEvaluated({
      client: { id: '4', code: '104', balance: 150.5, last_visit_at: '2026-12-10T09:00:00Z', last_visit_outcome: 'SALE' },
      eval: { isVisitedToday: false, isOverdue: true },
      isScheduledToday: false,
    }),
  ]

  const counters = computePosClientsCounters(items, todayDate)
  assert.equal(counters.visited, 1)
  assert.equal(counters.today, 1)
  assert.equal(counters.overdueWeek, 1)
  assert.equal(counters.closed, 1)
  assert.equal(counters.activeTotal, 3)
  assert.equal(counters.salesVisits, 1)
  assert.equal(counters.noSaleVisits, 1)
  assert.equal(counters.coveragePct, 50)
  assert.equal(counters.hitRatePct, 100)
  assert.equal(counters.soldeGlobale, 1150.5)
})

test('pos-clients-utils: filtering, distance sorting (with & without userLocation), grouping, and multi-stop route', () => {
  const todayDate = '2026-12-21'
  const far = makeEvaluated({
    client: { id: 'far', code: '201', name: 'FAR MARKET', latitude: 35.25, longitude: -2.99, last_visit_at: '2026-12-15T09:00:00Z', sector: { id: 's1', name: 'SEL: Selouane' } },
    isScheduledToday: true,
  })
  const near = makeEvaluated({
    client: { id: 'near', code: '202', name: 'NEAR SHOP', latitude: 35.169, longitude: -2.934, last_visit_at: '2026-12-15T09:00:00Z', sector: { id: 's2', name: 'FAT: Nador' } },
    isScheduledToday: true,
  })
  const noGps = makeEvaluated({
    client: { id: 'nogps', code: '203', name: 'NO GPS SHOP', latitude: null, longitude: null, last_visit_at: '2026-12-15T09:00:00Z', sector: { id: 's2', name: 'FAT: Nador' } },
    isScheduledToday: true,
  })

  // Sort by distance WITH userLocation
  const sortedWithLoc = filterAndSortPosClients([noGps, far, near], {
    activeFilter: 'TODAY',
    searchQuery: '',
    sortByDistance: true,
    userLocation: { lat: 35.1687, lng: -2.9335 },
    todayDate,
  })
  assert.deepEqual(
    sortedWithLoc.map((i) => i.client.id),
    ['near', 'far', 'nogps']
  )

  // Sort by distance WITHOUT userLocation must NOT crash and puts GPS clients first
  const sortedWithoutLoc = filterAndSortPosClients([noGps, far], {
    activeFilter: 'TODAY',
    searchQuery: '',
    sortByDistance: true,
    userLocation: null,
    todayDate,
  })
  assert.deepEqual(
    sortedWithoutLoc.map((i) => i.client.id),
    ['far', 'nogps']
  )

  // Search by sector name
  const bySector = filterAndSortPosClients([far, near, noGps], {
    activeFilter: 'TODAY',
    searchQuery: 'selouane',
    sortByDistance: false,
    userLocation: null,
    todayDate,
  })
  assert.equal(bySector.length, 1)
  assert.equal(bySector[0].client.id, 'far')

  // Grouping by sector in TODAY tab
  const groups = groupPosClientsForDisplay([far, near, noGps], 'TODAY', false, todayDate)
  assert.equal(groups.length, 2)
  assert.equal(groups[0].isDurationGroup, false)

  // Multi-stop route URL
  const routeUrl = buildMultiStopTourneeMapsUrl([near, far, noGps], { lat: 35.1687, lng: -2.9335 })
  assert.ok(routeUrl && routeUrl.includes('origin=35.1687,-2.9335') && routeUrl.includes('waypoints='))
  assert.equal(buildMultiStopTourneeMapsUrl([noGps], null), null)
})

test('pos-clients-utils: MDF effective problem classifier and sector schedule merger', () => {
  const highTemp = resolveMdfEffectiveProblem({
    mdfStatus: 'CONFORME',
    mdfProblemType: '',
    mdfNote: '',
    mdfTempC: '10',
  })
  assert.equal(highTemp.hasHighTemp, true)
  assert.equal(highTemp.hasProblem, true)
  assert.ok(highTemp.effectiveProblem.includes('10°C'))

  const compliant = resolveMdfEffectiveProblem({
    mdfStatus: 'CONFORME',
    mdfProblemType: '',
    mdfNote: '',
    mdfTempC: '4',
  })
  assert.equal(compliant.hasProblem, false)

  const panneWithNote = resolveMdfEffectiveProblem({
    mdfStatus: 'PANNE',
    mdfProblemType: 'RESSORT PORTE',
    mdfNote: 'Joint usé',
    mdfTempC: '4',
  })
  assert.equal(panneWithNote.effectiveProblem, 'RESSORT PORTE (Joint usé)')

  const merged = mergeSectorSchedules(
    [{ secteur: 'FAT: Nador', lundi: true }],
    {
      a: { secteur: 'FAT: Nador', mardi: true }, // duplicate normalized key ignored
      b: { secteur: 'SEL: Selouane', mercredi: true },
    }
  )
  assert.equal(merged.length, 2)
})
