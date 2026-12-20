import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  countBlockingSyncQueueItems,
  createSafeUpdateController,
  evaluateSafeUpdateReload,
} from '@/lib/pwa/safeUpdateGuard'

const rootDir = path.resolve(import.meta.dirname, '..')

test('countBlockingSyncQueueItems blocks pending, syncing, and failed items while ignoring completed ones', () => {
  assert.equal(countBlockingSyncQueueItems([]), 0)
  assert.equal(countBlockingSyncQueueItems([{ status: 'completed' }]), 0)
  assert.equal(
    countBlockingSyncQueueItems([
      { status: 'completed' },
      { status: 'pending' },
      { status: 'syncing' },
      { status: 'failed' },
    ]),
    3
  )
})

test('evaluateSafeUpdateReload defers when sync is active, queue has unsynced items, or queue read throws', async () => {
  const syncingDecision = await evaluateSafeUpdateReload({
    getQueueItems: async () => [],
    isSyncing: () => true,
  })
  assert.equal(syncingDecision.canReload, false)
  assert.equal(syncingDecision.reason, 'sync_in_progress')

  const pendingDecision = await evaluateSafeUpdateReload({
    getQueueItems: async () => [{ status: 'pending' }],
    isSyncing: () => false,
  })
  assert.equal(pendingDecision.canReload, false)
  assert.equal(pendingDecision.reason, 'pending_sales')
  assert.equal(pendingDecision.blockingCount, 1)

  const failedDecision = await evaluateSafeUpdateReload({
    getQueueItems: async () => [{ status: 'failed' }],
    isSyncing: () => false,
  })
  assert.equal(failedDecision.canReload, false)
  assert.equal(failedDecision.reason, 'pending_sales')

  const errorDecision = await evaluateSafeUpdateReload({
    getQueueItems: async () => {
      throw new Error('IndexedDB locked')
    },
    isSyncing: () => false,
  })
  assert.equal(errorDecision.canReload, false)
  assert.equal(errorDecision.reason, 'queue_check_failed')

  const okDecision = await evaluateSafeUpdateReload({
    getQueueItems: async () => [{ status: 'completed' }],
    isSyncing: () => false,
  })
  assert.equal(okDecision.canReload, true)
  assert.equal(okDecision.reason, 'ok')
})

test('createSafeUpdateController defers reload until sales_sync_queue drains and then reloads once', async () => {
  let queue = [{ status: 'pending' }]
  let syncing = false
  let reloadCount = 0
  let activateCount = 0
  let deferredNotifications = 0

  const controller = createSafeUpdateController({
    getQueueItems: async () => queue,
    isSyncing: () => syncing,
    reload: () => {
      reloadCount += 1
    },
    onDeferred: () => {
      deferredNotifications += 1
    },
  })

  // 1. Update arrives while an offline sale is pending -> blocked & deferred
  const first = await controller.requestUpdate({
    activateWaiting: () => {
      activateCount += 1
    },
    reloadOnReady: true,
  })
  assert.equal(first.canReload, false)
  assert.equal(reloadCount, 0)
  assert.equal(activateCount, 0)
  assert.equal(deferredNotifications, 1)
  assert.equal(controller.hasDeferredUpdate(), true)

  // 2. Sync reports pendingCount=0, but a failed item still sits in IndexedDB -> STILL blocked!
  queue = [{ status: 'failed' }]
  await controller.onSyncStatusChanged({ isSyncing: false, pendingCount: 0 })
  assert.equal(activateCount, 0)
  assert.equal(reloadCount, 0)

  // 3. Queue fully drains -> waiting SW is activated safely, then controllerchange reloads once
  queue = []
  await controller.onSyncStatusChanged({ isSyncing: false, pendingCount: 0 })
  assert.equal(activateCount, 1)
  assert.equal(reloadCount, 0)

  await controller.requestUpdate({ reloadOnReady: true })
  assert.equal(reloadCount, 1)
  assert.equal(controller.hasReloaded(), true)

  // Subsequent triggers must not reload twice
  await controller.requestUpdate({ reloadOnReady: true })
  assert.equal(reloadCount, 1)
})

test('SWRegistrar uses safe update guard and public/sw.js defers skipWaiting to message handler', () => {
  const registrarSrc = fs.readFileSync(
    path.join(rootDir, 'components', 'pwa', 'SWRegistrar.tsx'),
    'utf8'
  )
  assert.match(registrarSrc, /createSafeUpdateController/)
  assert.match(registrarSrc, /getAllSyncQueueItems/)
  assert.match(registrarSrc, /subscribeToSyncStatus/)
  assert.equal((registrarSrc.match(/window\.location\.reload\(/g) || []).length, 1)

  const swSrc = fs.readFileSync(path.join(rootDir, 'public', 'sw.js'), 'utf8')
  const installBlock = swSrc.slice(
    swSrc.indexOf("addEventListener('install'"),
    swSrc.indexOf("addEventListener('activate'")
  )
  assert.doesNotMatch(installBlock, /self\.skipWaiting\(\)/)
  assert.match(swSrc, /SKIP_WAITING[\s\S]*self\.skipWaiting\(\)/)
})
