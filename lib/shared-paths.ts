import path from 'path'
import fs from 'fs'
import fsPromises from 'fs/promises'
import os from 'os'

function isDirWritableSync(dirPath: string): boolean {
  try {
    fs.accessSync(dirPath, fs.constants.W_OK)
    return true
  } catch {
    return false
  }
}

function getVercelTmpSharedDir(): string {
  const tmpDir = path.join(os.tmpdir(), 'salges-shared')
  try {
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true })
    }
  } catch {}
  return tmpDir
}

/**
 * Returns the SALGES project root directory where shared json/excel files are stored.
 * Checks SALGES_ROOT_DIR env var first, then infers based on current process.cwd().
 * Falls back cleanly to a writable /tmp directory on Vercel / read-only filesystems.
 */
export function getSalgesRootDir(): string {
  if (process.env.SALGES_ROOT_DIR && fs.existsSync(process.env.SALGES_ROOT_DIR)) {
    const resolved = path.resolve(process.env.SALGES_ROOT_DIR)
    if (!process.env.VERCEL || isDirWritableSync(resolved)) {
      return resolved
    }
  }

  if (process.env.VERCEL) {
    return getVercelTmpSharedDir()
  }

  const cwd = process.cwd()
  const base = path.basename(cwd)

  let candidate: string
  if (base === 'SALGES_Desktop' || base === 'SALGES_pos') {
    candidate = path.resolve(cwd, '..')
  } else if (
    fs.existsSync(path.join(/*turbopackIgnore: true*/ cwd, 'shared-clients-data.json')) ||
    fs.existsSync(path.join(/*turbopackIgnore: true*/ cwd, 'SALGES_Desktop')) ||
    fs.existsSync(path.join(/*turbopackIgnore: true*/ cwd, 'SALGES_pos'))
) {
    candidate = cwd
  } else {
    candidate = path.resolve(cwd, '..')
  }

  if (isDirWritableSync(candidate)) {
    return candidate
  }

  return getVercelTmpSharedDir()
}

/**
 * Returns the primary path for a shared root file (e.g. 'shared-clients-data.json').
 */
export function getSharedFilePath(filename: string): string {
  return path.join(/*turbopackIgnore: true*/ getSalgesRootDir(), filename)
}

/**
 * Returns ordered candidate paths for reading/writing shared data files.
 * Replaces hardcoded drive letters while guaranteeing backwards compatibility.
 */
export function getCandidateFilePaths(filename: string, desktopRelativeFallback?: string): string[] {
  const root = getSalgesRootDir()
  const cwd = process.cwd()

  const list: string[] = [
    path.join(/*turbopackIgnore: true*/ root, filename),
    path.resolve(/*turbopackIgnore: true*/ cwd, '..', filename),
    path.resolve(/*turbopackIgnore: true*/ cwd, filename),
  ]

  if (desktopRelativeFallback) {
    list.push(path.resolve(/*turbopackIgnore: true*/ cwd, desktopRelativeFallback))
    list.push(path.join(/*turbopackIgnore: true*/ root, 'SALGES_Desktop', desktopRelativeFallback))
  }

  // Deduplicate preserving order
  return Array.from(new Set(list))
}

// High-speed in-memory JSON cache keyed by resolved path and file mtimeMs
const jsonMemoryCache = new Map<string, { mtimeMs: number; data: unknown }>()

// In-memory cache for Vercel Blob reads (short TTL for general shared data; 0ms for auth/permissions)
const blobReadCache = new Map<string, { fetchedAt: number; data: unknown }>()

// Per-file async mutex queue to prevent concurrent read-modify-write corruption within this process
const fileWriteQueues = new Map<string, Promise<unknown>>()

export async function withFileLock<T>(targetPath: string, fn: () => Promise<T>): Promise<T> {
  const key = path.resolve(targetPath)
  const prev = fileWriteQueues.get(key) ?? Promise.resolve()
  const run = prev.catch(() => undefined).then(fn)
  const tail = run.then(
    () => undefined,
    () => undefined
  )
  fileWriteQueues.set(key, tail)
  try {
    return await run
  } finally {
    if (fileWriteQueues.get(key) === tail) {
      fileWriteQueues.delete(key)
    }
  }
}

export const SHARED_DATA_FILES = [
  'shared-agencies.json',
  'shared-suppliers.json',
  'shared-chauffeurs.json',
  'shared-sectors.json',
  'shared-emballages.json',
  'shared-emballages-saisie.json',
  'shared-caisses.json',
  'shared-banks.json',
  'shared-clients-data.json',
  'shared-achats-data.json',
  'shared-affectations.json',
  'shared-article-images.json',
  'shared-promotions.json',
  'shared-user-agencies.json',
  'shared-frigo-breakdowns.json',
  'shared-loading-requests.json',
  'shared-permissions.json',
  'shared-system-settings.json',
  'shared-achats-commandes.json',
  'shared-achats-avoirs.json',
  'shared-ventes-commandes.json',
  'shared-ventes-devis.json',
  'shared-pos-sales.json',
  'shared-commandes-tournees.json',
  'shared-truck-inventory.json',
  'shared-stock-daily.json',
  'shared-clotures-vendeurs.json',
  'shared-rrecup-carryover.json',
  'shared-pos-operations.json',
  'shared-frigo-h15.json',
  'shared-abimes-t46.json',
  'shared-redressements-t47.json',
  'shared-yocom-ventes-summary.json',
  'shared-articles-yocom.json',
  'shared-charges.json',
  'shared-operations-bancaires.json',
  'shared-remarques-visites.json',
  'shared-client-types.json',
  'shared-user-credentials.json',
  'shared-return-policy.json',
  'shared-familles.json',
  'shared-ventes-factures.json',
  'shared-chargement-prep.json',
  'shared-sector-polygons.json',
  'shared-roles.json',
  'shared-sync-health.json',
  'shared-product-lots.json',
] as const

const SHARED_FILES_SET = new Set<string>(SHARED_DATA_FILES)
const NO_TTL_SHARED_FILES = new Set<string>([
  'shared-user-credentials.json',
  'shared-user-agencies.json',
  'shared-permissions.json',
  'shared-roles.json',
  'shared-pos-sales.json',
  'shared-pos-operations.json',
  'shared-truck-inventory.json',
  'shared-clients-data.json',
  'shared-affectations.json',
  'shared-return-policy.json',
  'shared-frigo-breakdowns.json',
  'shared-system-settings.json',
  'shared-sync-health.json',
  'shared-product-lots.json',
])
const BLOB_CACHE_TTL_MS = 2000

let cachedLocalBlobToken: string | null | undefined

function getBlobReadWriteToken(): string | null {
  if (process.env.SALGES_DISABLE_BLOB === '1' || process.env.NODE_TEST_CONTEXT) {
    return null
  }
  const envToken = process.env.BLOB_READ_WRITE_TOKEN?.trim()
  if (envToken) {
    return envToken
  }
  if (cachedLocalBlobToken !== undefined) {
    return cachedLocalBlobToken
  }
  try {
    const envPath = path.join(process.cwd(), '.env.local')
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf-8')
      const match = content.match(/^\s*BLOB_READ_WRITE_TOKEN\s*=\s*(.+)\s*$/m)
      if (match?.[1]) {
        const cleaned = match[1].trim().replace(/^['"]|['"]$/g, '')
        if (cleaned) {
          cachedLocalBlobToken = cleaned
          return cleaned
        }
      }
    }
  } catch {}
  cachedLocalBlobToken = null
  return null
}

function isManagedSharedFile(filePath: string): boolean {
  if (!getBlobReadWriteToken()) return false
  const basename = path.basename(filePath)
  if (!SHARED_FILES_SET.has(basename)) return false
  const rootDir = path.resolve(/*turbopackIgnore: true*/ getSalgesRootDir())
  const fileDir = path.resolve(path.dirname(filePath))
  return fileDir === rootDir
}

function getBlobPathname(filePath: string): string {
  return `salges-shared/${path.basename(filePath)}`
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
  ])
}

async function readFromBlobSafely<T>(filePath: string): Promise<{ found: boolean; data?: T }> {
  const token = getBlobReadWriteToken()
  if (!token) return { found: false }

  const basename = path.basename(filePath)
  const blobPathname = getBlobPathname(filePath)
  const ttl = NO_TTL_SHARED_FILES.has(basename) ? 0 : BLOB_CACHE_TTL_MS
  if (ttl > 0) {
    const cached = blobReadCache.get(blobPathname)
    if (cached && Date.now() - cached.fetchedAt < ttl) {
      return { found: true, data: cached.data as T }
    }
  }

  try {
    const { get } = await import('@vercel/blob')
    const result = await withTimeout(
      get(blobPathname, {
        access: 'private',
        token,
        useCache: false,
      }),
      5000
    )

    if (!result || result.statusCode !== 200 || !result.stream) {
      return { found: false }
    }

    const raw = await new Response(result.stream).text()
    if (!raw || !raw.trim()) {
      return { found: false }
    }

    const parsed = JSON.parse(raw.replace(/^\uFEFF/, '').trim()) as T
    blobReadCache.set(blobPathname, { fetchedAt: Date.now(), data: parsed })

    // Best-effort local disk cache update for offline fallback
    try {
      await fsPromises.mkdir(path.dirname(filePath), { recursive: true })
      await fsPromises.writeFile(filePath, raw, 'utf-8')
      const stat = await fsPromises.stat(filePath)
      jsonMemoryCache.set(filePath, { mtimeMs: stat.mtimeMs, data: parsed })
    } catch {}

    return { found: true, data: parsed }
  } catch {
    return { found: false }
  }
}

async function writeToBlobSafely(filePath: string, payload: string, parsedData: unknown): Promise<boolean> {
  const token = getBlobReadWriteToken()
  if (!token) return false

  const blobPathname = getBlobPathname(filePath)
  const maxRetries = 2
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const { put } = await import('@vercel/blob')
      const putResult = await withTimeout(
        put(blobPathname, payload, {
          access: 'private',
          token,
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'application/json',
        }),
        8000
      )
      if (putResult) {
        blobReadCache.set(blobPathname, { fetchedAt: Date.now(), data: parsedData })
        return true
      }
    } catch (err) {
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)))
        continue
      }
      console.error(`[writeToBlobSafely] Failed writing ${blobPathname} after ${maxRetries + 1} attempts:`, err)
    }
  }
  return false
}

async function writeLocalFileBestEffort(targetPath: string, payload: string, parsedData: unknown): Promise<boolean> {
  const randomSuffix = Math.random().toString(36).substring(2, 8)
  const tmpPath = `${targetPath}.${Date.now()}.${randomSuffix}.tmp`
  const bakPath = `${targetPath}.bak`

  try {
    await fsPromises.mkdir(path.dirname(targetPath), { recursive: true })
    await fsPromises.writeFile(tmpPath, payload, 'utf-8')
    try {
      await fsPromises.copyFile(targetPath, bakPath)
    } catch {}
    try {
      await fsPromises.rename(tmpPath, targetPath)
    } catch {
      await fsPromises.copyFile(tmpPath, targetPath)
      await fsPromises.unlink(tmpPath).catch(() => {})
    }
    try {
      const stat = await fsPromises.stat(targetPath)
      jsonMemoryCache.set(targetPath, { mtimeMs: stat.mtimeMs, data: parsedData })
    } catch {
      jsonMemoryCache.delete(targetPath)
    }
    return true
  } catch {
    await fsPromises.unlink(tmpPath).catch(() => {})
    return false
  }
}

/**
 * Reads JSON safely from Blob (for managed shared files when available) and local candidates,
 * with mtimeMs-validated in-memory caching and fallback to .bak copy if main file is corrupted.
 */
export async function readJsonSafely<T>(paths: string[] | string, defaultValue: T): Promise<T> {
  const candidateList = Array.isArray(paths) ? paths : [paths]

  for (const p of candidateList) {
    if (isManagedSharedFile(p)) {
      const blobRes = await readFromBlobSafely<T>(p)
      if (blobRes.found && blobRes.data !== undefined) {
        return blobRes.data
      }
      break
    }
  }

  for (const p of candidateList) {
    try {
      const stat = await fsPromises.stat(p)
      const cached = jsonMemoryCache.get(p)
      if (cached && cached.mtimeMs === stat.mtimeMs) {
        return cached.data as T
      }

      const raw = await fsPromises.readFile(p, 'utf-8')
      if (raw && raw.trim()) {
        const clean = raw.replace(/^\uFEFF/, '').trim()
        const parsed = JSON.parse(clean)
        jsonMemoryCache.set(p, { mtimeMs: stat.mtimeMs, data: parsed })
        return parsed as T
      }
    } catch {
      // If primary file failed, try .bak file if available
      try {
        const bakRaw = await fsPromises.readFile(`${p}.bak`, 'utf-8')
        if (bakRaw && bakRaw.trim()) {
          const cleanBak = bakRaw.replace(/^\uFEFF/, '').trim()
          return JSON.parse(cleanBak) as T
        }
      } catch {}
    }
  }
  return defaultValue
}

/**
 * Atomically writes JSON content via a temporary file + rename/copy (and syncs to Vercel Blob when configured).
 * Serialized per target path via withFileLock.
 */
export async function writeJsonAtomically(targetPath: string, data: unknown): Promise<boolean> {
  return withFileLock(targetPath, async () => {
    try {
      const payload = typeof data === 'string' ? data : JSON.stringify(data, null, 2)
      const parsedData = typeof data === 'string' ? JSON.parse(data) : data

      const localOk = await writeLocalFileBestEffort(targetPath, payload, parsedData)
      const managed = isManagedSharedFile(targetPath)
      const blobOk = managed ? await writeToBlobSafely(targetPath, payload, parsedData) : false

      if (!localOk && !blobOk) {
        console.error(`[writeJsonAtomically] Failed writing ${targetPath} (disk and blob both failed)`)
        return false
      }
      return true
    } catch (err) {
      console.error(`[writeJsonAtomically] Failed writing ${targetPath}:`, err)
      return false
    }
  })
}

export async function sharedFileExistsSafely(filePath: string): Promise<boolean> {
  if (fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
    return true
  }
  if (isManagedSharedFile(filePath)) {
    const blobRes = await readFromBlobSafely<unknown>(filePath)
    if (blobRes.found) return true
  }
  return false
}

export async function updateJsonAtomically<T>(
  targetPath: string,
  defaultValue: T,
  updater: (current: T) => T | Promise<T>
): Promise<T> {
  return withFileLock(targetPath, async () => {
    const current = await readJsonSafely<T>(targetPath, defaultValue)
    const next = await updater(current)
    const payload = JSON.stringify(next, null, 2)

    const localOk = await writeLocalFileBestEffort(targetPath, payload, next)
    let blobOk = false
    if (isManagedSharedFile(targetPath)) {
      blobOk = await writeToBlobSafely(targetPath, payload, next)
    }

    if (!localOk && !blobOk) {
      console.error(`[updateJsonAtomically] Failed writing ${targetPath} (disk and blob both failed)`)
    }

    return next
  })
}
