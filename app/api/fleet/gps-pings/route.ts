import { NextResponse } from "next/server"
import { requireSellerSessionApi } from "@/lib/auth/require-seller-session"
import { createClient } from "@/lib/supabase/server"
import { isErofsError } from "@/lib/audit/field-audit-engine"

export const runtime = "nodejs"

const MAX_PINGS_PER_REQUEST = 500

export async function POST(request: Request) {
  const auth = await requireSellerSessionApi()
  if ("response" in auth) return auth.response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body" },
      { status: 400 }
    )
  }

  const pings = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as { pings?: unknown }).pings)
      ? (body as { pings: unknown[] }).pings
      : null

  if (!pings) {
    return NextResponse.json(
      { ok: false, error: "pings array is required" },
      { status: 400 }
    )
  }

  const sellerCode = String(auth.session.seller.seller_code || "").trim()
  const sellerName = String(auth.session.seller.full_name || "").trim()
  const agencyCode = String(auth.session.agency?.code || "").trim()

  // Validate and normalize pings
  const accepted: Record<string, unknown>[] = []
  const acceptedIds: string[] = []
  const droppedIds: string[] = []
  let skipped = 0

  const validEventTypes = ["PING", "SALE", "VISIT", "PAYMENT", "CLIENT_POINTAGE"]
  const validGeofenceStatuses = ["INSIDE", "OUTSIDE", "UNKNOWN"]
  const validSources = ["PDA", "TRACCAR"]

  for (const raw of pings.slice(0, MAX_PINGS_PER_REQUEST)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      skipped += 1
      continue
    }

    const {
      id,
      seller_code,
      seller_name,
      vehicle_id,
      agency_code,
      event_type,
      latitude,
      longitude,
      accuracy_m,
      speed_kmh,
      client_code,
      client_name,
      geofence_distance_m,
      geofence_status,
      source,
      is_offline,
      recorded_at,
      synced_at,
    } = raw as Record<string, unknown>

    // Validate required fields
    if (
      typeof latitude !== "number" ||
      typeof longitude !== "number" ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      if (typeof id === "string") {
        droppedIds.push(id as string)
      }
      skipped += 1
      continue
    }

    // Validate event_type
    const normalizedEventType =
      (event_type && validEventTypes.includes(event_type as string))
        ? (event_type as string)
        : "PING"

    // Validate geofence_status
    const normalizedGeofenceStatus =
      (geofence_status && validGeofenceStatuses.includes(geofence_status as string))
        ? (geofence_status as string)
        : "UNKNOWN"

    // Validate source
    const normalizedSource =
      (source && validSources.includes(source as string))
        ? (source as string)
        : "PDA"

    const normalizedSellerCode = seller_code || sellerCode
    const normalizedSellerName = seller_name || sellerName

    if (!normalizedSellerCode) {
      skipped += 1
      continue
    }

    // Build the record for upsert
    const record: Record<string, unknown> = {
      id: id || `${normalizedSellerCode}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      seller_code: normalizedSellerCode,
      seller_name: normalizedSellerName,
      agency_code: agency_code || normalizedSellerCode,
      event_type: normalizedEventType,
      latitude,
      longitude,
      accuracy_m: accuracy_m !== undefined ? accuracy_m : null,
      speed_kmh: speed_kmh !== undefined ? speed_kmh : null,
      client_code: client_code || null,
      client_name: client_name || null,
      geofence_distance_m: geofence_distance_m !== undefined ? geofence_distance_m : null,
      geofence_status: normalizedGeofenceStatus,
      source: normalizedSource,
      is_offline: is_offline !== undefined ? is_offline : false,
      recorded_at: recorded_at || new Date().toISOString(),
      synced_at: synced_at || new Date().toISOString(),
    }

    // Validate vehicle_id reference if present
    if (record.vehicle_id && typeof record.vehicle_id !== "string") {
      droppedIds.push(record.id as string)
      skipped += 1
      continue
    }

    accepted.push(record)
    acceptedIds.push(String(record.id))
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
      .from("vehicle_gps_pings")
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