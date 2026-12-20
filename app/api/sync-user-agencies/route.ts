import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import {
  getCandidateFilePaths,
  getSharedFilePath,
  readJsonSafely,
  updateJsonAtomically,
} from '@/lib/shared-paths'
import {
  findUserCredentialRecord,
  getUserLookupVariants,
  USER_CREDENTIALS_FILE,
  type StoredUserCredentialsDoc,
} from '@/lib/user-credentials-store'

export const dynamic = 'force-dynamic'

function buildUserVariants(raw: string): string[] {
  const clean = String(raw || '').replace(/^dafouane\./i, '').trim()
  if (!clean) return []
  const set = new Set<string>([clean, clean.toLowerCase(), clean.toUpperCase()])
  if (/^\d+$/.test(clean)) {
    const noZeros = clean.replace(/^0+/, '') || '0'
    set.add(noZeros)
    set.add(noZeros.padStart(3, '0'))
  }
  return Array.from(set).filter(Boolean)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export async function GET(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const { searchParams } = new URL(req.url)
    const username = searchParams.get('username')?.trim()
    const rawCurrent = await readJsonSafely<Record<string, unknown>>(
      getCandidateFilePaths('shared-user-agencies.json'),
      {}
    )

    const metaTs: Record<string, string> = {}
    if (isPlainObject(rawCurrent?._meta_ts)) {
      for (const [k, v] of Object.entries(rawCurrent._meta_ts)) {
        if (typeof v === 'string' && v) metaTs[k] = v
      }
    }

    const userAgencies: Record<string, Record<string, boolean>> = {}
    if (isPlainObject(rawCurrent)) {
      for (const [k, v] of Object.entries(rawCurrent)) {
        if (k.startsWith('_') || !isPlainObject(v)) continue
        userAgencies[k] = v as Record<string, boolean>
      }
    }

    if (username) {
      const clean = username.replace(/^dafouane\./i, '').trim()
      const variants = buildUserVariants(clean)
      let agenciesMap: Record<string, boolean> | null = null
      for (const v of variants) {
        if (userAgencies[v]) {
          agenciesMap = userAgencies[v]
          break
        }
      }
      if (!agenciesMap) {
        const cred = await findUserCredentialRecord(clean)
        if (cred?.authorizedAgencies && isPlainObject(cred.authorizedAgencies)) {
          agenciesMap = cred.authorizedAgencies
        }
      }
      return NextResponse.json({
        success: true,
        username: clean,
        agenciesMap,
        userAgencies,
        metaTs,
      })
    }

    return NextResponse.json({ success: true, userAgencies, metaTs })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const body = await req.json()
    const { username, agenciesMap, bulkUserAgencies, updatedAt } = body || {}

    const entriesToApply: Array<[string, Record<string, boolean>]> = []
    if (isPlainObject(bulkUserAgencies)) {
      for (const [k, v] of Object.entries(bulkUserAgencies)) {
        if (!k || k.startsWith('_') || !isPlainObject(v)) continue
        entriesToApply.push([k, v as Record<string, boolean>])
      }
    }
    if (username && isPlainObject(agenciesMap)) {
      entriesToApply.push([String(username), agenciesMap as Record<string, boolean>])
    }

    if (entriesToApply.length === 0) {
      return NextResponse.json({ error: 'Username and agenciesMap (or bulkUserAgencies) required' }, { status: 400 })
    }

    const ts = typeof updatedAt === 'string' && updatedAt ? updatedAt : new Date().toISOString()
    const filePath = getSharedFilePath('shared-user-agencies.json')

    await updateJsonAtomically<Record<string, unknown>>(filePath, {}, (current) => {
      const next: Record<string, unknown> = isPlainObject(current) ? { ...current } : {}
      const nextMeta: Record<string, string> = isPlainObject(current?._meta_ts)
        ? { ...(current._meta_ts as Record<string, string>) }
        : {}

      for (const [rawUser, agMap] of entriesToApply) {
        const variants = buildUserVariants(rawUser)
        for (const v of variants) {
          next[v] = agMap
          nextMeta[v] = ts
        }
      }

      next._meta_ts = nextMeta
      return next
    })

    // Keep existing matching records in shared-user-credentials.json synchronized
    const credPath = getSharedFilePath(USER_CREDENTIALS_FILE)
    await updateJsonAtomically<StoredUserCredentialsDoc>(credPath, { users: {} }, (doc) => {
      if (!doc || !isPlainObject(doc.users)) return doc || { users: {} }
      let changed = false
      const nextUsers = { ...doc.users }

      for (const [rawUser, agMap] of entriesToApply) {
        const clean = String(rawUser).replace(/^dafouane\./i, '').trim()
        const variants = getUserLookupVariants(clean)
        const variantsLower = new Set(variants.map((v) => v.toLowerCase()))
        const authorizedNames = Object.entries(agMap)
          .filter(([k, val]) => !k.startsWith('_') && Boolean(val))
          .map(([k]) => k)

        for (const [k, rec] of Object.entries(nextUsers)) {
          if (!rec) continue
          const recVariants = [
            k,
            ...getUserLookupVariants(rec.username || ''),
            ...getUserLookupVariants(rec.sellerCode || ''),
          ]
          if (recVariants.some((rv) => variantsLower.has(rv.toLowerCase()))) {
            nextUsers[k] = {
              ...rec,
              authorizedAgencies: agMap,
              defaultAgency: rec.defaultAgency || (authorizedNames.length > 0 ? authorizedNames[0] : rec.defaultAgency),
              updatedAt: ts,
            }
            changed = true
          }
        }
      }

      return changed ? { ...doc, users: nextUsers, updatedAt: ts } : doc
    })

    return NextResponse.json({ success: true, count: entriesToApply.length, updatedAt: ts })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
