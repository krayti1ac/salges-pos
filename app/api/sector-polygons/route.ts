import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getSharedFilePath, readJsonSafely, writeJsonAtomically } from '@/lib/shared-paths'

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

const SHARED_FILE = 'shared-sector-polygons.json'

function getPolygonsPath() {
  return getSharedFilePath(SHARED_FILE)
}

const DEFAULT_POLYGONS: SectorPolygon[] = []

export async function GET(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const filePath = getPolygonsPath()
    const data = await readJsonSafely<SectorPolygon[]>(filePath, DEFAULT_POLYGONS)
    return NextResponse.json({ success: true, polygons: data })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const body = await req.json()
    const { action, ...payload } = body

    const filePath = getPolygonsPath()
    const currentPolygons = await readJsonSafely<SectorPolygon[]>(filePath, DEFAULT_POLYGONS)

    let updatedPolygons: SectorPolygon[]

    switch (action) {
      case 'create': {
        const now = new Date().toISOString()
        const newPolygon: SectorPolygon = {
          id: `poly-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          sectorId: payload.sectorId,
          sectorName: payload.sectorName,
          sectorCode: payload.sectorCode,
          name: payload.name,
          representativeId: payload.representativeId,
          representativeName: payload.representativeName,
          color: payload.color || '#1a73e8',
          fillOpacity: payload.fillOpacity ?? 0.2,
          strokeOpacity: payload.strokeOpacity ?? 0.9,
          strokeWeight: payload.strokeWeight ?? 3,
          coordinates: payload.coordinates || [],
          createdAt: now,
          updatedAt: now,
        }
        updatedPolygons = [...currentPolygons, newPolygon]
        break
      }
      case 'update': {
        const { id, ...updates } = payload
        updatedPolygons = currentPolygons.map((p) =>
          p.id === id ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p
        )
        break
      }
      case 'delete': {
        const { id } = payload
        updatedPolygons = currentPolygons.filter((p) => p.id !== id)
        break
      }
      case 'bulkUpdate': {
        const { polygons } = payload
        updatedPolygons = polygons
        break
      }
      default:
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
    }

    await writeJsonAtomically(filePath, updatedPolygons)
    return NextResponse.json({ success: true, polygons: updatedPolygons })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 })
  }
}