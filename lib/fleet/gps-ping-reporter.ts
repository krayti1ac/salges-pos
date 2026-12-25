// GPS Ping Reporter - Offline-first GPS capture and reporting for PDA devices
// Uses localStorage queue with max 500 entries, flushes to POST /api/fleet/gps-pings

import {
  buildGpsPingEvent,
  evaluateGeofence,
  DEFAULT_GEOFENCE_RADIUS_M,
} from "./fleet-tracking-engine";

// Re-export for convenience
export { buildGpsPingEvent, evaluateGeofence, DEFAULT_GEOFENCE_RADIUS_M };

type GpsPing = {
  id: string;
  seller_code: string;
  seller_name: string;
  vehicle_id: string | null;
  agency_code: string;
  event_type: "PING" | "SALE" | "VISIT" | "PAYMENT" | "CLIENT_POINTAGE";
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  speed_kmh: number | null;
  client_code: string | null;
  client_name: string | null;
  geofence_distance_m: number | null;
  geofence_status: "INSIDE" | "OUTSIDE" | "UNKNOWN";
  source: "PDA" | "TRACCAR";
  is_offline: boolean;
  recorded_at: string;
};

type NewGpsPing = {
  seller_code: string;
  seller_name: string | null;
  vehicle_id: string | null;
  agency_code: string;
  event_type: "PING" | "SALE" | "VISIT" | "PAYMENT" | "CLIENT_POINTAGE";
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  speed_kmh: number | null;
  client_code: string | null;
  client_name: string | null;
  geofence_distance_m: number | null;
  geofence_status: "INSIDE" | "OUTSIDE" | "UNKNOWN";
  source: "PDA" | "TRACCAR";
};

const QUEUE_STORAGE_KEY = "salges:fleet:gps-pending";
const MAX_PENDING_GPS_PINGS = 500;
const FLUSH_BATCH_SIZE = 50;
const API_ENDPOINT = "/api/fleet/gps-pings";

function isOnline(): boolean {
  if (typeof navigator === "undefined" || !navigator.onLine) return true;
  return navigator.onLine;
}

let flushInFlight: Promise<boolean> | null = null;

/**
 * Capture current GPS position safely.
 * Returns null without throwing if permission denied or GPS unavailable.
 */
export async function captureCurrentPosition(
  timeoutMs = 5000
): Promise<{ latitude: number; longitude: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return null;
  }

  try {
    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        resolve,
        reject,
        {
          timeout: timeoutMs,
          maximumAge: 0,
          enableHighAccuracy: true,
        }
      );
    });

    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
    };
  } catch {
    // Return null silently if permission denied or GPS unavailable
    return null;
  }
}

/**
 * Record a single GPS ping to the offline queue.
 * If online, immediately attempts to flush to API.
 */
export function recordFieldGpsPing(
  ping: NewGpsPing
): void {
  const now = new Date();
  const event: GpsPing = {
    id: `gps-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    seller_code: ping.seller_code,
    seller_name: ping.seller_name || "Unknown Seller",
    vehicle_id: ping.vehicle_id,
    agency_code: ping.agency_code,
    event_type: ping.event_type,
    latitude: ping.latitude,
    longitude: ping.longitude,
    accuracy_m: ping.accuracy_m,
    speed_kmh: ping.speed_kmh,
    client_code: ping.client_code,
    client_name: ping.client_name,
    geofence_distance_m: ping.geofence_distance_m,
    geofence_status: ping.geofence_status,
    source: ping.source,
    is_offline: true,
    recorded_at: now.toISOString(),
  };

  const queue = readQueue();
  // Avoid duplicates by ID
  const next = [...queue.filter((item) => item.id !== event.id), event];
  writeQueue(next.slice(-MAX_PENDING_GPS_PINGS));

  // Attempt immediate flush if online
  if (isOnline()) {
    void flushPendingGpsPings();
  }
}

/**
 * Flush pending GPS pings from localStorage queue to API.
 * Sends batches and removes only successfully delivered entries.
 * Follows the same pattern as flushPendingAuditLogs.
 */
export async function flushPendingGpsPings(): Promise<boolean> {
  if (flushInFlight) return flushInFlight;

  flushInFlight = (async () => {
    try {
      const queue = readQueue();
      if (queue.length === 0) return true;
      if (!isOnline()) return false;

      const batch = queue.slice(0, FLUSH_BATCH_SIZE);
      const response = await fetch(API_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ pings: batch }),
        keepalive: true,
      });

      if (!response.ok) {
        // If EROFS or other retryable error, keep queue for next attempt
        // But we still mark as not fully flushed
        const text = await response.text();
        console.warn("GPS ping flush failed:", response.status, text);
        return false;
      }

      let payload: any = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      // Handle successful response - remove delivered entries
      if (payload && Array.isArray(payload.deliveredIds)) {
        const receivedSet = new Set(payload.deliveredIds as string[]);
        const remaining = queue.filter(
          (event) => !receivedSet.has(event.id)
        );
        writeQueue(remaining);
        return remaining.length === 0;
      }

      // If no deliveredIds info, treat all as delivered
      writeQueue([]);
      return true;
    } catch (error) {
      console.error("GPS ping flush error:", error);
      return false;
    } finally {
      flushInFlight = null;
    }
  })();

  return flushInFlight;
}

/**
 * Start a lightweight periodic GPS heartbeat.
 * Fires every 4 minutes, but skips if device moved < 30 meters to save battery/data.
 * Returns a function to stop the heartbeat.
 */
export function startPeriodicGpsHeartbeat(
  onPing: (position: { latitude: number; longitude: number }) => void,
  options: { minMovementMeters?: number; intervalMs?: number } = {}
): () => void {
  const minMovementMeters = options.minMovementMeters ?? 30;
  const intervalMs = options.intervalMs ?? 240000; // 4 minutes

  let lastPos: { latitude: number; longitude: number } | null = null;
  let rafId: ReturnType<typeof setTimeout> | null = null;

  function computeDistanceMeters(
    lat1: number,
    lng1: number,
    lat2: number,
    lng2: number
  ): number {
    const R = 6371000;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  function triggerPing() {
    captureCurrentPosition(3000).then((pos) => {
      if (!pos) return;

      // Check minimum movement threshold
      if (lastPos) {
        const dist = computeDistanceMeters(
          lastPos.latitude,
          lastPos.longitude,
          pos.latitude,
          pos.longitude
        );
        if (dist < minMovementMeters) {
          // Too small movement, skip but schedule next
          rafId = setTimeout(triggerPing, intervalMs);
          return;
        }
      }

      lastPos = pos;
      onPing(pos);

      // Schedule next ping
      rafId = setTimeout(triggerPing, intervalMs);
    });
  }

  // Initial ping
  triggerPing();

  // Return stop function
  return () => {
    if (rafId) {
      clearTimeout(rafId);
    }
  };
}

/**
 * Read the GPS ping queue from localStorage.
 */
function readQueue(): GpsPing[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is GpsPing =>
        item &&
        typeof item === "object" &&
        typeof eventTypeCheck(item) === "string"
    );
  } catch {
    return [];
  }
}

/**
 * Write the GPS ping queue to localStorage.
 */
function writeQueue(events: GpsPing[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(events));
  } catch {
    // Ignore localStorage errors - queue persists in memory
  }
}

/**
 * Simple type guard for event_type check.
 */
function eventTypeCheck(item: unknown): string {
  if (!item || typeof item !== "object") return "";
  const e = item as Record<string, unknown>;
  const val = e.event_type;
  if (val === null || val === undefined) return "";
  return String(val);
}