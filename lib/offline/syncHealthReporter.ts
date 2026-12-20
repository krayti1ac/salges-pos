import { APP_BUILD_NUMBER, APP_VERSION } from '@/lib/app-version'

export const HEARTBEAT_THROTTLE_MS = 5 * 60 * 1000 // 5 minutes
const MIN_BURST_GAP_MS = 5_000

export type HeartbeatTriggerReason =
  | 'init'
  | 'sync_complete'
  | 'sync_error'
  | 'online'
  | 'periodic'

export interface SyncQueueItemSummaryLike {
  status?: string | null
  error_message?: string | null
  updated_at?: string | null
  created_at?: string | null
}

export interface SyncQueueSummary {
  pending: number
  syncing: number
  failed: number
  totalUnsynced: number
  latestError: string | null
}

export interface SyncHealthHeartbeatPayload {
  app_version: string
  app_build_number: number
  pending_sales_count: number
  syncing_sales_count: number
  failed_sales_count: number
  last_sync_at: string | null
  last_error: string | null
  is_online: boolean
  device_info: string | null
}

export interface SyncHealthReporterDeps {
  getQueueItems: () => Promise<SyncQueueItemSummaryLike[]>
  sendHeartbeat: (payload: SyncHealthHeartbeatPayload) => Promise<boolean>
  isOnline: () => boolean
  getLastSyncAt?: () => string | null
  getDeviceInfo?: () => string | null
  getAppVersion?: () => { version: string; build: number }
  now?: () => number
  throttleMs?: number
  minBurstGapMs?: number
}

export interface ReportHeartbeatOptions {
  reason?: HeartbeatTriggerReason
  force?: boolean
  lastSyncAt?: string | null
  lastError?: string | null
}

export function summarizeSyncQueue(
  items: SyncQueueItemSummaryLike[] | null | undefined
): SyncQueueSummary {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      pending: 0,
      syncing: 0,
      failed: 0,
      totalUnsynced: 0,
      latestError: null,
    }
  }

  let pending = 0
  let syncing = 0
  let failed = 0
  let latestError: string | null = null
  let latestErrorTs = ''

  for (const item of items) {
    if (!item || item.status === 'completed') continue
    if (item.status === 'syncing') syncing += 1
    else if (item.status === 'failed') failed += 1
    else pending += 1

    const msg = typeof item.error_message === 'string' ? item.error_message.trim() : ''
    if (msg) {
      const ts = String(item.updated_at || item.created_at || '')
      if (!latestError || ts >= latestErrorTs) {
        latestError = msg
        latestErrorTs = ts
      }
    }
  }

  return {
    pending,
    syncing,
    failed,
    totalUnsynced: pending + syncing + failed,
    latestError,
  }
}

export function createSyncHealthReporter(deps: SyncHealthReporterDeps) {
  const throttleMs = deps.throttleMs ?? HEARTBEAT_THROTTLE_MS
  const minBurstGapMs = deps.minBurstGapMs ?? MIN_BURST_GAP_MS
  const now = deps.now ?? (() => Date.now())

  let lastSentAt = -Infinity
  let inFlight: Promise<boolean> | null = null

  const shouldBypassThrottle = (reason: HeartbeatTriggerReason, force: boolean): boolean => {
    if (force) return true
    return reason === 'sync_complete' || reason === 'sync_error' || reason === 'online'
  }

  const report = async (options: ReportHeartbeatOptions = {}): Promise<boolean> => {
    const reason = options.reason ?? 'periodic'
    const force = Boolean(options.force)

    if (!deps.isOnline()) {
      return false
    }

    if (inFlight) {
      return inFlight
    }

    const currentTs = now()
    const elapsed = currentTs - lastSentAt
    if (reason === 'periodic' && !force && elapsed < throttleMs) {
      return false
    }
    if (reason === 'init' && !force && elapsed < minBurstGapMs) {
      return false
    }
    if (!shouldBypassThrottle(reason, force) && elapsed < throttleMs && lastSentAt > -Infinity) {
      return false
    }

    inFlight = (async () => {
      try {
        let items: SyncQueueItemSummaryLike[] = []
        try {
          items = await deps.getQueueItems()
        } catch {
          items = []
        }

        const summary = summarizeSyncQueue(items)
        const ver = deps.getAppVersion
          ? deps.getAppVersion()
          : { version: APP_VERSION, build: APP_BUILD_NUMBER }

        const payload: SyncHealthHeartbeatPayload = {
          app_version: ver.version,
          app_build_number: ver.build,
          pending_sales_count: summary.pending,
          syncing_sales_count: summary.syncing,
          failed_sales_count: summary.failed,
          last_sync_at:
            options.lastSyncAt !== undefined
              ? options.lastSyncAt
              : deps.getLastSyncAt?.() ?? null,
          last_error:
            options.lastError !== undefined ? options.lastError : summary.latestError,
          is_online: deps.isOnline(),
          device_info: deps.getDeviceInfo ? deps.getDeviceInfo() : null,
        }

        const ok = await deps.sendHeartbeat(payload)
        if (ok) {
          lastSentAt = now()
        }
        return ok
      } catch {
        return false
      } finally {
        inFlight = null
      }
    })()

    return inFlight
  }

  return {
    report,
    getLastSentAt: () => (Number.isFinite(lastSentAt) ? lastSentAt : null),
  }
}

function collectCompactDeviceInfo(): string | null {
  if (typeof navigator === 'undefined') return null
  const ua = String(navigator.userAgent || '').trim()
  if (!ua) return null
  return ua.slice(0, 220)
}

let browserReporter: ReturnType<typeof createSyncHealthReporter> | null = null

function getBrowserReporter() {
  if (!browserReporter) {
    browserReporter = createSyncHealthReporter({
      getQueueItems: async () => {
        if (typeof indexedDB === 'undefined') return []
        const { getAllSyncQueueItems } = await import('@/lib/offline/db')
        return getAllSyncQueueItems()
      },
      sendHeartbeat: async (payload) => {
        try {
          const res = await fetch('/api/sync-health/heartbeat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(payload),
            keepalive: true,
          })
          return res.ok
        } catch {
          return false
        }
      },
      isOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine),
      getDeviceInfo: collectCompactDeviceInfo,
      getAppVersion: () => ({ version: APP_VERSION, build: APP_BUILD_NUMBER }),
    })
  }
  return browserReporter
}

export async function reportPosSyncHealth(
  options: ReportHeartbeatOptions = {}
): Promise<boolean> {
  if (typeof window === 'undefined') return false
  return getBrowserReporter().report(options)
}

export function startSyncHealthHeartbeatLoop(): () => void {
  if (typeof window === 'undefined') return () => {}

  void reportPosSyncHealth({ reason: 'init' })

  const onOnline = () => {
    void reportPosSyncHealth({ reason: 'online' })
  }

  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      void reportPosSyncHealth({ reason: 'periodic' })
    }
  }

  const timer = setInterval(() => {
    if (document.visibilityState !== 'hidden') {
      void reportPosSyncHealth({ reason: 'periodic' })
    }
  }, HEARTBEAT_THROTTLE_MS)

  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisibility)

  return () => {
    clearInterval(timer)
    window.removeEventListener('online', onOnline)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
