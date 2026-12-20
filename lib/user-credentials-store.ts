import { randomBytes, scryptSync, timingSafeEqual } from 'crypto'
import {
  getCandidateFilePaths,
  getSharedFilePath,
  readJsonSafely,
  updateJsonAtomically,
} from './shared-paths'

export const USER_CREDENTIALS_FILE = 'shared-user-credentials.json'
export const USER_AGENCIES_FILE = 'shared-user-agencies.json'

export interface StoredUserCredentialRecord {
  username: string
  fullName: string
  sellerCode?: string
  role: 'admin' | 'seller' | 'operator'
  type: string
  defaultAgency?: string
  authorizedAgencies?: Record<string, boolean>
  phone?: string | null
  rfid?: string | null
  active: boolean
  passwordHash?: string // format: "scrypt$<saltHex>$<derivedKeyHex>"
  updatedAt: string
  updatedBy?: string
}

export interface StoredUserCredentialsDoc {
  users: Record<string, StoredUserCredentialRecord>
  updatedAt?: string
}

export function hashUserPassword(plain: string): string {
  const clean = (plain || '').trim()
  const salt = randomBytes(16).toString('hex')
  const derived = scryptSync(clean, salt, 64).toString('hex')
  return `scrypt$${salt}$${derived}`
}

export function verifyUserPassword(plain: string, storedHash: string): boolean {
  const clean = (plain || '').trim()
  if (!storedHash || typeof storedHash !== 'string') return false

  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$')
    if (parts.length !== 3) return false
    const [, salt, hex] = parts
    if (!salt || !hex) return false
    try {
      const derived = scryptSync(clean, salt, 64)
      const expected = Buffer.from(hex, 'hex')
      if (derived.length !== expected.length) return false
      return timingSafeEqual(derived, expected)
    } catch {
      return false
    }
  }

  // Legacy plaintext comparison
  return storedHash.trim() === clean
}

export function normalizeUserKey(raw: string): string {
  const noPrefix = String(raw || '').trim().replace(/^dafouane\./i, '').trim()
  if (!noPrefix) return ''
  if (noPrefix.includes(':')) {
    return noPrefix.split(':')[0]?.trim() || noPrefix
  }
  return noPrefix
}

export function getUserLookupVariants(raw: string): string[] {
  const variants: string[] = []
  const push = (val: string) => {
    const v = val.trim()
    if (v && !variants.includes(v)) variants.push(v)
  }

  const trimmed = String(raw || '').trim()
  if (!trimmed) return []

  const clean = normalizeUserKey(trimmed)
  push(trimmed)
  push(clean)
  push(clean.toLowerCase())
  push(clean.toUpperCase())

  if (/^\d+$/.test(clean)) {
    const stripped = clean.replace(/^0+/, '') || '0'
    push(stripped)
    push(stripped.padStart(3, '0'))
  }

  return variants
}

function findRecordInMap(
  usersMap: Record<string, StoredUserCredentialRecord> | undefined,
  usernameOrCode: string
): { key: string; record: StoredUserCredentialRecord } | null {
  if (!usersMap || typeof usersMap !== 'object') return null

  const variants = getUserLookupVariants(usernameOrCode)
  for (const v of variants) {
    if (usersMap[v]) {
      return { key: v, record: usersMap[v] }
    }
  }

  const variantsLower = new Set(variants.map((v) => v.toLowerCase()))
  for (const [k, rec] of Object.entries(usersMap)) {
    if (!rec) continue
    if (variantsLower.has(k.toLowerCase())) {
      return { key: k, record: rec }
    }
    const recVariants = [
      ...getUserLookupVariants(rec.username || ''),
      ...getUserLookupVariants(rec.sellerCode || ''),
    ]
    if (recVariants.some((rv) => variantsLower.has(rv.toLowerCase()))) {
      return { key: k, record: rec }
    }
  }

  return null
}

export async function readUserCredentialsDoc(): Promise<StoredUserCredentialsDoc> {
  const doc = await readJsonSafely<StoredUserCredentialsDoc>(
    getCandidateFilePaths(USER_CREDENTIALS_FILE),
    { users: {} }
  )
  return {
    users: doc?.users && typeof doc.users === 'object' ? doc.users : {},
    updatedAt: doc?.updatedAt,
  }
}

export async function findUserCredentialRecord(
  usernameOrCode: string
): Promise<StoredUserCredentialRecord | null> {
  if (!usernameOrCode || !usernameOrCode.trim()) return null
  const doc = await readUserCredentialsDoc()
  return findRecordInMap(doc.users, usernameOrCode)?.record || null
}

export interface UpsertUserCredentialInput {
  username: string
  previousUsername?: string
  fullName?: string
  sellerCode?: string
  role?: 'admin' | 'seller' | 'operator'
  type?: string
  defaultAgency?: string
  authorizedAgencies?: Record<string, boolean>
  phone?: string | null
  rfid?: string | null
  active?: boolean
  password?: string
  updatedBy?: string
}

export async function upsertUserCredentialRecord(
  input: UpsertUserCredentialInput
): Promise<StoredUserCredentialRecord> {
  const cleanUsername = normalizeUserKey(input.username)
  if (!cleanUsername) {
    throw new Error('Username is required')
  }

  const now = new Date().toISOString()
  const targetPath = getSharedFilePath(USER_CREDENTIALS_FILE)

  let savedRecord!: StoredUserCredentialRecord

  await updateJsonAtomically<StoredUserCredentialsDoc>(
    targetPath,
    { users: {} },
    (current) => {
      const nextUsers: Record<string, StoredUserCredentialRecord> = {
        ...(current?.users && typeof current.users === 'object' ? current.users : {}),
      }

      const prevLookup = input.previousUsername ? findRecordInMap(nextUsers, input.previousUsername) : null
      const currLookup = findRecordInMap(nextUsers, cleanUsername)
      const existing = currLookup?.record || prevLookup?.record

      if (prevLookup && normalizeUserKey(prevLookup.key).toLowerCase() !== cleanUsername.toLowerCase()) {
        delete nextUsers[prevLookup.key]
      }
      if (currLookup && currLookup.key !== cleanUsername) {
        delete nextUsers[currLookup.key]
      }

      const nextPass = (input.password || '').trim()
      const resolvedHash = nextPass ? hashUserPassword(nextPass) : existing?.passwordHash

      const resolvedRole: 'admin' | 'seller' | 'operator' =
        input.role ||
        existing?.role ||
        (cleanUsername.toLowerCase() === 'admin'
          ? 'admin'
          : input.type?.toUpperCase() === 'ADMIN'
            ? 'admin'
            : input.type?.toUpperCase() === 'VENDEUR'
              ? 'seller'
              : 'seller')

      const resolvedType =
        input.type?.trim().toUpperCase() ||
        existing?.type ||
        (resolvedRole === 'admin' ? 'ADMIN' : resolvedRole === 'seller' ? 'VENDEUR' : 'OPERATEUR')

      const mergedAgencies =
        input.authorizedAgencies && typeof input.authorizedAgencies === 'object'
          ? input.authorizedAgencies
          : existing?.authorizedAgencies

      savedRecord = {
        username: cleanUsername,
        fullName: (input.fullName || '').trim() || existing?.fullName || cleanUsername,
        sellerCode:
          input.sellerCode !== undefined
            ? input.sellerCode
            : existing?.sellerCode ?? (resolvedRole === 'seller' ? cleanUsername : undefined),
        role: resolvedRole,
        type: resolvedType,
        defaultAgency: input.defaultAgency !== undefined ? input.defaultAgency : existing?.defaultAgency,
        authorizedAgencies: mergedAgencies,
        phone: input.phone !== undefined ? input.phone : existing?.phone ?? null,
        rfid: input.rfid !== undefined ? input.rfid : existing?.rfid ?? null,
        active: input.active !== undefined ? input.active : existing?.active ?? true,
        passwordHash: resolvedHash,
        updatedAt: now,
        updatedBy: input.updatedBy || existing?.updatedBy,
      }

      nextUsers[cleanUsername] = savedRecord

      return {
        users: nextUsers,
        updatedAt: now,
      }
    }
  )

  if (input.authorizedAgencies && typeof input.authorizedAgencies === 'object') {
    const agPath = getSharedFilePath(USER_AGENCIES_FILE)
    const variants = getUserLookupVariants(cleanUsername)
    await updateJsonAtomically<Record<string, unknown>>(
      agPath,
      {},
      (current) => {
        const nextMap: Record<string, unknown> =
          current && typeof current === 'object' ? { ...current } : {}
        const nextMeta: Record<string, string> =
          current?._meta_ts && typeof current._meta_ts === 'object' && !Array.isArray(current._meta_ts)
            ? { ...(current._meta_ts as Record<string, string>) }
            : {}
        for (const v of variants) {
          nextMap[v] = input.authorizedAgencies!
          nextMeta[v] = now
        }
        nextMap._meta_ts = nextMeta
        return nextMap
      }
    )
  }

  return savedRecord
}

export async function verifyStoredUserLogin(
  usernameOrCode: string,
  password: string
): Promise<{
  status: 'verified' | 'invalid_password' | 'inactive' | 'not_found' | 'no_password_set'
  record: StoredUserCredentialRecord | null
}> {
  const record = await findUserCredentialRecord(usernameOrCode)
  if (!record) {
    return { status: 'not_found', record: null }
  }
  if (record.active === false) {
    return { status: 'inactive', record }
  }
  if (!record.passwordHash) {
    return { status: 'no_password_set', record }
  }
  if (verifyUserPassword(password, record.passwordHash)) {
    return { status: 'verified', record }
  }
  return { status: 'invalid_password', record }
}
