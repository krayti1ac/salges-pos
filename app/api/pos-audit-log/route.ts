import { NextResponse } from "next/server"
import { requireSellerSessionApi } from "@/lib/auth/require-seller-session"
import { createClient } from "@/lib/supabase/server"
import {
  FIELD_AUDIT_ACTION_TYPES,
  buildFieldAuditEvent,
  isErofsError,
  type BuildFieldAuditEventInput,
  type FieldAuditActionType,
  type FieldAuditMetadata,
} from "@/lib/audit/field-audit-engine"

export const runtime = "nodejs"

const MAX_EVENTS_PER_REQUEST = 500

function isActionType(value: string): value is FieldAuditActionType {
  return (FIELD_AUDIT_ACTION_TYPES as readonly string[]).includes(value)
}

function toEntityId(value: unknown): string | number | null {
  if (typeof value === "string" || typeof value === "number") return value
  return null
}

function toBuildInput(
  raw: Record<string, unknown>,
  sellerCode: string,
  sellerName: string,
  agencyCode: string
): BuildFieldAuditEventInput | null {
  const actionType = String(raw.action_type ?? raw.actionType ?? "")
  if (!isActionType(actionType)) return null

  const metadata =
    raw.metadata && typeof raw.metadata === "object" && !Array.isArray(raw.metadata)
      ? (raw.metadata as FieldAuditMetadata)
      : {}

  const occurredAt =
    typeof raw.occurred_at === "string"
      ? raw.occurred_at
      : typeof raw.occurredAt === "string"
        ? raw.occurredAt
        : null

  return {
    id: typeof raw.id === "string" ? raw.id : undefined,
    sellerCode,
    sellerName,
    agencyCode,
    actionType,
    entityType:
      typeof raw.entity_type === "string"
        ? raw.entity_type
        : typeof raw.entityType === "string"
          ? raw.entityType
          : null,
    entityId: toEntityId(raw.entity_id ?? raw.entityId),
    amount:
      typeof raw.amount === "number"
        ? raw.amount
        : typeof raw.amount === "string"
          ? raw.amount
          : null,
    summary: typeof raw.summary === "string" ? raw.summary : "",
    metadata,
    isOffline: Boolean(raw.is_offline ?? raw.isOffline ?? false),
    occurredAt,
  }
}

export async function POST(request: Request) {
  const auth = await requireSellerSessionApi()
  if ("response" in auth) return auth.response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 })
  }

  const rawEvents = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as { events?: unknown }).events)
      ? (body as { events: unknown[] }).events
      : null

  if (!rawEvents) {
    return NextResponse.json({ ok: false, error: "events array is required" }, { status: 400 })
  }

  const sellerCode = String(auth.session.seller.seller_code || "").trim()
  const sellerName = String(auth.session.seller.full_name || "").trim()
  const agencyCode = String(auth.session.agency?.code || "").trim()

  const accepted: Record<string, unknown>[] = []
  const acceptedIds: string[] = []
  const droppedIds: string[] = []
  let skipped = 0

  for (const raw of rawEvents.slice(0, MAX_EVENTS_PER_REQUEST)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      skipped += 1
      continue
    }
    const input = toBuildInput(
      raw as Record<string, unknown>,
      sellerCode,
      sellerName,
      agencyCode
    )
    if (!input) {
      if (typeof (raw as Record<string, unknown>).id === "string") {
        droppedIds.push((raw as Record<string, unknown>).id as string)
      }
      skipped += 1
      continue
    }
    const event = buildFieldAuditEvent(input) as unknown as Record<string, unknown>
    accepted.push(event)
    acceptedIds.push(String(event.id))
  }

  if (accepted.length === 0) {
    return NextResponse.json({
      ok: true,
      received: [] as string[],
      skipped,
      dropped: droppedIds,
    })
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase
      .from("pos_field_audit_log")
      .upsert(accepted, { onConflict: "id" })

    if (error) {
      if (isErofsError(error)) {
        return NextResponse.json(
          {
            ok: false,
            reason: "EROFS",
            retryable: true,
            received: [] as string[],
            skipped,
            dropped: droppedIds,
          },
          { status: 503 }
        )
      }
      return NextResponse.json(
        {
          ok: false,
          reason: "storage",
          retryable: true,
          received: [] as string[],
          skipped,
          dropped: droppedIds,
        },
        { status: 502 }
      )
    }

    return NextResponse.json({
      ok: true,
      received: acceptedIds,
      skipped,
      dropped: droppedIds,
    })
  } catch (error) {
    if (isErofsError(error)) {
      return NextResponse.json(
        {
          ok: false,
          reason: "EROFS",
          retryable: true,
          received: [] as string[],
          skipped,
          dropped: droppedIds,
        },
        { status: 503 }
      )
    }
    return NextResponse.json(
      {
        ok: false,
        reason: "storage",
        retryable: true,
        received: [] as string[],
        skipped,
        dropped: droppedIds,
      },
      { status: 502 }
    )
  }
}