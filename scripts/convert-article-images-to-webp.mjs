import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = process.cwd()
const PUBLIC_DIR = path.join(ROOT, 'public')
const CANDIDATE_SOURCES = [
  process.argv[2] ? path.resolve(ROOT, process.argv[2]) : null,
  path.join(ROOT, 'shared-article-images.json'),
  path.join(PUBLIC_DIR, 'shared-article-images.json'),
].filter(Boolean)
const SRC_JSON = CANDIDATE_SOURCES.find((p) => fsSync.existsSync(p)) || CANDIDATE_SOURCES[0]
const OUT_DIR = path.join(PUBLIC_DIR, 'products')
const INDEX_JSON = path.join(OUT_DIR, 'index.json')

const MAX_SIZE = 256
const WEBP_QUALITY = 78

function sanitizeCode(code) {
  return String(code || '').replace(/[\/\\:*?"<>| ]/g, '_') || 'unknown'
}

function isDataUrl(str) {
  return typeof str === 'string' && str.startsWith('data:')
}

function extractBase64(dataUrl) {
  const comma = dataUrl.indexOf(',')
  if (comma === -1) return Buffer.from('')
  return Buffer.from(dataUrl.slice(comma + 1), 'base64')
}

async function main() {
  if (!fsSync.existsSync(SRC_JSON)) {
    console.error(`[convert] source not found: ${SRC_JSON}`)
    process.exit(1)
  }

  fsSync.mkdirSync(OUT_DIR, { recursive: true })

  const raw = await fs.readFile(SRC_JSON, 'utf8')
  const store = JSON.parse(raw.replace(/^\uFEFF/, '').trim())
  const entries = Object.entries(store)
  console.log(`[convert] total entries in shared-article-images.json: ${entries.length}`)

  const index = {}
  let converted = 0
  let failed = 0
  let skipped = 0
  let beforeBytes = 0
  let afterBytes = 0

  for (const [code, entry] of entries) {
    if (!entry || typeof entry !== 'object') {
      skipped++
      continue
    }
    const imageUrl = entry.imageUrl ?? entry.image_url ?? entry.image ?? entry.url
    const ref = entry.ref || entry.code || code
    if (!imageUrl || !isDataUrl(imageUrl)) {
      skipped++
      continue
    }

    beforeBytes += Buffer.byteLength(imageUrl, 'base64') + (imageUrl.match(/^data:[^;]+;base64,/) ? imageUrl.slice(imageUrl.indexOf(',') + 1).length : 0)

    try {
      const buf = extractBase64(imageUrl)
      const fileName = `${sanitizeCode(code)}.webp`
      const outPath = path.join(OUT_DIR, fileName)

      const metadata = await sharp(buf).metadata()
      let inputWidth = metadata.width || MAX_SIZE
      let inputHeight = metadata.height || MAX_SIZE
      const scale = Math.min(MAX_SIZE / inputWidth, MAX_SIZE / inputHeight, 1)
      const targetWidth = Math.max(1, Math.round(inputWidth * scale))
      const targetHeight = Math.max(1, Math.round(inputHeight * scale))

      await sharp(buf)
        .resize(targetWidth, targetHeight, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY })
        .toFile(outPath)

      const stat = await fs.stat(outPath)
      afterBytes += stat.size

      index[code] = {
        code: entry.code || code,
        ref,
        designation: entry.designation || '',
        path: `/products/${fileName}`,
        width: targetWidth,
        height: targetHeight,
      }
      converted++
    } catch (err) {
      console.error(`[convert] FAILED code=${code}: ${err.message}`)
      failed++
    }
  }

  await fs.writeFile(INDEX_JSON, JSON.stringify(index, null, 2), 'utf8')

  const indexStat = await fs.stat(INDEX_JSON)
  afterBytes += indexStat.size

  console.log(`[convert] converted: ${converted}`)
  console.log(`[convert] failed: ${failed}`)
  console.log(`[convert] skipped (no data-url image): ${skipped}`)
  console.log(`[convert] index written: ${INDEX_JSON} (${(indexStat.size / 1024).toFixed(2)} KB)`)
  console.log(`[convert] output dir: ${OUT_DIR}`)
  console.log(`[convert] approx images+index size after: ${(afterBytes / 1024 / 1024).toFixed(2)} MB`)
  console.log('[convert] done')
}

main().catch((err) => {
  console.error('[convert] fatal:', err)
  process.exit(1)
})
