import {
  buildFieldAuditEvent,
  type BuildFieldAuditEventInput,
  type FieldAuditEvent,
} from "./field-audit-engine"

const QUEUE_STORAGE_KEY = "salges:field-audit:pending"
const MAX_PENDING_AUDIT_EVENTS = 500
const FLUSH_BATCH_SIZE = 100
const AUDIT_ENDPOINT = "/api/pos-audit-log"

type AuditStorage = {
  read(): FieldAuditEvent[]
  write(events: FieldAuditEvent[]): void
}

const memoryStorage: AuditStorage = {
  read: () => memoryQueue,
  write: (events) => {
    memoryQueue = events
  },
}

let memoryQueue: FieldAuditEvent[] = []

function getStorage(): AuditStorage {
  if (typeof localStorage === "undefined") return memoryStorage
  return {
    read: () => {
      try {
        const raw = localStorage.getItem(QUEUE_STORAGE_KEY)
        if (!raw) return []
        const parsed: unknown = JSON.parse(raw)
        if (!Array.isArray(parsed)) return []
        return parsed.filter(isQueueEvent)
      } catch {
        return memoryStorage.read()
      }
    },
    write: (events) => {
      try {
        localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(events))
      } catch {
        memoryStorage.write(events)
      }
    },
  }
}

function isQueueEvent(value: unknown): value is FieldAuditEvent {
  if (!value || typeof value !== "object") return false
  const event = value as Partial<FieldAuditEvent>
  return (
    typeof event.id === "string" &&
    event.id.length > 0 &&
    typeof event.action_type === "string" &&
    typeof event.summary === "string" &&
    (event.metadata === undefined || (event.metadata !== null && typeof event.metadata === "object"))
  )
}

function readQueue(): FieldAuditEvent[] {
  return getStorage().read()
}

function writeQueue(events: FieldAuditEvent[]): void {
  getStorage().write(events)
}

function enqueueAuditEvent(event: FieldAuditEvent): void {
  const queue = readQueue()
  const next = [...queue.filter((item) => item.id !== event.id), event]
  writeQueue(next.slice(-MAX_PENDING_AUDIT_EVENTS))
}

function isOnline(): boolean {
  if (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean") {
    return navigator.onLine
  }
  return true
}

let flushInFlight: Promise<boolean> | null = null

function isFieldAuditEvent(
  value: BuildFieldAuditEventInput | FieldAuditEvent
): value is FieldAuditEvent {
  return (
    typeof value === "object" &&
    value !== null &&
    "action_type" in value &&
    "summary" in value &&
    "id" in value
  )
}

function fromEvent(event: FieldAuditEvent): BuildFieldAuditEventInput {
  return {
    id: event.id,
    sellerCode: event.seller_code,
    sellerName: event.seller_name,
    agencyCode: event.agency_code,
    actionType: event.action_type,
    entityType: event.entity_type,
    entityId: event.entity_id,
    amount: event.amount,
    summary: event.summary,
    metadata: event.metadata,
    isOffline: event.is_offline,
    occurredAt: event.occurred_at,
  }
}

export function logFieldAuditEvent(
  input: BuildFieldAuditEventInput | FieldAuditEvent
): void {
  try {
    const event = isFieldAuditEvent(input)
      ? buildFieldAuditEvent(fromEvent(input))
      : buildFieldAuditEvent(input)
    enqueueAuditEvent(event)
    if (isOnline()) void flushPendingAuditLogs()
  } catch {
    return
  }
}

export async function flushPendingAuditLogs(): Promise<boolean> {
  if (flushInFlight) return flushInFlight

  flushInFlight = (async () => {
    try {
      const queue = readQueue()
      if (queue.length === 0) return true
      if (!isOnline()) return false

      const batch = queue.slice(0, FLUSH_BATCH_SIZE)
      const response = await fetch(AUDIT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ events: batch }),
        keepalive: true,
      })

      if (!response.ok) return false

      let payload: { received?: unknown; failed?: unknown } | null = null
      try {
        payload = (await response.json()) as { received?: unknown; failed?: unknown }
      } catch {
        payload = null
      }

      const received = new Set(
        Array.isArray(payload?.received)
          ? (payload.received as string[])
          : batch.map((event) => event.id)
      )
      const failed = new Set(Array.isArray(payload?.failed) ? (payload.failed as string[]) : [])
      const remaining = queue.filter(
        (event) => !(received.has(event.id) && !failed.has(event.id))
      )
      writeQueue(remaining)
      return remaining.length === 0
    } catch {
      return false
    } finally {
      flushInFlight = null
    }
  })()

  return flushInFlight
}

export function getPendingAuditEvents(): FieldAuditEvent[] {
  return readQueue()
}

export function clearPendingAuditEvents(): void {
  writeQueue([])
}

export function getMaxPendingAuditEvents(): number {
  return MAX_PENDING_AUDIT_EVENTS
}

export function getAuditQueueStorageKey(): string {
  return QUEUE_STORAGE_KEY
}