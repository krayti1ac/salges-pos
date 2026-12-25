import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  HEARTBEAT_THROTTLE_MS,
  createSyncHealthReporter,
  summarizeSyncQueue,
} from '@/lib/offline/syncHealthReporter'

const rootDir = path.resolve(import.meta.dirname, '..')

test('summarizeSyncQueue aggregates pending/syncing/failed counts and captures latest error', () => {
  assert.deepEqual(summarizeSyncQueue([]), {
    pending: 0,
    syncing: 0,
    failed: 0,
    totalUnsynced: 0,
    latestError: null,
  })

  const summary = summarizeSyncQueue([
    { status: 'completed', error_message: 'ignored old error', updated_at: '2026-12-20T09:00:00Z' },
    { status: 'pending', error_message: 'Timeout reseau', updated_at: '2026-12-20T10:00:00Z' },
    { status: 'syncing', error_message: null, updated_at: '2026-12-20T10:05:00Z' },
    { status: 'failed', error_message: 'Session expiree 401', updated_at: '2026-12-20T10:15:00Z' },
    { status: 'pending', error_message: null, updated_at: '2026-12-20T10:20:00Z' },
  ])

  assert.equal(summary.pending, 2)
  assert.equal(summary.syncing, 1)
  assert.equal(summary.failed, 1)
  assert.equal(summary.totalUnsynced, 4)
  assert.equal(summary.latestError, 'Session expiree 401')
})

test('createSyncHealthReporter enforces 5-minute periodic throttling while allowing sync/online events', async () => {
  let currentMs = 1_000_000
  let online = true
  const sent = []
  let queue = [
    { status: 'pending', error_message: null, updated_at: '2026-12-20T10:00:00Z' },
    { status: 'failed', error_message: 'HTTP 500', updated_at: '2026-12-20T10:01:00Z' },
  ]

  const reporter = createSyncHealthReporter({
    getQueueItems: async () => queue,
    sendHeartbeat: async (payload) => {
      sent.push(payload)
      return true
    },
    isOnline: () => online,
    getDeviceInfo: () => 'Android PDA Chrome',
    getAppVersion: () => ({ version: '3.0.452', build: 452 }),
    now: () => currentMs,
  })

  // 1. Initial heartbeat goes through
  assert.equal(await reporter.report({ reason: 'init' }), true)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].app_version, '3.0.452')
  assert.equal(sent[0].pending_sales_count, 1)
  assert.equal(sent[0].failed_sales_count, 1)
  assert.equal(sent[0].last_error, 'HTTP 500')

  // 2. Periodic call 60s later is throttled (< 5 minutes)
  currentMs += 60_000
  assert.equal(await reporter.report({ reason: 'periodic' }), false)
  assert.equal(sent.length, 1)

  // 3. sync_complete bypasses periodic throttle immediately
  queue = []
  assert.equal(
    await reporter.report({
      reason: 'sync_complete',
      lastSyncAt: '2026-12-20T10:02:00.000Z',
      lastError: null,
    }),
    true
  )
  assert.equal(sent.length, 2)
  assert.equal(sent[1].pending_sales_count, 0)
  assert.equal(sent[1].failed_sales_count, 0)
  assert.equal(sent[1].last_sync_at, '2026-12-20T10:02:00.000Z')

  // 4. Periodic call after >= 5 minutes succeeds
  currentMs += HEARTBEAT_THROTTLE_MS
  assert.equal(await reporter.report({ reason: 'periodic' }), true)
  assert.equal(sent.length, 3)

  // 5. Offline skips without calling sendHeartbeat
  online = false
  assert.equal(await reporter.report({ reason: 'online', force: true }), false)
  assert.equal(sent.length, 3)

  // 6. Returning online triggers immediately
  online = true
  assert.equal(await reporter.report({ reason: 'online' }), true)
  assert.equal(sent.length, 4)
})

test('createSyncHealthReporter fails open when sendHeartbeat rejects', async () => {
  const reporter = createSyncHealthReporter({
    getQueueItems: async () => [],
    sendHeartbeat: async () => {
      throw new Error('Network down')
    },
    isOnline: () => true,
  })

  const ok = await reporter.report({ reason: 'init' })
  assert.equal(ok, false)
  assert.equal(reporter.getLastSentAt(), null)
})

test('POS heartbeat API, syncManager, SWRegistrar, and LanguageToggle follow contracts', () => {
  const apiSrc = fs.readFileSync(
    path.join(rootDir, 'app', 'api', 'sync-health', 'heartbeat', 'route.ts'),
    'utf8'
  )
  assert.match(apiSrc, /requireSellerSessionApi\s*\(\)/)
  assert.match(apiSrc, /pos_sync_health/)
  assert.match(apiSrc, /shared-sync-health\.json/)

  const syncMgrSrc = fs.readFileSync(
    path.join(rootDir, 'lib', 'offline', 'syncManager.ts'),
    'utf8'
  )
  assert.match(syncMgrSrc, /reportPosSyncHealth/)
  assert.match(syncMgrSrc, /flushPendingAuditLogs\(\)/)
  assert.match(syncMgrSrc, /flushAuditQueueAfterSync\(\)/)

  const swRegSrc = fs.readFileSync(
    path.join(rootDir, 'components', 'pwa', 'SWRegistrar.tsx'),
    'utf8'
  )
  assert.match(swRegSrc, /startSyncHealthHeartbeatLoop/)

  const langCommon = fs.readFileSync(
    path.join(rootDir, 'components', 'common', 'LanguageToggle.tsx'),
    'utf8'
  )
  assert.doesNotMatch(langCommon, /"isDark \?/)

  const langLayout = fs.readFileSync(
    path.join(rootDir, 'components', 'layout', 'LanguageToggle.tsx'),
    'utf8'
  )
  assert.match(langLayout, /@\/components\/common\/LanguageToggle/)
})
