import path from 'path'
import fs from 'fs'
import fsPromises from 'fs/promises'

/**
 * Returns the SALGES project root directory where shared json/excel files are stored.
 * Checks SALGES_ROOT_DIR env var first, then infers based on current process.cwd().
 */
export function getSalgesRootDir(): string {
  if (process.env.SALGES_ROOT_DIR && fs.existsSync(process.env.SALGES_ROOT_DIR)) {
    return path.resolve(process.env.SALGES_ROOT_DIR)
  }

  const cwd = process.cwd()
  const base = path.basename(cwd)

  if (base === 'SALGES_Desktop' || base === 'SALGES_pos') {
    return path.resolve(cwd, '..')
  }

  if (fs.existsSync(path.join(cwd, 'shared-clients-data.json')) || fs.existsSync(path.join(cwd, 'SALGES_pos'))) {
    return cwd
  }

  return path.resolve(cwd, '..')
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

/**
 * Reads JSON safely from candidates with mtimeMs-validated in-memory caching
 * and fallback to .bak copy if main file is corrupted.
 */
export async function readJsonSafely<T>(paths: string[] | string, defaultValue: T): Promise<T> {
  const candidateList = Array.isArray(paths) ? paths : [paths]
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
 * Atomically writes JSON content via a temporary file + rename/copy to prevent partial writes and file corruption.
 * Serialized per target path via withFileLock.
 */
export async function writeJsonAtomically(targetPath: string, data: unknown): Promise<boolean> {
  return withFileLock(targetPath, async () => {
    const randomSuffix = Math.random().toString(36).substring(2, 8)
    const tmpPath = `${targetPath}.${Date.now()}.${randomSuffix}.tmp`
    const bakPath = `${targetPath}.bak`

    try {
      const payload = typeof data === 'string' ? data : JSON.stringify(data, null, 2)

      // 1. Write to temp file first
      await fsPromises.writeFile(tmpPath, payload, 'utf-8')

      // 2. Keep a quick backup of existing valid file if it exists
      try {
        await fsPromises.copyFile(targetPath, bakPath)
      } catch {}

      // 3. Atomically replace target file
      try {
        await fsPromises.rename(tmpPath, targetPath)
      } catch {
        // Fallback on Windows if rename is temporarily locked
        await fsPromises.copyFile(tmpPath, targetPath)
        await fsPromises.unlink(tmpPath).catch(() => {})
      }

      // 4. Refresh in-memory cache immediately
      try {
        const stat = await fsPromises.stat(targetPath)
        const parsedData = typeof data === 'string' ? JSON.parse(data) : data
        jsonMemoryCache.set(targetPath, { mtimeMs: stat.mtimeMs, data: parsedData })
      } catch {
        jsonMemoryCache.delete(targetPath)
      }

      return true
    } catch (err) {
      console.error(`[writeJsonAtomically] Failed writing ${targetPath}:`, err)
      await fsPromises.unlink(tmpPath).catch(() => {})
      return false
    }
  })
}

export async function updateJsonAtomically<T>(
  targetPath: string,
  defaultValue: T,
  updater: (current: T) => T | Promise<T>
): Promise<T> {
  return withFileLock(targetPath, async () => {
    const current = await readJsonSafely<T>(targetPath, defaultValue)
    const next = await updater(current)
    const randomSuffix = Math.random().toString(36).substring(2, 8)
    const tmpPath = `${targetPath}.${Date.now()}.${randomSuffix}.tmp`
    const bakPath = `${targetPath}.bak`
    const payload = JSON.stringify(next, null, 2)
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
      jsonMemoryCache.set(targetPath, { mtimeMs: stat.mtimeMs, data: next })
    } catch {
      jsonMemoryCache.delete(targetPath)
    }
    return next
  })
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
] as const
