export interface QueueItemStatusLike {
  status?: string | null
}

export type SafeReloadReason =
  | "ok"
  | "pending_sales"
  | "sync_in_progress"
  | "queue_check_failed"

export interface SafeReloadDecision {
  canReload: boolean
  blockingCount: number
  reason: SafeReloadReason
}

export interface SafeReloadDependencies {
  getQueueItems: () => Promise<QueueItemStatusLike[]>
  isSyncing: () => boolean
}

export interface SafeUpdateControllerDependencies extends SafeReloadDependencies {
  reload: () => void
  onDeferred?: (decision: SafeReloadDecision) => void
}

export interface SafeUpdateRequestOptions {
  activateWaiting?: () => void
  reloadOnReady?: boolean
}

/**
 * Counts records in `sales_sync_queue` that are not safely completed on the server.
 * Pending, in-flight (`syncing`), and failed-awaiting-retry records all block forced reloads.
 */
export function countBlockingSyncQueueItems(
  items: QueueItemStatusLike[] | null | undefined
): number {
  if (!Array.isArray(items) || items.length === 0) return 0
  let blocking = 0
  for (const item of items) {
    if (!item || item.status !== "completed") {
      blocking += 1
    }
  }
  return blocking
}

/**
 * Fails closed: if sync is in progress, unsynced sales exist, or the IndexedDB
 * queue cannot be read reliably, defer the PWA reload instead of risking data loss.
 */
export async function evaluateSafeUpdateReload(
  deps: SafeReloadDependencies
): Promise<SafeReloadDecision> {
  if (deps.isSyncing()) {
    return { canReload: false, blockingCount: 0, reason: "sync_in_progress" }
  }

  try {
    const items = await deps.getQueueItems()
    const blockingCount = countBlockingSyncQueueItems(items)
    if (blockingCount > 0) {
      return { canReload: false, blockingCount, reason: "pending_sales" }
    }
    return { canReload: true, blockingCount: 0, reason: "ok" }
  } catch {
    return { canReload: false, blockingCount: -1, reason: "queue_check_failed" }
  }
}

export function createSafeUpdateController(deps: SafeUpdateControllerDependencies) {
  let hasReloaded = false
  let deferredUpdate = false
  let deferredReloadRequested = false
  let deferredActivateWaiting: (() => void) | null = null
  let notifiedDeferred = false

  const executeReloadOnce = () => {
    if (hasReloaded) return
    hasReloaded = true
    deferredUpdate = false
    deferredReloadRequested = false
    deferredActivateWaiting = null
    deps.reload()
  }

  const requestUpdate = async (
    options: SafeUpdateRequestOptions = {}
  ): Promise<SafeReloadDecision> => {
    const { activateWaiting, reloadOnReady = true } = options
    if (hasReloaded) {
      return { canReload: false, blockingCount: 0, reason: "ok" }
    }

    const decision = await evaluateSafeUpdateReload(deps)
    if (!decision.canReload) {
      deferredUpdate = true
      if (reloadOnReady) deferredReloadRequested = true
      if (activateWaiting) deferredActivateWaiting = activateWaiting
      if (!notifiedDeferred) {
        notifiedDeferred = true
        deps.onDeferred?.(decision)
      }
      return decision
    }

    notifiedDeferred = false
    if (activateWaiting) {
      activateWaiting()
      if (reloadOnReady) {
        deferredUpdate = true
        deferredReloadRequested = true
      }
      return decision
    }

    if (reloadOnReady) {
      executeReloadOnce()
    }
    return decision
  }

  const onSyncStatusChanged = async (status: {
    isSyncing: boolean
    pendingCount: number
  }): Promise<SafeReloadDecision | null> => {
    if (!deferredUpdate || hasReloaded) return null
    if (status.isSyncing || status.pendingCount > 0) return null

    const decision = await evaluateSafeUpdateReload(deps)
    if (!decision.canReload) {
      return decision
    }

    notifiedDeferred = false
    const activate = deferredActivateWaiting
    deferredActivateWaiting = null
    if (activate) {
      activate()
      return decision
    }

    if (deferredReloadRequested) {
      executeReloadOnce()
    }
    return decision
  }

  return {
    requestUpdate,
    onSyncStatusChanged,
    hasDeferredUpdate: () => deferredUpdate,
    hasReloaded: () => hasReloaded,
  }
}
