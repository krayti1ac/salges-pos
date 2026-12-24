export const FIELD_AUDIT_ACTION_TYPES = [
  "SALE_CREATED",
  "SALE_EDITED",
  "SALE_DELETED",
  "CART_CLEARED",
  "PAYMENT_RECORDED",
  "PAYMENT_EDITED",
  "CLIENT_CREATED",
  "CLIENT_EDITED",
  "PRICE_OVERRIDE",
  "DISCOUNT_APPLIED",
  "CREDIT_LIMIT_BLOCKED",
  "CLOTURE_SUBMITTED",
] as const

export type FieldAuditActionType = (typeof FIELD_AUDIT_ACTION_TYPES)[number]

export type FieldAuditSeverity = "INFO" | "WARNING" | "CRITICAL"

export type FieldAuditEntityType = "sale" | "payment" | "client" | "cart" | "cloture"

export type FieldAuditMetadata = Record<string, unknown>

export interface FieldAuditEvent {
  id: string
  seller_code: string
  seller_name: string | null
  agency_code: string | null
  action_type: FieldAuditActionType
  severity: FieldAuditSeverity
  entity_type: FieldAuditEntityType | null
  entity_id: string | null
  amount: number | null
  summary: string
  metadata: FieldAuditMetadata
  is_offline: boolean
  occurred_at: string
  synced_at: string | null
}

export interface BuildFieldAuditEventInput {
  id?: string | null
  sellerCode: string
  sellerName?: string | null
  agencyCode?: string | null
  actionType: FieldAuditActionType
  entityType?: FieldAuditEntityType | string | null
  entityId?: string | number | null
  amount?: number | string | null
  summary: string
  metadata?: FieldAuditMetadata | null
  isOffline?: boolean
  occurredAt?: string | Date | number | null
}

const SENSITIVE_KEY_PATTERN =
  /password|passwd|token|secret|authorization|cookie|api[-_]?key|private[-_]?key|cvv|pin/i

const MAX_SUMMARY_LENGTH = 500
const MAX_METADATA_KEYS = 50
const MAX_METADATA_DEPTH = 6

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value === "string") {
    return value.trim().replace(/\s+/g, " ").slice(0, maxLength)
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value)
  }
  return ""
}

function normalizeEntityType(value: unknown): FieldAuditEntityType | null {
  const entityType = cleanText(value, 20).toLowerCase()
  if (
    entityType === "sale" ||
    entityType === "payment" ||
    entityType === "client" ||
    entityType === "cart" ||
    entityType === "cloture"
  ) {
    return entityType
  }
  return null
}

function normalizeAmount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const numeric = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(numeric)) return null
  return Math.round(numeric * 100) / 100
}

function sanitizeMetadataValue(
  value: unknown,
  depth: number,
  budget: { nodes: number }
): unknown {
  budget.nodes += 1
  if (budget.nodes > 500 || depth > MAX_METADATA_DEPTH) return "[REDACTED]"

  if (Array.isArray(value)) {
    return value
      .slice(0, 100)
      .map((item) => sanitizeMetadataValue(item, depth + 1, budget))
  }

  if (value && typeof value === "object") {
    const result: FieldAuditMetadata = {}
    for (const [key, child] of Object.entries(value as Record<string, unknown>).slice(
      0,
      MAX_METADATA_KEYS
    )) {
      result[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? "[REDACTED]"
        : sanitizeMetadataValue(child, depth + 1, budget)
    }
    return result
  }

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    value === null
  ) {
    return value
  }

  return "[REDACTED]"
}

function sanitizeMetadata(metadata: FieldAuditMetadata | null | undefined): FieldAuditMetadata {
  if (!metadata || typeof metadata !== "object") return {}
  return sanitizeMetadataValue(metadata, 0, { nodes: 0 }) as FieldAuditMetadata
}

function countCartItems(metadata: FieldAuditMetadata): number {
  const directValues = [
    metadata.item_count,
    metadata.itemCount,
    metadata.line_count,
    metadata.lineCount,
    metadata.items_count,
    metadata.itemsCount,
  ]
  for (const value of directValues) {
    if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.floor(value))
    if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
      return Math.max(0, Math.floor(Number(value)))
    }
  }

  for (const key of ["items", "cart", "cart_items", "cartItems", "lines", "lineItems"]) {
    const value = metadata[key]
    if (Array.isArray(value)) return value.length
  }

  return 0
}

export function resolveAuditSeverity(
  actionType: FieldAuditActionType,
  metadata: FieldAuditMetadata | null | undefined
): FieldAuditSeverity {
  const meta = metadata && typeof metadata === "object" ? metadata : {}

  switch (actionType) {
    case "SALE_DELETED":
      return "CRITICAL"
    case "PRICE_OVERRIDE":
    case "CREDIT_LIMIT_BLOCKED":
      return "WARNING"
    case "CART_CLEARED":
      return countCartItems(meta) >= 3 ? "WARNING" : "INFO"
    default:
      return "INFO"
  }
}

export function generateAuditId(): string {
  const cryptoObj = globalThis.crypto
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID()
  }
  return `audit_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function normalizeOccurredAt(value: unknown): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? new Date().toISOString() : value.toISOString()
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString()
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString()
  }
  return new Date().toISOString()
}

export function buildFieldAuditEvent(
  input: BuildFieldAuditEventInput
): FieldAuditEvent {
  const sellerCode = cleanText(input.sellerCode, 64) || "UNKNOWN"
  const metadata = sanitizeMetadata(input.metadata)

  return {
    id: cleanText(input.id, 120) || generateAuditId(),
    seller_code: sellerCode,
    seller_name: cleanText(input.sellerName, 120) || null,
    agency_code: cleanText(input.agencyCode, 60) || null,
    action_type: input.actionType,
    severity: resolveAuditSeverity(input.actionType, metadata),
    entity_type: normalizeEntityType(input.entityType),
    entity_id: cleanText(input.entityId, 120) || null,
    amount: normalizeAmount(input.amount),
    summary: cleanText(input.summary, MAX_SUMMARY_LENGTH) || "Field audit event",
    metadata,
    is_offline: Boolean(input.isOffline),
    occurred_at: normalizeOccurredAt(input.occurredAt),
    synced_at: null,
  }
}

export function isErofsError(error: unknown): boolean {
  if (!error) return false
  const candidate = error as { code?: unknown; status?: unknown; message?: unknown }
  const code = typeof candidate.code === "string" ? candidate.code : ""
  const status = typeof candidate.status === "number" ? String(candidate.status) : ""
  const message = typeof candidate.message === "string" ? candidate.message : String(error)
  return /EROFS|read-only file system|read only filesystem|\b507\b/i.test(
    `${code} ${status} ${message}`
  )
}