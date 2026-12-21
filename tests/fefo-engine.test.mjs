import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  buildNearestExpiryByProduct,
  classifyLotExpiry,
  formatExpiryBadgeLabel,
  getExpirySortPriority,
  lookupNearestExpiry,
  resolveExpiryThresholds,
  summarizeExpiryMap,
} from '@/lib/fefo-engine'

test('fefo-engine: resolves dynamic thresholds for LP fresh milk, PLF yogurt, and UHT/Beurre', () => {
  const lp = resolveExpiryThresholds('1010', 'LP SALIM ELO 47CL')
  assert.equal(lp.category, 'FRESH_MILK')
  assert.equal(lp.criticalMaxDays, 2)
  assert.equal(lp.warningMaxDays, 4)

  const lben = resolveExpiryThresholds('C8018', 'SALIM LBEN SACHET 440G')
  assert.equal(lben.category, 'FRESH_MILK')
  assert.equal(lben.criticalMaxDays, 2)
  assert.equal(lben.warningMaxDays, 4)

  const plf = resolveExpiryThresholds('1200', 'RAIBI JAMILA 170G')
  assert.equal(plf.category, 'DAIRY_FRESH')
  assert.equal(plf.criticalMaxDays, 4)
  assert.equal(plf.warningMaxDays, 9)

  const uht = resolveExpiryThresholds('C1187', 'LAIT UHT SALIM 1L')
  assert.equal(uht.category, 'LONG_LIFE')
  assert.equal(uht.criticalMaxDays, 15)
  assert.equal(uht.warningMaxDays, 30)

  const beurre = resolveExpiryThresholds('C5000', 'BEURRE 2.5Kg')
  assert.equal(beurre.category, 'LONG_LIFE')
  assert.equal(beurre.criticalMaxDays, 15)
  assert.equal(beurre.warningMaxDays, 30)
})

test('fefo-engine: classifies expired (<0), last day (=0), critical, warning, and OK accurately', () => {
  const ref = '2026-12-20'
  const lpT = resolveExpiryThresholds('1010', 'LP SALIM ELO 47CL')
  const plfT = resolveExpiryThresholds('1200', 'RAIBI JAMILA')
  const uhtT = resolveExpiryThresholds('1040', 'SALIM 1L UHT')

  assert.deepEqual(
    {
      status: classifyLotExpiry('2026-12-19', ref, lpT).status,
      days: classifyLotExpiry('2026-12-19', ref, lpT).daysRemaining,
    },
    { status: 'EXPIRED', days: -1 }
  )
  assert.deepEqual(
    {
      status: classifyLotExpiry('2026-12-20', ref, lpT).status,
      days: classifyLotExpiry('2026-12-20', ref, lpT).daysRemaining,
    },
    { status: 'CRITICAL', days: 0 }
  )
  assert.equal(classifyLotExpiry('2026-12-22', ref, lpT).status, 'CRITICAL') // 2d
  assert.equal(classifyLotExpiry('2026-12-23', ref, lpT).status, 'WARNING') // 3d
  assert.equal(classifyLotExpiry('2026-12-24', ref, lpT).status, 'WARNING') // 4d
  assert.equal(classifyLotExpiry('2026-12-25', ref, lpT).status, 'OK') // 5d

  assert.equal(classifyLotExpiry('2026-12-24', ref, plfT).status, 'CRITICAL') // 4d
  assert.equal(classifyLotExpiry('2026-12-29', ref, plfT).status, 'WARNING') // 9d
  assert.equal(classifyLotExpiry('2026-12-30', ref, plfT).status, 'OK') // 10d

  assert.equal(classifyLotExpiry('2027-01-04', ref, uhtT).status, 'CRITICAL') // 15d
  assert.equal(classifyLotExpiry('2027-01-19', ref, uhtT).status, 'WARNING') // 30d
  assert.equal(classifyLotExpiry('2027-01-20', ref, uhtT).status, 'OK') // 31d
})

test('fefo-engine: buildNearestExpiryByProduct picks earliest active lot (FEFO) and ignores depleted lots', () => {
  const ref = '2026-12-20'
  const map = buildNearestExpiryByProduct(
    [
      // Depleted earliest lot -> must be ignored
      {
        id: 'lot-0',
        product_code: '1010',
        product_name: 'LP SALIM ELO 47CL',
        lot_number: 'L-OLD-EMPTY',
        dlc_date: '2026-12-18',
        quantity_units: 0,
        status: 'ACTIVE',
      },
      {
        id: 'lot-0b',
        product_code: '1010',
        product_name: 'LP SALIM ELO 47CL',
        lot_number: 'L-DEPLETED',
        dlc_date: '2026-12-19',
        quantity_units: 24,
        status: 'DEPLETED',
      },
      // Active later lot
      {
        id: 'lot-2',
        product_code: '1010',
        product_name: 'LP SALIM ELO 47CL',
        lot_number: 'L-LATER',
        dlc_date: '2026-12-26',
        quantity_units: 120,
        status: 'ACTIVE',
      },
      // Active earliest lot (should win FEFO)
      {
        id: 'lot-1',
        product_code: '1010',
        product_name: 'LP SALIM ELO 47CL',
        lot_number: 'L-FEFO-1',
        dlc_date: '2026-12-22',
        quantity_units: 48,
        status: 'ACTIVE',
      },
      // Expired active lot for UHT
      {
        id: 'lot-3',
        product_code: 'C1187',
        product_name: 'LAIT UHT SALIM 1L',
        lot_number: 'L-EXP',
        dlc_date: '2026-12-19',
        quantity_units: 12,
        status: 'ACTIVE',
      },
    ],
    ref
  )

  assert.ok(map['1010'])
  assert.equal(map['1010'].lotNumber, 'L-FEFO-1')
  assert.equal(map['1010'].nearestDlcDate, '2026-12-22')
  assert.equal(map['1010'].status, 'CRITICAL')
  assert.equal(map['1010'].daysRemaining, 2)
  assert.equal(map['1010'].criticalQuantityUnits, 48)
  assert.equal(map['1010'].totalActiveUnits, 168)
  assert.equal(map['1010'].activeLotsCount, 2)

  // Alias lookup (code & Access ref)
  assert.equal(lookupNearestExpiry(map, '1040', 'C1187')?.status, 'EXPIRED')
  assert.equal(formatExpiryBadgeLabel(map['1010'], true), '🔴 DLC J-2')
  assert.equal(formatExpiryBadgeLabel(map['C1187'], true), '⛔ منتهي')
  assert.equal(formatExpiryBadgeLabel({ status: 'CRITICAL', daysRemaining: 0 }, true), '🔴 DLC اليوم')

  const fleet = summarizeExpiryMap(map)
  assert.equal(fleet.expiredCount, 1)
  assert.equal(fleet.criticalCount, 1)
  assert.equal(fleet.urgentCount, 2)
  assert.ok(getExpirySortPriority(map['C1187']) < getExpirySortPriority(map['1010']))
})

test('POS FEFO contract: sales/new wires renderExpiryBadge, offline cache, expired guard, and API auth', () => {
  const root = process.cwd()
  const salesPage = fs.readFileSync(path.join(root, 'app/sales/new/page.tsx'), 'utf8')
  const catalogSrc = fs.readFileSync(path.join(root, 'components/sales/SaleProductCatalog.tsx'), 'utf8')
  const controllerSrc = fs.readFileSync(path.join(root, 'hooks/useNewSaleController.ts'), 'utf8')
  const apiSrc = fs.readFileSync(path.join(root, 'app/api/product-lots/nearest/route.ts'), 'utf8')
  const migrationSql = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261221_product_expiry_lots.sql'),
    'utf8'
  )

  assert.ok(salesPage.includes('renderExpiryBadge={renderExpiryBadge}'))
  assert.ok(catalogSrc.includes('FEFO'))
  assert.ok(controllerSrc.includes('/api/product-lots/nearest'))
  assert.ok(controllerSrc.includes('salges_pos_nearest_expiry_v1'))
  assert.ok(controllerSrc.includes('status === "EXPIRED"'))
  assert.ok(apiSrc.includes('requireSellerSessionApi'))
  assert.ok(migrationSql.includes('CREATE TABLE IF NOT EXISTS public.product_expiry_lots'))
  assert.ok(migrationSql.includes('ENABLE ROW LEVEL SECURITY'))
})
