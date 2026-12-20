import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getSharedFilePath, readJsonSafely, updateJsonAtomically, writeJsonAtomically } from '@/lib/shared-paths'
import { posSyncAffectationsToSupabase } from '@/lib/supabase/pos-sync'

function getSharedPaths() {
  return {
    clientsPath: getSharedFilePath('shared-clients-data.json'),
    affectationsPath: getSharedFilePath('shared-affectations.json'),
  }
}

function buildOwnerVariants(raw: string): string[] {
  const clean = String(raw || '').replace(/^dafouane\./i, '').trim()
  if (!clean) return []
  const codeOnly = clean.includes(':') ? clean.split(':')[0].trim() : clean
  const out = new Set<string>([clean, codeOnly])
  if (/^\d+$/.test(codeOnly)) {
    const stripped = codeOnly.replace(/^0+/, '') || '0'
    out.add(stripped)
    out.add(stripped.padStart(3, '0'))
  }
  return Array.from(out).filter(Boolean)
}

export async function GET(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const { searchParams } = new URL(req.url)
    const ownerCode = searchParams.get('ownerCode')
    const { affectationsPath } = getSharedPaths()

    const affectations = await readJsonSafely<Record<string, Record<string, boolean>>>(affectationsPath, {})

    if (ownerCode) {
      const variants = buildOwnerVariants(ownerCode)
      let map: Record<string, boolean> | null = null
      for (const v of variants) {
        if (affectations[v]) {
          map = affectations[v]
          break
        }
      }
      return NextResponse.json({ success: true, ownerCode, affectedMap: map })
    }

    return NextResponse.json({ success: true, affectations })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const body = await req.json()
    const { ownerCode, affectedMap, clients, targetOwnerCode, targetAffectedMap } = body

    if (!ownerCode && !clients) {
      return NextResponse.json({ error: 'ownerCode or clients required' }, { status: 400 })
    }

    const { affectationsPath, clientsPath } = getSharedPaths()

    // 1. Update shared-affectations.json atomically (with padded/unpadded code variants)
    if (ownerCode && affectedMap) {
      const clean = String(ownerCode).replace(/^dafouane\./i, '').trim()
      const targetClean = targetOwnerCode ? String(targetOwnerCode).replace(/^dafouane\./i, '').trim() : ''

      await updateJsonAtomically<Record<string, Record<string, boolean>>>(affectationsPath, {}, (current) => {
        const next = { ...(current && typeof current === 'object' ? current : {}) }
        for (const v of buildOwnerVariants(clean)) {
          next[v] = affectedMap
        }
        if (targetClean && targetAffectedMap) {
          for (const v of buildOwnerVariants(targetClean)) {
            next[v] = targetAffectedMap
          }
        }
        return next
      })

      await posSyncAffectationsToSupabase('clients', clean, affectedMap)
      if (targetClean && targetAffectedMap) {
        await posSyncAffectationsToSupabase('clients', targetClean, targetAffectedMap)
      }
    }

    // 2. Update shared-clients-data.json if updated clients provided
    if (Array.isArray(clients) && clients.length > 0) {
      await writeJsonAtomically(clientsPath, clients)
    }

    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed' }, { status: 500 })
  }
}
