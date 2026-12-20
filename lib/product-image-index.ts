import fs from 'node:fs'
import path from 'node:path'

let cachedProductImageIndexMtime = -1
let cachedProductImageIndex: Map<string, string> = new Map()

export function normalizeImageDesignation(value?: string | null): string {
  return String(value || '')
    .replace(/^\d[\d.,\s]*\s*/, '')
    .trim()
    .toLowerCase()
}

export async function loadProductImageIndex(
  rootDir: string = process.cwd()
): Promise<Map<string, string>> {
  try {
    const publicPath = path.join(rootDir, 'public', 'products', 'index.json')
    const stat = await fs.promises.stat(publicPath)
    if (
      rootDir === process.cwd() &&
      stat.mtimeMs === cachedProductImageIndexMtime &&
      cachedProductImageIndex.size > 0
    ) {
      return cachedProductImageIndex
    }
    const raw = await fs.promises.readFile(publicPath, 'utf8')
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, '').trim())
    const index = new Map<string, string>()
    for (const [code, entryRaw] of Object.entries(parsed ?? {})) {
      const entry = entryRaw as Record<string, unknown>
      if (entry && typeof entry === 'object' && typeof entry.path === 'string' && entry.path) {
        const imgPath = entry.path
        const entryCode = String(entry.code || code).trim()
        if (entryCode) index.set(entryCode, imgPath)
        const ref = String(entry.ref || '').trim()
        if (ref) {
          index.set(ref, imgPath)
          index.set(ref.toUpperCase(), imgPath)
        }
        const normDes = normalizeImageDesignation(
          typeof entry.designation === 'string' ? entry.designation : ''
        )
        if (normDes) index.set(`des:${normDes}`, imgPath)
      }
    }
    if (rootDir === process.cwd()) {
      cachedProductImageIndex = index
      cachedProductImageIndexMtime = stat.mtimeMs
    }
    return index
  } catch {
    return new Map()
  }
}

export function resolveProductWebpImage(
  imageIndex: Map<string, string>,
  code: string,
  ref?: string | null,
  designation?: string | null
): string | null {
  if (!imageIndex || imageIndex.size === 0) return null
  const cleanCode = String(code || '').trim()
  const cleanRef = String(ref || '').trim()
  if (cleanCode && imageIndex.has(cleanCode)) return imageIndex.get(cleanCode) || null
  if (cleanRef && imageIndex.has(cleanRef)) return imageIndex.get(cleanRef) || null
  if (cleanRef && imageIndex.has(cleanRef.toUpperCase())) {
    return imageIndex.get(cleanRef.toUpperCase()) || null
  }
  const normDes = normalizeImageDesignation(designation)
  if (normDes && imageIndex.has(`des:${normDes}`)) {
    return imageIndex.get(`des:${normDes}`) || null
  }
  return null
}
