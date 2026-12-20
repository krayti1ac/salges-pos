import fs from 'fs'
import path from 'path'
import {
  getCandidateFilePaths,
  getSalgesRootDir,
  getSharedFilePath,
  readJsonSafely,
  updateJsonAtomically,
} from '@/lib/shared-paths'
import { getAuthenticatedSellerSession } from '@/lib/auth/seller-session'
import type { TruckInventoryItem } from '@/lib/types/inventory'
import type { Client, PaymentMethod } from '@/lib/types/sales'
import { posSyncOperationToSupabase } from '@/lib/supabase/pos-sync'

export const TRUCK_INVENTORY_FILE = 'shared-truck-inventory.json'
export const POS_SALES_FILE = 'shared-pos-sales.json'
export const POS_OPERATIONS_FILE = 'shared-pos-operations.json'
export const CLIENTS_DATA_FILE = 'shared-clients-data.json'

export interface SharedTruckItem {
  code: string
  ref: string
  designation: string
  pu: number
  packagingQty: number
  category: string
  stockMatin: number
  soldQty: number
  returnedHealthyQty: number
  damagedChangeQty: number
  stock: number
}

export interface SharedTruckSellerLedger {
  sellerCode: string
  sellerName: string
  tourneeCode: string
  vehicule: string
  lastLoadNumber: string
  loadDateISO: string
  updatedAt: string
  items: SharedTruckItem[]
}

export interface SharedTruckInventoryStore {
  updatedAt: string
  sellers: Record<string, SharedTruckSellerLedger>
}

export interface PosOperationRecord {
  id: string
  opType:
    | 'EXPENSE'
    | 'RETURN'
    | 'EXCHANGE'
    | 'QUITTANCE'
    | 'TRANSFER'
    | 'CHARGEMENT'
    | 'DECHARGEMENT'
    | 'CLOTURE_Z'
    | 'PRE_ORDER'
    | 'LOADING_REQUEST'
    | 'CRATES'
    | 'ODOMETER'
    | 'SALE_CANCEL'
    | 'MDF_PANNE'
    | 'MDF_AUDIT'
  sellerCode: string
  sellerId?: string
  sellerName?: string
  clientCode?: string
  clientName?: string
  category?: string
  label?: string
  amount: number
  date: string
  createdAt: string
  status?: 'pending' | 'approved' | 'rejected'
  items?: Array<{
    code?: string
    ref?: string
    designation?: string
    quantity: number
    reason?: string
  }>
  payload?: Record<string, any>
}

export interface DefaultTruckCatalogItem {
  code: string
  ref: string
  designation: string
  pu: number
  packaging_qty: number
  category: string
  altRefs?: string[]
  option_commande?: boolean
  stock: number
}

export const DEFAULT_TRUCK_CATALOG: Array<DefaultTruckCatalogItem> = [
  { code: '1010', ref: 'C1035', altRefs: ['C103', 'C1031'], designation: 'LP SALIM ELO 47CL', pu: 3.7, packaging_qty: 24, category: 'LAIT', stock: 287 },
  { code: '1011', ref: 'C1102', altRefs: ['C110', 'C1104'], designation: 'LAIT DEMI-ECREME 200ML', pu: 2.25, packaging_qty: 24, category: 'LAIT', stock: 144 },
  { code: '1022', ref: 'C1180', altRefs: ['C118', 'C1182'], designation: 'CENTRALE JIBI *24', pu: 3.55, packaging_qty: 24, category: 'LAIT', stock: 239 },
  { code: '1030', ref: 'C1005', altRefs: ['C100', 'C1003'], designation: 'LAIT DE CROISSANCE 500ML', pu: 8.3572, packaging_qty: 24, category: 'UHT', stock: 0 },
  { code: '1040', ref: 'C1187', altRefs: [], designation: 'SALIM 1L ENTIER', pu: 10.1, packaging_qty: 6, category: 'UHT', stock: 120 },
  { code: '1041', ref: 'C1192', altRefs: ['C1190'], designation: 'LAIT UHT ENTIER SALIM 1L SQUAR', pu: 10.1, packaging_qty: 6, category: 'UHT', stock: 0 },
  { code: '1050', ref: 'C1189', altRefs: ['C1181'], designation: 'SALIM 1/2L ENTIER', pu: 5.5, packaging_qty: 12, category: 'UHT', stock: 96 },
  { code: '1070', ref: 'C1267', altRefs: ['C1260'], designation: 'DANONE MAX 250G', pu: 3.47, packaging_qty: 24, category: 'YAOURT', stock: 83 },
  { code: '1080', ref: 'C1223', altRefs: ['C1222', 'C1303'], designation: 'DANONE A BOIRE 170G', pu: 3.05, packaging_qty: 24, category: 'YAOURT', stock: 143 },
  { code: '1111', ref: 'C1111', designation: 'DANAO 240ML', pu: 3.05, packaging_qty: 12, category: 'BOISSON', stock: 96 },
  { code: '1160', ref: 'C2001', altRefs: [], designation: 'JAMILA GRENADINE 165G', pu: 2.2, packaging_qty: 24, category: 'YAOURT', stock: 1364 },
  { code: '1161', ref: 'C2041', altRefs: ['C2040'], designation: 'JAMILA ELOPAK 440G', pu: 5.2, packaging_qty: 12, category: 'LAIT', stock: 48 },
  { code: '1170', ref: 'C1170', designation: 'JAMILA CUP 220G', pu: 3.47, packaging_qty: 12, category: 'YAOURT', stock: 96 },
  { code: '1180', ref: 'C2043', designation: 'JAMILA MINI 75G', pu: 1.3, packaging_qty: 30, category: 'YAOURT', stock: 150 },
  { code: '1191', ref: 'C1191', designation: 'DANONE ASSIL 110G', pu: 2.2, packaging_qty: 16, category: 'YAOURT', stock: 400 },
  { code: '1200', ref: 'C3493', altRefs: ['C1200', 'C3490'], designation: 'RAIBI JAMILA 170G', pu: 2.5, packaging_qty: 24, category: 'YAOURT', stock: 0 },
  { code: '1210', ref: 'C3484', altRefs: ['C1210'], designation: 'YAWMI FRAISE 110G', pu: 2.0, packaging_qty: 16, category: 'YAOURT', stock: 0 },
  { code: '1220', ref: 'C3102', altRefs: ['C1220'], designation: 'YAWMI BANANE 110G', pu: 2.0, packaging_qty: 16, category: 'YAOURT', stock: 0 },
  { code: '1230', ref: 'C3331', altRefs: ['C1230', 'C3330'], designation: 'ACTIVIA 110G', pu: 2.6, packaging_qty: 16, category: 'YAOURT', stock: 240 },
  { code: '1251', ref: 'C3366', altRefs: ['C1251', 'C3360'], designation: 'ACTIVIA A BOIRE 240ML', pu: 4.3, packaging_qty: 12, category: 'BOISSON', stock: 80 },
  { code: '1290', ref: 'C6505', altRefs: ['C1290', 'C6500'], designation: 'DANETTE CREME CHOC 80G', pu: 2.2, packaging_qty: 16, category: 'DESSERT', stock: 300 },
  { code: '1300', ref: 'C6528', altRefs: ['C1300'], designation: 'DANETTE FLAN CARA 80G', pu: 2.2, packaging_qty: 16, category: 'DESSERT', stock: 250 },
  { code: '1340', ref: 'C7033', altRefs: ['C1340', 'C7070'], designation: 'DANINO FRAISE 45G', pu: 1.33, packaging_qty: 24, category: 'YAOURT', stock: 320 },
  { code: '1380', ref: 'C8018', altRefs: ['C1380'], designation: 'SALIM LBEN SACHET 440G', pu: 3.5, packaging_qty: 20, category: 'LAIT', stock: 200 },
  { code: '1420', ref: 'F9220', altRefs: ['C1420'], designation: 'JEBLI 190G 12', pu: 13.0, packaging_qty: 12, category: 'FROMAGE', stock: 90 },
]

export function normalizePosSellerCode(raw?: string | null): string {
  const s = String(raw || '').trim()
  if (!s) return ''
  const noPrefix = s.replace(/^dafouane\./i, '').trim()
  const colonPart = noPrefix.includes(':') ? noPrefix.split(':')[0].trim() : noPrefix
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(colonPart)) {
    const tail = colonPart.slice(-3)
    if (/^\d{3}$/.test(tail)) return tail
  }
  const leadMatch = colonPart.match(/^([A-Za-z]?\d{1,4})\b/)
  if (leadMatch) return leadMatch[1].toUpperCase()
  return colonPart.toUpperCase()
}

export function sellerCodesMatch(a?: string | null, b?: string | null): boolean {
  const na = normalizePosSellerCode(a)
  const nb = normalizePosSellerCode(b)
  if (!na || !nb) return false
  if (na === nb) return true
  if (/^\d+$/.test(na) && /^\d+$/.test(nb)) {
    return parseInt(na, 10) === parseInt(nb, 10)
  }
  return false
}

export function resolvePosArticleMeta(codeOrId: string, designationHint?: string, unitPriceHint?: number) {
  const clean = String(codeOrId || '').trim().replace(/^prod-/i, '').replace(/^trk-/i, '')
  const upper = clean.toUpperCase()
  const yocomList = loadYocomCatalogSync()
  const yocomMatch = yocomList.find(
    (p) => p.code.toUpperCase() === upper || p.ref.toUpperCase() === upper
  )
  const found =
    DEFAULT_TRUCK_CATALOG.find(
      (p) => p.code.toUpperCase() === upper || p.ref.toUpperCase() === upper
    ) ||
    DEFAULT_TRUCK_CATALOG.find(
      (p) => p.altRefs && p.altRefs.some((ar) => ar.toUpperCase() === upper)
    )
  if (found) {
    return yocomMatch
      ? {
          ...found,
          designation: found.designation || yocomMatch.designation,
          pu: found.pu || yocomMatch.pu,
        }
      : found
  }
  if (yocomMatch) {
    return {
      code: yocomMatch.code,
      ref: yocomMatch.ref,
      designation: yocomMatch.designation,
      pu: yocomMatch.pu,
      packaging_qty: yocomMatch.packagingQty || 12,
      category: yocomMatch.category || 'DANONE',
      stock: 0,
    }
  }
  return {
    code: clean,
    ref: upper.startsWith('C') ? upper : `C${clean}`,
    designation: designationHint || `Article ${clean}`,
    pu: Number(unitPriceHint) || 0,
    packaging_qty: 12,
    category: 'DANONE',
    stock: 0
  }
}

export interface PosYocomCatalogItem {
  code: string
  ref: string
  designation: string
  posName: string
  pu: number
  packaging_qty: number
  category: string
  option_commande?: boolean
  stock: number
}

interface RawYocomCatalogEntry {
  code: string
  ref: string
  designation: string
  posName?: string
  pu: number
  packagingQty?: number
  packaging_qty?: number
  category: string
  isMobile?: boolean
  isActive?: boolean
}

let cachedYocomCatalogMtime = -1
let cachedYocomCatalogList: RawYocomCatalogEntry[] = []

function loadYocomCatalogSync(): RawYocomCatalogEntry[] {
  try {
    const candidates = getCandidateFilePaths('shared-articles-yocom.json')
    const foundPath = candidates.find((p) => fs.existsSync(/*turbopackIgnore: true*/ p))
    if (!foundPath) return []
    const stat = fs.statSync(/*turbopackIgnore: true*/ foundPath)
    if (stat.mtimeMs === cachedYocomCatalogMtime) return cachedYocomCatalogList
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ foundPath, 'utf8')
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''))
    if (Array.isArray(parsed)) {
      cachedYocomCatalogList = parsed
      cachedYocomCatalogMtime = stat.mtimeMs
      return parsed
    }
  } catch {}
  return []
}

async function loadProductImageIndex(): Promise<Map<string, string>> {
  const index = new Map<string, string>()
  try {
    const publicPath = path.join(process.cwd(), 'public', 'products', 'index.json')
    const raw = await fs.promises.readFile(publicPath, 'utf8')
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, '').trim())
    for (const [code, entryRaw] of Object.entries(parsed ?? {})) {
      const entry = entryRaw as any
      if (entry && typeof entry === 'object' && entry.path) {
        index.set(String(entry.code || code), String(entry.path))
        const ref = String(entry.ref || '')
        if (ref) index.set(ref, String(entry.path))
      }
    }
  } catch {}
  return index
}
function extractImageUrl(
  imagesMap: Record<string, any> | null | undefined,
  code: string,
  ref: string,
  designation?: string
): string | null {
  if (!imagesMap || typeof imagesMap !== 'object') return null
  const candidate = imagesMap[code] ?? imagesMap[ref] ?? imagesMap[ref?.toUpperCase()] ?? imagesMap[`prod-${code}`]
  if (candidate) {
    if (typeof candidate === 'string') return candidate
    if (typeof candidate === 'object') {
      const url = candidate.imageUrl ?? candidate.image_url ?? candidate.image ?? candidate.url
      if (typeof url === 'string' && url.trim()) return url
    }
  }
  if (designation) {
    const norm = String(designation).replace(/^\d[\d.,\s]*\s*/, '').trim().toLowerCase()
    if (norm) {
      for (const entry of Object.values(imagesMap)) {
        if (!entry || typeof entry !== 'object') continue
        const url = entry.imageUrl ?? entry.image_url ?? entry.image ?? entry.url
        if (!(typeof url === 'string' && url.trim())) continue
        const entryDes = String(entry.designation || '').replace(/^\d[\d.,\s]*\s*/, '').trim().toLowerCase()
        if (entryDes && entryDes === norm) return url
      }
    }
  }
  return null
}

export async function getSharedYocomCatalog(): Promise<PosYocomCatalogItem[]> {
  const [rawList, sharedImagesStore] = await Promise.all([
    readJsonSafely<RawYocomCatalogEntry[]>(
      getCandidateFilePaths('shared-articles-yocom.json'),
      []
    ),
    readJsonSafely<Record<string, any>>(
      getCandidateFilePaths('shared-article-images.json'),
      {}
    ),
  ])
  const map = new Map<string, PosYocomCatalogItem>()

  for (const def of DEFAULT_TRUCK_CATALOG) {
    map.set(def.code, {
      code: def.code,
      ref: def.ref,
      designation: def.designation,
      posName: '',
      pu: def.pu,
      packaging_qty: def.packaging_qty,
      category: def.category,
      stock: def.stock,
    })
  }

  if (Array.isArray(rawList)) {
    for (const item of rawList) {
      if (item?.isActive === false || item?.isMobile === false) continue
      const code = String(item?.code || '').trim()
      if (!code) continue
      const existing = map.get(code)
      map.set(code, {
        code,
        ref: String(item.ref || existing?.ref || `C${code}`).trim(),
        designation: String(item.designation || existing?.designation || `Article ${code}`).trim(),
        posName: String(item.posName || existing?.posName || '').trim(),
        pu: Number(item.pu || existing?.pu || 0),
        packaging_qty: Number(item.packagingQty || item.packaging_qty || existing?.packaging_qty || 12),
        category: String(item.category || existing?.category || 'DANONE').trim(),
        stock: existing?.stock ?? 0,
      })
    }
  }

  if (sharedImagesStore && typeof sharedImagesStore === 'object') {
    for (const entry of Object.values(sharedImagesStore)) {
      if (!entry || typeof entry !== 'object') continue
      if (entry.suspendu === true || entry.isActive === false || entry.isMobile === false) {
        const suspCode = String(entry.code || entry.ref || '').trim()
        if (suspCode) map.delete(suspCode)
        continue
      }
      const code = String(entry.code || entry.ref || '').trim()
      if (!code) continue
      const existing = map.get(code)
      map.set(code, {
        code,
        ref: String(entry.ref || existing?.ref || `C${code}`).trim(),
        designation: String(entry.designation || existing?.designation || `Article ${code}`).trim(),
        posName: String(entry.posName || existing?.posName || '').trim(),
        pu: Number(entry.pu ?? existing?.pu ?? 0),
        packaging_qty: Number(entry.packaging_qty || existing?.packaging_qty || 12),
        category: String(entry.category || existing?.category || 'DANONE').trim(),
        stock: Number(entry.stock ?? existing?.stock ?? 0),
      })
    }
  }

  return Array.from(map.values())
}

function hasSharedRootOnDisk(): boolean {
  return (
    fs.existsSync(/*turbopackIgnore: true*/ getSharedFilePath(TRUCK_INVENTORY_FILE)) ||
    fs.existsSync(/*turbopackIgnore: true*/ getSharedFilePath(POS_SALES_FILE)) ||
    fs.existsSync(/*turbopackIgnore: true*/ getSharedFilePath(CLIENTS_DATA_FILE)) ||
    fs.existsSync(/*turbopackIgnore: true*/ getSharedFilePath('SALGES_Desktop'))
  )
}

function getRemoteDesktopBridgeUrl(): string | null {
  const url = process.env.SALGES_DESKTOP_API_URL || process.env.NEXT_PUBLIC_DESKTOP_API_URL
  return url ? url.replace(/\/+$/, '') : null
}

export async function resolvePosSellerContext(sellerId?: string, sellerCodeHint?: string): Promise<{
  sellerId: string
  sellerCode: string
  sellerName: string
  agencyId: string
}> {
  try {
    const session = await getAuthenticatedSellerSession()
    if (session?.seller) {
      return {
        sellerId: session.seller.id,
        sellerCode: normalizePosSellerCode(session.seller.seller_code) || '105',
        sellerName: session.seller.full_name || 'VENDEUR',
        agencyId: session.agency?.id || session.seller.agency_id || '',
      }
    }
  } catch {
    // Outside request context (e.g. unit tests)
  }

  const code = normalizePosSellerCode(sellerCodeHint || sellerId) || '105'
  return {
    sellerId: sellerId || `11111111-1111-1111-1111-111111111${code.padStart(3, '0').slice(-3)}`,
    sellerCode: code,
    sellerName: `Vendeur ${code}`,
    agencyId: '',
  }
}

function findLedgerInStore(store: SharedTruckInventoryStore, sellerCode: string): SharedTruckSellerLedger | null {
  if (!store?.sellers) return null
  if (store.sellers[sellerCode]) return store.sellers[sellerCode]
  for (const [k, ledger] of Object.entries(store.sellers)) {
    if (sellerCodesMatch(k, sellerCode) || sellerCodesMatch(ledger.sellerCode, sellerCode) || sellerCodesMatch(ledger.tourneeCode, sellerCode)) {
      return ledger
    }
  }
  return null
}

export async function getSharedSellerTruckItems(sellerId?: string, sellerCodeHint?: string): Promise<TruckInventoryItem[] | null> {
  const ctx = await resolvePosSellerContext(sellerId, sellerCodeHint)
  let store = await readJsonSafely<SharedTruckInventoryStore>(
    getCandidateFilePaths(TRUCK_INVENTORY_FILE),
    { updatedAt: '', sellers: {} }
  )

  if ((!store.sellers || Object.keys(store.sellers).length === 0) && !hasSharedRootOnDisk()) {
    const remote = getRemoteDesktopBridgeUrl()
    if (remote) {
      try {
        const res = await fetch(`${remote}/api/sync-truck-inventory?sellerCode=${encodeURIComponent(ctx.sellerCode)}`, {
          signal: AbortSignal.timeout(2500),
          cache: 'no-store',
        })
        if (res.ok) {
          const json = await res.json()
          if (json?.store) store = json.store
        }
      } catch {}
    }
  }

  const ledger = findLedgerInStore(store, ctx.sellerCode)
  if (!ledger || !Array.isArray(ledger.items) || ledger.items.length === 0) {
    return null
  }

  const imagesMap = await readJsonSafely<Record<string, any>>(
    getCandidateFilePaths('shared-article-images.json'),
    {}
  )

  if ((!imagesMap || Object.keys(imagesMap).length === 0)) {
    try {
      const publicPath = path.join(process.cwd(), 'public', 'shared-article-images.json')
      const raw = await fs.promises.readFile(publicPath, 'utf8')
      if (raw && raw.trim()) {
        const parsed = JSON.parse(raw.replace(/^\uFEFF/, '').trim())
        if (parsed && Object.keys(parsed).length > 0) Object.assign(imagesMap, parsed)
      }
    } catch {}
  }

  const nowIso = ledger.updatedAt || new Date().toISOString()
  const imageIndex = await loadProductImageIndex()
  return ledger.items.map((it) => {
    let imageUrl = extractImageUrl(imagesMap, it.code, it.ref, it.designation)
    if (!imageUrl || imageUrl.startsWith('data:')) {
      const byCode = imageIndex.get(it.code)
      const byRef = imageIndex.get(it.ref)
      if (byCode) imageUrl = byCode
      else if (byRef) imageUrl = byRef
    }
    return {
      id: `trk-${it.code}-${ctx.sellerCode}`,
      seller_id: ctx.sellerId,
      product_id: `prod-${it.code}`,
      stock: it.stock,
      product: {
        id: `prod-${it.code}`,
        code: it.code,
        designation: it.designation,
        pu: it.pu,
        ref: it.ref,
        packaging_qty: it.packagingQty || 12,
        stock: it.stock,
        valeur: Math.round(it.stock * it.pu * 100) / 100,
        category: it.category || null,
        image_url: imageUrl,
        agency_id: ctx.agencyId || null,
        created_at: nowIso,
        updated_at: nowIso,
      },
    }
  })
}

export async function deductSharedTruckStockForSale(
  sellerCodeRaw: string,
  items: Array<{ productId: string; code?: string; designation?: string; unitPrice?: number; quantity: number }>
): Promise<boolean> {
  const sellerCode = normalizePosSellerCode(sellerCodeRaw) || '105'
  const filePath = getSharedFilePath(TRUCK_INVENTORY_FILE)

  try {
    await updateJsonAtomically<SharedTruckInventoryStore>(
      filePath,
      { updatedAt: new Date().toISOString(), sellers: {} },
      (current) => {
        const sellers = { ...(current?.sellers || {}) }
        let ledger = findLedgerInStore({ updatedAt: '', sellers }, sellerCode)
        if (!ledger) {
          ledger = {
            sellerCode,
            sellerName: `Vendeur ${sellerCode}`,
            tourneeCode: sellerCode,
            vehicule: '',
            lastLoadNumber: 'POS-AUTO',
            loadDateISO: new Date().toISOString().split('T')[0],
            updatedAt: new Date().toISOString(),
            items: DEFAULT_TRUCK_CATALOG.map((p) => ({
              code: p.code,
              ref: p.ref,
              designation: p.designation,
              pu: p.pu,
              packagingQty: p.packaging_qty,
              category: p.category,
              stockMatin: p.stock,
              stock: p.stock,
              soldQty: 0,
              returnedHealthyQty: 0,
              damagedChangeQty: 0,
            })),
          }
        }

        const nextItems = [...ledger.items]
        for (const saleItem of items) {
          const meta = resolvePosArticleMeta(
            saleItem.code || saleItem.productId,
            saleItem.designation,
            saleItem.unitPrice
          )
          const idx = nextItems.findIndex(
            (x) =>
              x.code.toUpperCase() === meta.code.toUpperCase() ||
              x.ref.toUpperCase() === meta.ref.toUpperCase() ||
              (meta.altRefs && meta.altRefs.some((ar) => ar.toUpperCase() === x.ref.toUpperCase()))
          )
          const qty = Math.max(0, Number(saleItem.quantity) || 0)
          if (idx >= 0) {
            const cur = nextItems[idx]
            nextItems[idx] = {
              ...cur,
              stock: Math.max(0, cur.stock - qty),
              soldQty: (cur.soldQty || 0) + qty,
            }
          } else {
            nextItems.push({
              code: meta.code,
              ref: meta.ref,
              designation: meta.designation,
              pu: meta.pu,
              packagingQty: meta.packaging_qty,
              category: meta.category,
              stockMatin: qty,
              stock: 0,
              soldQty: qty,
              returnedHealthyQty: 0,
              damagedChangeQty: 0,
            })
          }
        }

        sellers[ledger.sellerCode] = {
          ...ledger,
          updatedAt: new Date().toISOString(),
          items: nextItems,
        }
        return {
          updatedAt: new Date().toISOString(),
          sellers,
        }
      }
    )

    if (!hasSharedRootOnDisk()) {
      const remote = getRemoteDesktopBridgeUrl()
      if (remote) {
        await fetch(`${remote}/api/sync-truck-inventory`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'adjust_stock',
            sellerCode,
            deltas: items.map((it) => ({
              codeOrRef: it.code || it.productId,
              designation: it.designation,
              unitPrice: it.unitPrice,
              soldDelta: it.quantity,
            })),
          }),
          signal: AbortSignal.timeout(2500),
        }).catch(() => {})
      }
    }

    return true
  } catch {
    return false
  }
}

export async function adjustSharedTruckStockMovement(
  sellerCodeRaw: string,
  codeOrProductId: string,
  deltaStock: number,
  kind: 'RETURN_HEALTHY' | 'RETURN_DAMAGED' | 'TRANSFER' | 'ADJUST'
): Promise<boolean> {
  const sellerCode = normalizePosSellerCode(sellerCodeRaw) || '105'
  const filePath = getSharedFilePath(TRUCK_INVENTORY_FILE)
  try {
    await updateJsonAtomically<SharedTruckInventoryStore>(
      filePath,
      { updatedAt: new Date().toISOString(), sellers: {} },
      (current) => {
        const sellers = { ...(current?.sellers || {}) }
        let ledger = findLedgerInStore({ updatedAt: '', sellers }, sellerCode)
        if (!ledger) {
          ledger = {
            sellerCode,
            sellerName: `Vendeur ${sellerCode}`,
            tourneeCode: sellerCode,
            vehicule: '',
            lastLoadNumber: 'POS-AUTO',
            loadDateISO: new Date().toISOString().split('T')[0],
            updatedAt: new Date().toISOString(),
            items: [],
          }
        }
        const meta = resolvePosArticleMeta(codeOrProductId)
        const nextItems = [...ledger.items]
        const idx = nextItems.findIndex(
          (x) =>
            x.code.toUpperCase() === meta.code.toUpperCase() ||
            x.ref.toUpperCase() === meta.ref.toUpperCase() ||
            (meta.altRefs && meta.altRefs.some((ar) => ar.toUpperCase() === x.ref.toUpperCase()))
        )
        if (idx >= 0) {
          const cur = nextItems[idx]
          const nextStock =
            kind === 'RETURN_DAMAGED' ? cur.stock : Math.max(0, cur.stock + deltaStock)
          nextItems[idx] = {
            ...cur,
            stock: nextStock,
            returnedHealthyQty:
              kind === 'RETURN_HEALTHY'
                ? (cur.returnedHealthyQty || 0) + Math.abs(deltaStock)
                : cur.returnedHealthyQty,
            damagedChangeQty:
              kind === 'RETURN_DAMAGED'
                ? (cur.damagedChangeQty || 0) + Math.abs(deltaStock)
                : cur.damagedChangeQty,
          }
        } else {
          const isDamaged = kind === 'RETURN_DAMAGED'
          nextItems.push({
            code: meta.code,
            ref: meta.ref,
            designation: meta.designation,
            pu: meta.pu,
            packagingQty: meta.packaging_qty,
            category: meta.category,
            stockMatin: isDamaged ? 0 : Math.max(0, deltaStock),
            stock: isDamaged ? 0 : Math.max(0, deltaStock),
            soldQty: 0,
            returnedHealthyQty: kind === 'RETURN_HEALTHY' ? Math.abs(deltaStock) : 0,
            damagedChangeQty: isDamaged ? Math.abs(deltaStock) : 0,
          })
        }
        sellers[ledger.sellerCode] = {
          ...ledger,
          updatedAt: new Date().toISOString(),
          items: nextItems,
        }
        return {
          updatedAt: new Date().toISOString(),
          sellers,
        }
      }
    )
    return true
  } catch {
    return false
  }
}

export async function lookupSharedClient(clientIdOrCode: string): Promise<Client | null> {
  if (!clientIdOrCode || clientIdOrCode === 'divers') return null
  const clients = await readJsonSafely<Array<Record<string, any>>>(
    getCandidateFilePaths(CLIENTS_DATA_FILE, 'lib/data/ms_access_clients.json'),
    []
  )
  const found = (Array.isArray(clients) ? clients : []).find(
    (c) => String(c.id) === String(clientIdOrCode) || String(c.code) === String(clientIdOrCode)
  )
  if (!found) return null

  return {
    id: String(found.id || found.code),
    agency_id: String(found.vendeur || ''),
    sector_id: null,
    code: String(found.code || ''),
    name: String(found.nom || found.name || 'Client'),
    phone: found.tel ? String(found.tel) : null,
    ice: found.ice ? String(found.ice) : null,
    address: found.adresse ? String(found.adresse) : null,
    balance: Number(found.soldeActuel ?? found.solde ?? found.balance ?? 0) || 0,
    prix_type: (String(found.prixType || 'detail') as Client['prix_type']),
    casiers_balance: Number(found.soldeCasiers ?? found.casiers_balance ?? 0) || 0,
    notes: null,
    is_active: found.actif !== false,
    created_at: String(found.dateCreation || ''),
    updated_at: String(found.updated_at || ''),
    sector: found.secteur
      ? { id: String(found.secteur), code: String(found.secteur), name: String(found.secteur) }
      : null,
  }
}

export async function recordSharedPosSaleAndClientBalance(input: {
  saleId: string
  invoiceNumber: string
  idempotencyKey?: string | null
  clientTxId?: string | null
  sellerCode: string
  sellerName: string
  clientId: string
  clientCode: string
  clientName: string
  paymentMethod: PaymentMethod
  checkNumber?: string | null
  dueDate?: string | null
  items: Array<{
    code: string
    ref?: string | null
    designation: string
    prix: number
    qte: number
    total: number
  }>
  grossTotal?: number
  exchangeTotal?: number
  exchangeItems?: Array<{
    code: string
    ref?: string | null
    designation: string
    prix: number
    qte: number
    total: number
    reason: string
    dlcDate?: string | null
  }>
  total: number
  received: number
  balanceDue: number
  casiersDelivered?: number
  casiersReturned?: number
  createdAt: string
}): Promise<boolean> {
  try {
    const salesPath = getSharedFilePath(POS_SALES_FILE)
    await updateJsonAtomically<Array<Record<string, any>>>(salesPath, [], (current) => {
      const list = Array.isArray(current) ? current : []
      const ticket = {
        id: input.invoiceNumber || input.saleId,
        saleId: input.saleId,
        idempotencyKey: input.idempotencyKey || null,
        clientTxId: input.clientTxId || null,
        sellerCode: input.sellerCode,
        agency: `${input.sellerCode}:${input.sellerName}`,
        clientId: input.clientCode || input.clientId || '999',
        clientCode: input.clientCode || '999',
        client: input.clientName || '#clients divers',
        paymentMode: input.paymentMethod,
        checkNumber: input.checkNumber || null,
        dueDate: input.dueDate || null,
        items: input.items,
        grossTotal: input.grossTotal ?? input.total,
        exchangeTotal: input.exchangeTotal ?? 0,
        exchangeItems: input.exchangeItems ?? [],
        total: input.total,
        received: input.received,
        balanceDue: input.balanceDue,
        rendu: 0,
        casiersDelivered: input.casiersDelivered ?? 0,
        casiersReturned: input.casiersReturned ?? 0,
        createdAt: input.createdAt,
        source: 'SALGES_pos',
      }
      const filtered = list.filter(
        (it) =>
          it?.id !== ticket.id &&
          it?.saleId !== ticket.saleId &&
          (!input.idempotencyKey || it?.idempotencyKey !== input.idempotencyKey) &&
          (!input.clientTxId || it?.clientTxId !== input.clientTxId)
      )
      return [ticket, ...filtered].slice(0, 1000)
    })

    if (input.clientId && input.clientId !== 'divers') {
      const sharedClientPath = getSharedFilePath(CLIENTS_DATA_FILE)
      const seedCandidates = getCandidateFilePaths(CLIENTS_DATA_FILE, 'lib/data/ms_access_clients.json')
      await updateJsonAtomically<Array<Record<string, any>>>(sharedClientPath, [], async (current) => {
        const baseList =
          Array.isArray(current) && current.length > 0
            ? current
            : await readJsonSafely<Array<Record<string, any>>>(seedCandidates, [])
        const list = Array.isArray(baseList) ? [...baseList] : []
        const idx = list.findIndex(
          (c) =>
            String(c.id) === String(input.clientId) ||
            String(c.code) === String(input.clientCode) ||
            String(c.code) === String(input.clientId)
        )
        if (idx >= 0) {
          const cur = list[idx]
          const prevBal = Number(cur.soldeActuel ?? cur.solde ?? cur.balance ?? 0) || 0
          const nextBal = Math.round((prevBal + input.balanceDue) * 100) / 100
          const prevCasiers = Number(cur.soldeCasiers ?? cur.casiers_balance ?? 0) || 0
          const nextCasiers = prevCasiers + ((input.casiersDelivered ?? 0) - (input.casiersReturned ?? 0))
          list[idx] = {
            ...cur,
            solde: nextBal,
            soldeActuel: nextBal,
            balance: nextBal,
            soldeCasiers: nextCasiers,
            casiers_balance: nextCasiers,
            shop_status: 'ACTIF',
            is_active: true,
            closed_at: null,
            closed_reason: null,
            dernierVisite: input.createdAt.split('T')[0],
            last_visit_at: input.createdAt,
            last_visit_outcome: 'SALE',
            updated_at: input.createdAt,
          }
        }
        return list
      })
    }

    if (!hasSharedRootOnDisk()) {
      const remote = getRemoteDesktopBridgeUrl()
      if (remote) {
        await fetch(`${remote}/api/sync-pos-sales`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            item: {
              id: input.invoiceNumber || input.saleId,
              saleId: input.saleId,
              clientTxId: input.clientTxId || null,
              sellerCode: input.sellerCode,
              agency: `${input.sellerCode}:${input.sellerName}`,
              clientId: input.clientCode || input.clientId,
              client: input.clientName,
              paymentMode: input.paymentMethod,
              checkNumber: input.checkNumber || null,
              dueDate: input.dueDate || null,
              items: input.items,
              grossTotal: input.grossTotal ?? input.total,
              exchangeTotal: input.exchangeTotal ?? 0,
              exchangeItems: input.exchangeItems ?? [],
              total: input.total,
              received: input.received,
              balanceDue: input.balanceDue,
              createdAt: input.createdAt,
              source: 'SALGES_pos',
            },
          }),
          signal: AbortSignal.timeout(2500),
        }).catch(() => {})
      }
    }

    return true
  } catch {
    return false
  }
}

export async function appendSharedPosOperation(op: PosOperationRecord): Promise<boolean> {
  try {
    const opsPath = getSharedFilePath(POS_OPERATIONS_FILE)
    await updateJsonAtomically<PosOperationRecord[]>(opsPath, [], (current) => {
      const list = Array.isArray(current) ? current : []
      const filtered = list.filter((e) => e.id !== op.id)
      return [op, ...filtered].slice(0, 2000)
    })

    // Mirror directly to Supabase pos_field_operations + normalized relational tables
    await posSyncOperationToSupabase(op as unknown as Record<string, unknown>).catch(() => null)

    if (!hasSharedRootOnDisk()) {
      const remote = getRemoteDesktopBridgeUrl()
      if (remote) {
        await fetch(`${remote}/api/sync-pos-operations`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ item: op }),
          signal: AbortSignal.timeout(2500),
        }).catch(() => {})
      }
    }

    return true
  } catch {
    return false
  }
}

export async function readSharedPosOperations(sellerCodeRaw?: string): Promise<PosOperationRecord[]> {
  const list = await readJsonSafely<PosOperationRecord[]>(
    getCandidateFilePaths(POS_OPERATIONS_FILE),
    []
  )
  if (!Array.isArray(list)) return []
  if (!sellerCodeRaw) return list
  return list.filter((op) => sellerCodesMatch(op.sellerCode || op.sellerId, sellerCodeRaw))
}

export async function readSharedPosSales(sellerCodeRaw?: string): Promise<Array<Record<string, any>>> {
  const list = await readJsonSafely<Array<Record<string, any>>>(
    getCandidateFilePaths(POS_SALES_FILE),
    []
  )
  if (!Array.isArray(list)) return []
  if (!sellerCodeRaw) return list
  return list.filter((t) =>
    sellerCodesMatch(t.sellerCode || t.agency || t.vendeur, sellerCodeRaw)
  )
}

export async function applySharedPosSaleSettlement(input: {
  saleId?: string | null
  invoiceNumber?: string | null
  paidAmount: number
}): Promise<boolean> {
  const saleId = String(input.saleId || '').trim()
  const invoiceNumber = String(input.invoiceNumber || '').trim()
  const paidAmount = Number(input.paidAmount) || 0
  if ((!saleId && !invoiceNumber) || paidAmount <= 0) return false

  try {
    const salesPath = getSharedFilePath(POS_SALES_FILE)
    let updated = false
    await updateJsonAtomically<Array<Record<string, any>>>(salesPath, [], (current) => {
      const list = Array.isArray(current) ? current : []
      return list.map((t) => {
        const match =
          (saleId && (String(t.saleId || '') === saleId || String(t.id || '') === saleId)) ||
          (invoiceNumber && String(t.id || '') === invoiceNumber)
        if (!match) return t
        updated = true
        const total = Math.max(0, Number(t.total || 0))
        const isCredit = String(t.paymentMode || 'ESPECE').toUpperCase() === 'CREDIT'
        const prevReceived =
          t.received !== undefined && t.received !== null
            ? Math.max(0, Number(t.received) || 0)
            : isCredit
            ? 0
            : total
        const nextReceived = Math.min(
          total,
          Math.round((prevReceived + paidAmount) * 100) / 100
        )
        const nextBalanceDue = Math.max(
          0,
          Math.round((total - nextReceived) * 100) / 100
        )
        return {
          ...t,
          received: nextReceived,
          balanceDue: nextBalanceDue,
          settledAt: nextBalanceDue <= 0.009 ? new Date().toISOString() : t.settledAt,
        }
      })
    })
    return updated
  } catch {
    return false
  }
}
