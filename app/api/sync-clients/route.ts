import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import {
  getCandidateFilePaths,
  getSharedFilePath,
  readJsonSafely,
  updateJsonAtomically,
} from '@/lib/shared-paths'
import { normalizeCanonicalClientRecord } from '@/lib/canonical-client-normalizer'

function getClientFilePaths() {
  return getCandidateFilePaths('shared-clients-data.json', 'lib/data/ms_access_clients.json')
}

function mergeClientDynamicOps(
  incoming: Record<string, any>,
  existing?: Record<string, any>
): Record<string, any> {
  if (!existing) return normalizeCanonicalClientRecord(incoming)
  const inTs = incoming.updated_at ? Date.parse(String(incoming.updated_at)) : 0
  const exTs = existing.updated_at ? Date.parse(String(existing.updated_at)) : 0
  if (Number.isFinite(exTs) && exTs > (Number.isFinite(inTs) ? inTs : 0)) {
    return normalizeCanonicalClientRecord({
      ...incoming,
      solde: existing.solde ?? incoming.solde,
      soldeActuel: existing.soldeActuel ?? incoming.soldeActuel,
      balance: existing.balance ?? incoming.balance,
      soldeCasiers: existing.soldeCasiers ?? incoming.soldeCasiers,
      casiers_balance: existing.casiers_balance ?? incoming.casiers_balance,
      last_visit_at: existing.last_visit_at ?? incoming.last_visit_at,
      last_visit_outcome: existing.last_visit_outcome ?? incoming.last_visit_outcome,
      dernierVisite: existing.dernierVisite ?? incoming.dernierVisite,
      latitude: existing.latitude ?? incoming.latitude,
      longitude: existing.longitude ?? incoming.longitude,
      statutMagasin: existing.statutMagasin ?? incoming.statutMagasin,
      shop_status: existing.shop_status ?? incoming.shop_status,
      updated_at: existing.updated_at,
    })
  }
  return normalizeCanonicalClientRecord({
    ...incoming,
    soldeCasiers: incoming.soldeCasiers ?? existing.soldeCasiers ?? 0,
    casiers_balance: incoming.casiers_balance ?? existing.casiers_balance ?? 0,
  })
}

export async function GET() {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const paths = getClientFilePaths()
    const rawClients = await readJsonSafely<any[]>(paths, [])
    const clients = Array.isArray(rawClients)
      ? rawClients.map((c) => normalizeCanonicalClientRecord(c))
      : []

    return NextResponse.json({
      success: true,
      clients,
      count: clients.length,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to get clients' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const body = await req.json()
    const { clients, newClient, deletedId } = body

    const seedPaths = getClientFilePaths()
    const primaryPath = getSharedFilePath('shared-clients-data.json')

    if (!Array.isArray(clients) && !(newClient && newClient.id)) {
      return NextResponse.json({ error: 'No clients or newClient provided' }, { status: 400 })
    }

    const updated = await updateJsonAtomically<any[]>(primaryPath, [], async (current) => {
      const existingList =
        Array.isArray(current) && current.length > 0
          ? current
          : await readJsonSafely<any[]>(seedPaths, [])

      if (newClient && newClient.id) {
        const idx = existingList.findIndex((c) => String(c.id) === String(newClient.id))
        if (idx >= 0) {
          const next = [...existingList]
          next[idx] = mergeClientDynamicOps(newClient, existingList[idx])
          return next
        }
        return [normalizeCanonicalClientRecord(newClient), ...existingList]
      }

      const existingById = new Map<string, any>()
      for (const ex of existingList) {
        if (ex?.id !== undefined) existingById.set(String(ex.id), ex)
      }

      const incomingById = new Set<string>()
      const mergedIncoming = (clients as any[]).map((inc) => {
        const idKey = String(inc?.id ?? '')
        if (idKey) incomingById.add(idKey)
        return mergeClientDynamicOps(inc, existingById.get(idKey))
      })

      // Preserve clients on the server that are not in the incoming push (unless explicitly deleted).
      // This prevents Desktop-created clients (non c- UUIDs) from being wiped by a POS full sync.
      const preservedFromServer = existingList.filter((ex) => {
        const idKey = String(ex?.id ?? '')
        if (!idKey) return false
        if (deletedId && String(deletedId) === idKey) return false
        return !incomingById.has(idKey)
      })

      return [...preservedFromServer, ...mergedIncoming]
    })

    return NextResponse.json({ success: true, count: updated.length })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to save clients' }, { status: 500 })
  }
}
