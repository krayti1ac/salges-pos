export interface GeoPoint {
  lat: number
  lng: number
}

export interface SectorPolygon {
  id: string
  sectorId: string
  sectorName: string
  sectorCode: string
  name: string
  representativeId: string
  representativeName: string
  color: string
  fillOpacity: number
  strokeOpacity: number
  strokeWeight: number
  coordinates: GeoPoint[]
  createdAt: string
  updatedAt: string
}

function pointInPolygon(point: GeoPoint, polygon: GeoPoint[]): boolean {
  if (polygon.length < 3) return false

  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lat
    const yi = polygon[i].lng
    const xj = polygon[j].lat
    const yj = polygon[j].lng

    const intersect = yi > point.lng !== yj > point.lng &&
      point.lat < (xj - xi) * (point.lng - yi) / (yj - yi) + xi

    if (intersect) inside = !inside
  }
  return inside
}

export function findContainingPolygon(point: GeoPoint, polygons: SectorPolygon[]): SectorPolygon | null {
  for (const polygon of polygons) {
    if (polygon.coordinates.length >= 3 && pointInPolygon(point, polygon.coordinates)) {
      return polygon
    }
  }
  return null
}

export function assignClientsToPolygons(
  clients: Array<{ id: string; latitude?: number | null; longitude?: number | null }>,
  polygons: SectorPolygon[]
): Map<string, string> {
  const assignments = new Map<string, string>()

  for (const client of clients) {
    if (
      typeof client.latitude === 'number' &&
      typeof client.longitude === 'number' &&
      Number.isFinite(client.latitude) &&
      Number.isFinite(client.longitude) &&
      (client.latitude !== 0 || client.longitude !== 0)
    ) {
      const polygon = findContainingPolygon(
        { lat: client.latitude, lng: client.longitude },
        polygons
      )
      if (polygon) {
        assignments.set(client.id, polygon.sectorId)
      }
    }
  }

  return assignments
}

export function getPolygonCenter(polygon: GeoPoint[]): GeoPoint | null {
  if (polygon.length === 0) return null
  if (polygon.length === 1) return polygon[0]

  let latSum = 0
  let lngSum = 0
  for (const point of polygon) {
    latSum += point.lat
    lngSum += point.lng
  }
  return {
    lat: latSum / polygon.length,
    lng: lngSum / polygon.length,
  }
}

export function calculatePolygonArea(polygon: GeoPoint[]): number {
  if (polygon.length < 3) return 0

  let area = 0
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    area += (polygon[j].lat + polygon[i].lat) * (polygon[j].lng - polygon[i].lng)
  }
  return Math.abs(area / 2)
}

export function isValidPolygon(polygon: GeoPoint[]): boolean {
  return polygon.length >= 3
}

export function simplifyPolygon(polygon: GeoPoint[], tolerance: number = 0.0001): GeoPoint[] {
  if (polygon.length <= 2) return polygon

  const simplified: GeoPoint[] = [polygon[0]]
  for (let i = 1; i < polygon.length - 1; i++) {
    const prev = simplified[simplified.length - 1]
    const curr = polygon[i]
    const next = polygon[i + 1]

    const dist = Math.sqrt(
      Math.pow(curr.lat - prev.lat, 2) + Math.pow(curr.lng - prev.lng, 2)
    )

    if (dist > tolerance) {
      simplified.push(curr)
    }
  }
  simplified.push(polygon[polygon.length - 1])
  return simplified
}