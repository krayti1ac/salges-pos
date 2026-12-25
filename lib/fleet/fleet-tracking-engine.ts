// Fleet GPS Tracking Engine - Pure TypeScript, no React/DOM dependencies
// This engine will be verbatim copied to salges-desktop and shared-files-parity.test.mjs

export const NADOR_DEPOT_COORDS = { lat: 35.165578, lng: -2.958782 };
export const DEFAULT_GEOFENCE_RADIUS_M = 250;

/**
 * Calculate haversine distance in meters between two coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): { meters: number; km: number } {
  const R = 6371000; // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const meters = R * c;
  return { meters, km: meters / 1000 };
}

/**
 * Evaluate geofence status for a ping against a client location.
 * Returns { distanceMeters, status } where status is 'INSIDE' | 'OUTSIDE' | 'UNKNOWN'.
 */
export function evaluateGeofence(
  pingLat: number,
  pingLng: number,
  clientLat: number,
  clientLng: number,
  radiusM = DEFAULT_GEOFENCE_RADIUS_M
): { distanceMeters: number; status: "INSIDE" | "OUTSIDE" | "UNKNOWN" } {
  const { meters } = haversineDistanceMeters(pingLat, pingLng, clientLat, clientLng);
  if (isNaN(meters)) {
    return { distanceMeters: 0, status: "UNKNOWN" };
  }
  return {
    distanceMeters: meters,
    status: meters <= radiusM ? "INSIDE" : "OUTSIDE",
  };
}

/**
 * Build a unified GPS ping event with a unique ID and coordinate validation.
 * Returns null if coordinates are invalid (out of range or 0,0).
 */
export function buildGpsPingEvent(
  sellerCode: string,
  sellerName: string,
  vehicleId: string | null,
  agencyCode: string | null,
  eventType: "PING" | "SALE" | "VISIT" | "PAYMENT" | "CLIENT_POINTAGE",
  latitude: number,
  longitude: number,
  options: {
    accuracy_m?: number | null;
    speed_kmh?: number | null;
    client_code?: string;
    client_name?: string;
    geofence_distance_m?: number | null;
    geofence_status?: "INSIDE" | "OUTSIDE" | "UNKNOWN";
    source?: "PDA" | "TRACCAR";
    isOffline?: boolean;
    recorded_at?: Date;
  } = {}
): {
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
} | null {
  // Validate coordinates: must be within valid ranges and not 0,0
  if (
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180 ||
    (latitude === 0 && longitude === 0)
  ) {
    return null;
  }

  const id = `gps-${Date.now()}-${Math.random()
    .toString(36)
    .substr(2, 9)}`;
  const now = options.recorded_at ?? new Date();

  return {
    id,
    seller_code: sellerCode,
    seller_name: sellerName,
    vehicle_id: vehicleId || null,
    agency_code: agencyCode || "",
    event_type: eventType,
    latitude,
    longitude,
    accuracy_m: options.accuracy_m ?? null,
    speed_kmh: options.speed_kmh ?? null,
    client_code: options.client_code ?? null,
    client_name: options.client_name ?? null,
    geofence_distance_m: options.geofence_distance_m ?? null,
    geofence_status: options.geofence_status ?? "UNKNOWN",
    source: options.source ?? "PDA",
    is_offline: options.isOffline ?? false,
    recorded_at: now.toISOString(),
  };
}

/**
 * Compute daily track statistics from an array of GPS pings.
 */
export function computeDailyTrackStats(pings: Array<{
  latitude: number;
  longitude: number;
  recorded_at: string;
}>): {
  totalDistanceKm: number;
  numStops: number;
  geofenceCrossings: number;
  firstPing: string;
  lastPing: string;
} {
  if (pings.length === 0) {
    return { totalDistanceKm: 0, numStops: 0, geofenceCrossings: 0, firstPing: "", lastPing: "" };
  }

  // Sort pings by recorded_at
  const sorted = [...pings].sort((a, b) =>
    new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
  );

  let totalDistanceKm = 0;
  let numStops = 0;
  let geofenceCrossings = 0;
  let prevLat: number | null = null;
  let prevLng: number | null = null;

  for (const ping of sorted) {
    const { km } = haversineDistanceMeters(
      prevLat ?? ping.latitude,
      prevLng ?? ping.longitude,
      ping.latitude,
      ping.longitude
    );
    totalDistanceKm += km;

    // Count stop if speed is 0 or distance from previous is very small
    if (prevLat !== null && prevLng !== null) {
      const dist = haversineDistanceMeters(prevLat, prevLng, ping.latitude, ping.longitude).meters;
      if (dist < 10) {
        numStops++;
      }
    }
    prevLat = ping.latitude;
    prevLng = ping.longitude;
  }

  // Count geofence crossings by checking consecutive pings against depot
  let lastGeofenceStatus: "INSIDE" | "OUTSIDE" | "UNKNOWN" = "UNKNOWN";
  for (const ping of sorted) {
    const { status } = evaluateGeofence(
      ping.latitude,
      ping.longitude,
      NADOR_DEPOT_COORDS.lat,
      NADOR_DEPOT_COORDS.lng,
      DEFAULT_GEOFENCE_RADIUS_M
    );
    if (lastGeofenceStatus !== "UNKNOWN" && lastGeofenceStatus !== status) {
      geofenceCrossings++;
    }
    lastGeofenceStatus = status;
  }

  return {
    totalDistanceKm: Math.round(totalDistanceKm * 100) / 100,
    numStops,
    geofenceCrossings,
    firstPing: new Date(sorted[0].recorded_at).toISOString(),
    lastPing: new Date(sorted[sorted.length - 1].recorded_at).toISOString(),
  };
}

/**
 * Compute sector coverage percentage for clients, identifying empty/untouched sectors.
 * 
 * @param clients Array of client objects with sector information
 * @param visitedClientCodesTodayOrWeek Set of client codes visited today or this week
 * @returns Object with coverage percentages and empty sectors
 */
export function computeSectorCoverage(
  clients: Array<{ sector?: string; code: string; name: string }>,
  visitedClientCodesTodayOrWeek: Set<string>
): {
  sectorCoverage: Record<string, { percentage: number; totalClients: number; visitedClients: number }>;
  emptySectors: string[];
  totalSectors: number;
  coveredSectors: number;
} {
  // Group clients by sector
  const sectorClients: Record<string, Array<{ code: string; name: string }>> = {};
  
  for (const client of clients) {
    if (!client.sector) continue;
    if (!sectorClients[client.sector]) {
      sectorClients[client.sector] = [];
    }
    sectorClients[client.sector].push({ code: client.code, name: client.name });
  }

  const sectorCoverage: Record<string, { percentage: number; totalClients: number; visitedClients: number }> = {};
  let totalSectors = 0;
  let coveredSectors = 0;
  const emptySectors: string[] = [];

  for (const [sector, sectorClientList] of Object.entries(sectorClients)) {
    totalSectors++;
    const visitedInSector = sectorClientList.filter(c =>
      visitedClientCodesTodayOrWeek.has(c.code)
    );
    
    const total = sectorClientList.length;
    const visited = visitedInSector.length;
    const percentage = total > 0 ? Math.round((visited / total) * 100) : 0;
    
    sectorCoverage[sector] = { percentage, totalClients: total, visitedClients: visited };
    
    if (visited === 0) {
      emptySectors.push(sector);
    } else {
      coveredSectors++;
    }
  }

  // Also check for sectors that exist in visited codes but not in client list
  // (already covered by visited clients)
  
  return {
    sectorCoverage,
    emptySectors,
    totalSectors,
    coveredSectors,
  };
}