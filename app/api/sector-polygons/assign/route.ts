import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getSharedFilePath, readJsonSafely, writeJsonAtomically, updateJsonAtomically } from '@/lib/shared-paths'
import { updateClient } from '@/lib/actions/clients'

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
  coordinates: Array<{ lat: number; lng: number }>
  createdAt: string
  updatedAt: string
}

const POLYGONS_FILE = 'shared-sector-polygons.json'

function getPolygonsPath() {
  return getSharedFilePath(POLYGONS_FILE)
}

function pointInPolygon(point: { lat: number; lng: number }, polygon: Array<{ lat: number; lng: number }>): boolean {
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

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const body = await req.json()
    const { ownerCode, action } = body

    if (action === 'assign') {
      // Get polygons
      const polygons = await readJsonSafely<SectorPolygon[]>(getPolygonsPath(), [])
      
      // Get clients for this owner
      const { getClientsByAgency } = await import('@/lib/actions/clients')
      const agencyKey = ownerCode // Using ownerCode as agency identifier
      const clients = await getClientsByAgency(agencyKey, ownerCode).catch(() => [])

      let assigned = 0
      const updates: Array<{ clientId: string; sector_id: string }> = []

      for (const client of clients) {
        if (
          typeof client.latitude === 'number' &&
          typeof client.longitude === 'number' &&
          Number.isFinite(client.latitude) &&
          Number.isFinite(client.longitude) &&
          (client.latitude !== 0 || client.longitude !== 0)
        ) {
          const point = { lat: client.latitude, lng: client.longitude }
          const containingPolygon = polygons.find(p => 
            p.coordinates.length >= 3 && pointInPolygon(point, p.coordinates)
          )
          
          if (containingPolygon && client.sector?.id !== containingPolygon.sectorId) {
            updates.push({
              clientId: client.id,
              sector_id: containingPolygon.sectorId
            })
            assigned++
          }
        }
      }

      // Batch update clients
      for (const update of updates) {
        try {
          await updateClient({ clientId: update.clientId, sector_id: update.sector_id })
        } catch (err) {
          console.error(`Failed to update client ${update.clientId}:`, err)
        }
      }

      return NextResponse.json({ success: true, assigned })
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 })
  }
}