import { safeLocalStorageSetItem } from '@/lib/safe-storage'
export const ALL_SALGES_AGENCIES = [
  '027:ABDELAILAH BOUKATCHA',
  '041:KAMAL FAYAD',
  '082:DAFOUNE ISSAM',
  '105:SAID KENCHOUR',
  '110:EL KHERCHI MOHAMED',
  '115:ZIDAN MOHAMED',
  '117:DEHBI MAHAMED',
  '174:MOUTIA MOHAMED',
  '198:BERKANI ISSAM',
  '235:BACHAOU MOHAMED',
  '256:AGHDOUM MOHAMED AMINE',
  '262:ALI IDAHRI',
  '267:AGHDOUBE MOHAMED',
  '282:MOHAMED ACHTATOU',
  '309:FATH ABDELKADER',
  '315:RACHID EL GOUMRI',
  'AFKIR',
  'DAF',
  'DEPOT',
  'Selouane',
  'Gros Adim',
  'GROS Aarid',
  'GROS DAOUD',
  'GROS J,K',
  'Gros olad boutaib',
  'Gros zaio',
  'gros,wdn,jadar',
  'MDF',
  'NAJAH CHANGE',
]

export type AgenceRoleType = 'depot_achats' | 'depot_changes' | 'camion' | 'service'

export interface AgenceRecord {
  id: string
  nom: string
  ste: string
  minCommande: string
  active: boolean
  isDepot?: boolean
  agencyType?: AgenceRoleType
  description?: string
}

export function sortAlphabetically<T>(list: T[], keyFn?: (item: T) => string): T[] {
  return [...list].sort((a, b) => {
    const valA = keyFn ? keyFn(a) : String(a)
    const valB = keyFn ? keyFn(b) : String(b)
    return valA.localeCompare(valB, undefined, { numeric: true, sensitivity: 'base' })
  })
}

export function normalizeAgencyString(raw: string): string {
  return String(raw || '').trim().replace(/\s*:\s*/, ':')
}

export function resolveAgencyRole(ag: Partial<AgenceRecord>): AgenceRoleType {
  if (ag.agencyType) return ag.agencyType
  const lower = (ag.nom || '').toLowerCase()
  if (lower.includes('change') || lower.includes('périmé') || lower.includes('najah')) {
    return 'depot_changes'
  }
  if (ag.isDepot || lower.includes('depot') || lower.includes('dépôt') || lower.includes('selouane')) {
    return 'depot_achats'
  }
  if (lower === 'daf' || lower === 'mdf' || lower === 'afkir') {
    return 'service'
  }
  return 'camion'
}

export const DEFAULT_SYSTEM_AGENCES: AgenceRecord[] = [
  { id: 'ag-depot', nom: 'DEPOT', ste: 'SALGES', minCommande: '0', active: true, isDepot: true, agencyType: 'depot_achats', description: 'Dépôt Central Réception Usine' },
  { id: 'ag-selouane', nom: 'Selouane', ste: 'SALGES', minCommande: '0', active: true, isDepot: true, agencyType: 'depot_achats', description: 'Dépôt Réception Selouane' },
  { id: 'ag-najah-change', nom: 'NAJAH CHANGE', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'depot_changes', description: 'Réception Périmés & Retours Fournisseurs (Avaries)' },
  { id: 'ag-027', nom: '027:ABDELAILAH BOUKATCHA', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-041', nom: '041:KAMAL FAYAD', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-082', nom: '082:DAFOUNE ISSAM', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-105', nom: '105:SAID KENCHOUR', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-110', nom: '110:EL KHERCHI MOHAMED', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-115', nom: '115:ZIDAN MOHAMED', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-117', nom: '117:DEHBI MAHAMED', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-174', nom: '174:MOUTIA MOHAMED', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-198', nom: '198:BERKANI ISSAM', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-235', nom: '235:BACHAOU MOHAMED', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-256', nom: '256:AGHDOUM MOHAMED AMINE', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-262', nom: '262:ALI IDAHRI', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-267', nom: '267:AGHDOUBE MOHAMED', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-282', nom: '282:MOHAMED ACHTATOU', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-309', nom: '309:FATH ABDELKADER', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-315', nom: '315:RACHID EL GOUMRI', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
  { id: 'ag-afkir', nom: 'AFKIR', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'service', description: 'Comptabilité Afkir' },
  { id: 'ag-daf', nom: 'DAF', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'service', description: 'Direction Administrative & Financière' },
  { id: 'ag-mdf', nom: 'MDF', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'service', description: 'Matériel De Froid & SAV' },
  { id: 'ag-gros-adim', nom: 'Gros Adim', ste: 'SALGES', minCommande: '0', active: true, isDepot: false, agencyType: 'camion' },
]

/**
 * Returns the current live master table of agencies (table `agences`).
 * Automatically seeds default agencies if localStorage is uninitialized.
 */
export function getAgenciesTable(): AgenceRecord[] {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('salges_quick_agences')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((ag: any, idx: number) => {
            const role = resolveAgencyRole(ag)
            return {
              id: ag.id || `ag-${idx}-${ag.nom}`,
              nom: normalizeAgencyString(ag.nom),
              ste: ag.ste || 'SALGES',
              minCommande: ag.minCommande ?? '0',
              active: ag.active !== false,
              isDepot: role === 'depot_achats',
              agencyType: role,
              description: ag.description || '',
            }
          })
        }
      }
      safeLocalStorageSetItem('salges_quick_agences', JSON.stringify(DEFAULT_SYSTEM_AGENCES))
    } catch {}
  }
  return DEFAULT_SYSTEM_AGENCES
}

/**
 * Saves the master table of agencies and broadcasts reactive update events
 */
export function saveAgenciesTable(agencies: AgenceRecord[]): void {
  if (typeof window !== 'undefined') {
    try {
      safeLocalStorageSetItem('salges_quick_agences', JSON.stringify(agencies))
      window.dispatchEvent(new CustomEvent('salges_agences_updated', { detail: { agencies, agences: agencies } }))
      window.dispatchEvent(
        new CustomEvent('salges_depots_updated', {
          detail: { depots: agencies.filter((a) => a.isDepot || a.agencyType === 'depot_achats').map((a) => a.nom) },
        })
      )
      window.dispatchEvent(new Event('storage'))

      fetch('/api/sync-agencies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agencies }),
      }).catch(() => {})
    } catch {}
  }
}

/**
 * Returns active reception warehouses (DEPOT, Selouane, etc.) configured in table `agences`.
 */
export function getReceptionAgencies(): AgenceRecord[] {
  const table = getAgenciesTable()
  const depots = table.filter((a) => a.active !== false && (a.agencyType === 'depot_achats' || a.isDepot === true))
  if (depots.length === 0) {
    return DEFAULT_SYSTEM_AGENCES.filter((a) => a.agencyType === 'depot_achats')
  }
  return sortAlphabetically(depots, (a) => a.nom)
}

/**
 * Returns all other active agencies from table `agences` (trucks, services, changes).
 */
export function getOtherAgencies(): AgenceRecord[] {
  const table = getAgenciesTable()
  const others = table.filter((a) => a.active !== false && a.agencyType !== 'depot_achats' && !a.isDepot)
  return sortAlphabetically(others, (a) => a.nom)
}

/**
 * Dépôts physiques de réception (Achats Usine & Entrepôts centraux de stockage)
 * DEPOT = Dépôt Central Principal
 * Selouane = Dépôt Selouane
 */
export const DEFAULT_RECEPTION_DEPOTS = ['DEPOT', 'Selouane']

/**
 * Returns all reception warehouses/depots for factory purchases (Achats).
 * Strictly bound to table `agences` (only agencies configured as reception depots: DEPOT, Selouane...).
 * A Dépôt is ALWAYS an Agence (dépot مرتبط بـ agences و ليس حر).
 */
export function getAllReceptionDepots(): string[] {
  const ags = getReceptionAgencies()
  if (ags.length > 0) {
    return Array.from(new Set(ags.map((a) => a.nom)))
  }
  return [...DEFAULT_RECEPTION_DEPOTS]
}

/**
 * Adds a new reception depot dynamically by registering it directly as an Agence in table `agences`.
 */
export function addReceptionDepot(depotName: string): string[] {
  const clean = normalizeAgencyString(depotName)
  if (!clean) return getAllReceptionDepots()

  const current = getAgenciesTable()
  const existing = current.find((a) => normalizeAgencyString(a.nom).toLowerCase() === clean.toLowerCase())
  if (existing) {
    existing.isDepot = true
    existing.agencyType = 'depot_achats'
    existing.active = true
  } else {
    current.push({
      id: `ag-${Date.now()}`,
      nom: clean,
      ste: 'SALGES',
      minCommande: '0',
      active: true,
      isDepot: true,
      agencyType: 'depot_achats',
      description: 'Dépôt Réception Usine',
    })
  }
  saveAgenciesTable(current)
  return getAllReceptionDepots()
}

/**
 * Dépôts dédiés aux retours avaries / périmés (Changes collectés auprès des épiceries pour retour au fournisseur).
 * NAJAH CHANGE = Quai et Dépôt de réception des périmés pour renvoi aux fournisseurs.
 */
export const DEFAULT_CHANGE_DEPOTS = ['NAJAH CHANGE']

export function getAllChangeDepots(): string[] {
  const table = getAgenciesTable()
  const changes = table.filter((a) => a.active !== false && a.agencyType === 'depot_changes')
  if (changes.length > 0) {
    return Array.from(new Set(changes.map((a) => a.nom)))
  }
  return DEFAULT_CHANGE_DEPOTS
}

export function isChangeDepot(agencyName: string): boolean {
  if (!agencyName) return false
  const clean = agencyName.trim().toLowerCase()
  return clean.includes('change') || clean.includes('périmé') || clean === 'najah change'
}

/**
 * Checks whether an agency is a physical warehouse / reception depot (DEPOT, Selouane...)
 * vs a mobile truck / seller tournée (027, 041, 105...).
 */
export function isReceptionDepot(agencyName: string): boolean {
  if (!agencyName) return false
  const clean = agencyName.trim().toLowerCase()
  const depots = getAllReceptionDepots().map((d) => d.toLowerCase())
  return depots.includes(clean) || clean === 'depot' || clean === 'dépôt' || clean === 'selouane'
}

/**
 * Returns truck/vendeur agencies only (excluding central physical depots and return quays).
 */
export function getTruckAgencies(): string[] {
  const all = getAllSystemAgencies()
  const depots = getAllReceptionDepots().map((d) => d.toLowerCase())
  return all.filter((ag) => {
    const lower = ag.toLowerCase()
    if (depots.includes(lower)) return false
    if (isChangeDepot(ag)) return false
    if (lower === 'daf' || lower === 'mdf') return false
    return true
  })
}

export interface SystemUser {
  username: string
  fullName: string
  type: string
  defaultAgency: string
  role: 'admin' | 'seller' | 'operator'
  sellerCode?: string
  phone?: string
}

export const BASE_SYSTEM_USERS: SystemUser[] = [
  { username: 'admin', fullName: 'Administrateur', type: 'ADMIN', defaultAgency: '027:ABDELAILAH BOUKATCHA', role: 'admin' },
  { username: '027', fullName: 'ABDELAILAH BOUKATCHA', type: 'VENDEUR', defaultAgency: '027:ABDELAILAH BOUKATCHA', role: 'seller', sellerCode: '027', phone: '0663456789' },
  { username: '041', fullName: 'KAMAL FAYAD', type: 'VENDEUR', defaultAgency: '041:KAMAL FAYAD', role: 'seller', sellerCode: '041', phone: '0661122334' },
  { username: '082', fullName: 'DAFOUNE ISSAM', type: 'VENDEUR', defaultAgency: '082:DAFOUNE ISSAM', role: 'seller', sellerCode: '082', phone: '0662233445' },
  { username: '088', fullName: 'Utilisateur 088', type: 'VENDEUR', defaultAgency: '027:ABDELAILAH BOUKATCHA', role: 'seller', sellerCode: '088', phone: '0663344556' },
  { username: '105', fullName: 'SAID KENCHOUR', type: 'VENDEUR', defaultAgency: '105:SAID KENCHOUR', role: 'seller', sellerCode: '105', phone: '0668806400' },
  { username: '110', fullName: 'EL KHERCHI MOHAMED', type: 'VENDEUR', defaultAgency: '110:EL KHERCHI MOHAMED', role: 'seller', sellerCode: '110', phone: '0664455667' },
  { username: '115', fullName: 'ZIDAN MOHAMED', type: 'VENDEUR', defaultAgency: '115:ZIDAN MOHAMED', role: 'seller', sellerCode: '115', phone: '0665566778' },
  { username: '117', fullName: 'DEHBI MAHAMED', type: 'VENDEUR', defaultAgency: '117:DEHBI MAHAMED', role: 'seller', sellerCode: '117', phone: '0661234567' },
  { username: '174', fullName: 'MOUTIA MOHAMED', type: 'VENDEUR', defaultAgency: '174:MOUTIA MOHAMED', role: 'seller', sellerCode: '174', phone: '0662345678' },
  { username: '198', fullName: 'BERKANI ISSAM', type: 'VENDEUR', defaultAgency: '198:BERKANI ISSAM', role: 'seller', sellerCode: '198', phone: '0666677889' },
  { username: '235', fullName: 'BACHAOU MOHAMED', type: 'VENDEUR', defaultAgency: '235:BACHAOU MOHAMED', role: 'seller', sellerCode: '235', phone: '0667788990' },
  { username: '256', fullName: 'AGHDOUM MOHAMED AMINE', type: 'VENDEUR', defaultAgency: '256:AGHDOUM MOHAMED AMINE', role: 'seller', sellerCode: '256', phone: '0668899001' },
  { username: '262', fullName: 'ALI IDAHRI', type: 'VENDEUR', defaultAgency: '262:ALI IDAHRI', role: 'seller', sellerCode: '262', phone: '0669900112' },
  { username: '267', fullName: 'AGHDOUBE MOHAMED', type: 'VENDEUR', defaultAgency: '267:AGHDOUBE MOHAMED', role: 'seller', sellerCode: '267', phone: '0660011223' },
  { username: '282', fullName: 'MOHAMED ACHTATOU', type: 'VENDEUR', defaultAgency: '282:MOHAMED ACHTATOU', role: 'seller', sellerCode: '282', phone: '0661122335' },
  { username: '309', fullName: 'FATH ABDELKADER', type: 'VENDEUR', defaultAgency: '309:FATH ABDELKADER', role: 'seller', sellerCode: '309', phone: '0662233446' },
  { username: '315', fullName: 'RACHID EL GOUMRI', type: 'VENDEUR', defaultAgency: '315:RACHID EL GOUMRI', role: 'seller', sellerCode: '315', phone: '0663344557' },
  { username: 'AFKIR', fullName: 'Afkir Comptabilité', type: 'OPERATEUR', defaultAgency: 'AFKIR', role: 'operator' },
  { username: 'DAF', fullName: 'DAF Direction', type: 'OPERATEUR', defaultAgency: 'DAF', role: 'operator' },
  { username: 'DEPOT', fullName: 'Dépôt Central Principal', type: 'MAGASINIER', defaultAgency: 'DEPOT', role: 'operator' },
  { username: 'Selouane', fullName: 'Dépôt Selouane', type: 'MAGASINIER', defaultAgency: 'Selouane', role: 'operator' },
  { username: 'Gros Adim', fullName: 'Vente Gros Adim', type: 'VENDEUR', defaultAgency: 'Gros Adim', role: 'seller' },
  { username: 'GROS Aarid', fullName: 'Vente Gros Aarid', type: 'VENDEUR', defaultAgency: 'GROS Aarid', role: 'seller' },
  { username: 'GROS DAOUD', fullName: 'Vente Gros Daoud', type: 'VENDEUR', defaultAgency: 'GROS DAOUD', role: 'seller' },
  { username: 'GROS J,K', fullName: 'Vente Gros J,K', type: 'VENDEUR', defaultAgency: 'GROS J,K', role: 'seller' },
  { username: 'Gros olad boutaib', fullName: 'Vente Gros Olad Boutaib', type: 'VENDEUR', defaultAgency: 'Gros olad boutaib', role: 'seller' },
  { username: 'Gros zaio', fullName: 'Vente Gros Zaio', type: 'VENDEUR', defaultAgency: 'Gros zaio', role: 'seller' },
  { username: 'gros,wdn,jadar', fullName: 'Vente Gros Wdn Jadar', type: 'VENDEUR', defaultAgency: 'gros,wdn,jadar', role: 'seller' },
  { username: 'MDF', fullName: 'Magasin Des Factures', type: 'OPERATEUR', defaultAgency: 'MDF', role: 'operator' },
  { username: 'NAJAH CHANGE', fullName: 'Najah Change', type: 'COMPTABLE', defaultAgency: 'NAJAH CHANGE', role: 'operator' },
]

export const ALL_USERS = BASE_SYSTEM_USERS

/**
 * Returns all system users strictly from the UTILISATEUR table
 * (BASE_SYSTEM_USERS merged with saved users from localStorage 'salges_users_list').
 * Always sorted alphabetically/numerically by username/code.
 */
export function getAllSystemUsers(): SystemUser[] {
  const map = new Map<string, SystemUser>()
  for (const u of BASE_SYSTEM_USERS) {
    map.set(u.username.toLowerCase(), { ...u })
  }

  if (typeof window !== 'undefined') {
    try {
      // Merge saved users from localStorage (salges_users_list) — Table UTILISATEUR uniquement
      const saved = localStorage.getItem('salges_users_list')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && item.username) {
              const cleanUsername = String(item.username).trim()
              const key = cleanUsername.toLowerCase()
              const existing = map.get(key)
              const rawType =
                item.type ||
                existing?.type ||
                (item.role === 'admin'
                  ? 'ADMIN'
                  : item.role === 'seller'
                    ? 'VENDEUR'
                    : item.role
                      ? 'OPERATEUR'
                      : 'VENDEUR')
              const normalizedType = String(rawType).trim().toUpperCase()
              const resolvedRole: 'admin' | 'seller' | 'operator' =
                item.role ||
                (normalizedType === 'ADMIN'
                  ? 'admin'
                  : normalizedType === 'VENDEUR'
                    ? 'seller'
                    : existing?.role || 'operator')
              const resolvedSellerCode =
                item.sellerCode ||
                item.seller_code ||
                (resolvedRole === 'seller' || normalizedType === 'VENDEUR'
                  ? existing?.sellerCode || cleanUsername
                  : undefined)

              map.set(key, {
                username: cleanUsername,
                fullName: item.fullName || item.full_name || existing?.fullName || cleanUsername,
                type: normalizedType,
                defaultAgency: item.defaultAgency || item.agency_name || existing?.defaultAgency || '',
                role: resolvedRole,
                sellerCode: resolvedSellerCode,
                phone: item.phone ?? existing?.phone ?? '',
              })
            }
          }
        }
      }
    } catch {}
  }

  // Always return sorted: 'admin' at the top, then strictly sorted by username/code
  return Array.from(map.values()).sort((a, b) => {
    if (a.username.toLowerCase() === 'admin') return -1
    if (b.username.toLowerCase() === 'admin') return 1
    return a.username.localeCompare(b.username, undefined, { numeric: true, sensitivity: 'base' })
  })
}

/**
 * Returns the currently logged in username from localStorage, defaulting to 'admin'
 */
export function getCurrentUsername(): string {
  if (typeof window !== 'undefined') {
    try {
      const logged = localStorage.getItem('salges_logged_user')
      if (logged && logged.trim() !== '') return logged.trim()
    } catch {}
  }
  return 'admin'
}

/**
 * Returns all active agencies defined in the system.
 * Dynamically includes agencies saved from the "Agences" screen (salges_quick_agences)
 * merged with ALL_SALGES_AGENCIES, always strictly sorted alphabetically and numerically.
 */
export function getAllSystemAgencies(): string[] {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('salges_quick_agences')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          const names = parsed
            .filter((ag: any) => ag.active !== false && ag.nom && ag.nom.trim() !== '' && ag.nom.toLowerCase() !== 'xxx' && ag.nom.toLowerCase() !== 's')
            .map((ag: any) => ag.nom.trim())
          const set = new Set([...names, ...ALL_SALGES_AGENCIES])
          return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
        }
      }
    } catch {}
  }
  return [...ALL_SALGES_AGENCIES].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
}

// Generate default map for admin where every agency is true
const makeAdminDefaultAgencies = (): Record<string, boolean> => {
  const map: Record<string, boolean> = {}
  ALL_SALGES_AGENCIES.forEach((ag) => {
    map[ag] = true
  })
  return map
}

const buildDefaultUserAgencies = (): Record<string, Record<string, boolean>> => {
  const map: Record<string, Record<string, boolean>> = {
    admin: makeAdminDefaultAgencies(),
  }
  for (const u of BASE_SYSTEM_USERS) {
    if (u.username !== 'admin') {
      map[u.username] = { [u.defaultAgency]: true }
      const clean = u.username.replace(/^0+/, '')
      if (clean && clean !== u.username) {
        map[clean] = { [u.defaultAgency]: true }
      }
    }
  }
  return map
}

export const DEFAULT_USER_AGENCIES: Record<string, Record<string, boolean>> = buildDefaultUserAgencies()

/**
 * Generates all potential identifier variants for a user (e.g. '088', '88', lowercases, stripped prefixes).
 */
export function getUserIdentifierVariants(username: string): string[] {
  if (!username) return ['']
  const raw = username.trim()
  const lower = raw.toLowerCase()
  const cleanCode = raw.replace(/^dafouane\./i, '').replace(/^usr-sys-/i, '').trim()
  const noZeros = cleanCode.replace(/^0+/, '')
  const padded3 = noZeros ? noZeros.padStart(3, '0') : ''

  const set = new Set<string>()
  ;[raw, lower, cleanCode, cleanCode.toLowerCase(), noZeros, noZeros.toLowerCase(), padded3, padded3.toLowerCase()].forEach((v) => {
    if (v) set.add(v)
  })
  return Array.from(set)
}

/**
 * Normalizes agency check to match both full format '027:ABDELAILAH BOUKATCHA' and code '027'
 */
function isAgencyMatch(agItem: string, queryAg: string): boolean {
  if (!agItem || !queryAg) return false
  if (agItem === queryAg) return true
  const codeA = agItem.split(':')[0]?.trim() || agItem
  const codeB = queryAg.split(':')[0]?.trim() || queryAg
  return codeA === codeB
}

export function getUserAuthorizedAgenciesMap(username: string): Record<string, boolean> {
  const allAgencies = getAllSystemAgencies()
  if (!username || !username.trim()) {
    return {}
  }

  const clean = username.trim()
  const isUserAdmin = clean.toLowerCase() === 'admin'

  // If user is admin: authorized for ALL active agencies!
  if (isUserAdmin) {
    const adminMap: Record<string, boolean> = {}
    allAgencies.forEach((ag) => {
      adminMap[ag] = true
    })

    if (typeof window !== 'undefined') {
      try {
        const variants = getUserIdentifierVariants(clean || 'admin')
        for (const v of variants) {
          const saved = localStorage.getItem('salges_user_agencies_' + v)
          if (saved) {
            const parsed = JSON.parse(saved)
            Object.assign(adminMap, parsed)
            break
          }
        }
      } catch {}
    }
    return adminMap
  }

      // Non-admin user: check localStorage for any variant of the username
      if (typeof window !== 'undefined') {
        try {
          const variants = getUserIdentifierVariants(clean)
          const mergedMap: Record<string, boolean> = {}
          let foundAny = false
          for (const v of variants) {
            const saved = localStorage.getItem('salges_user_agencies_' + v)
            if (saved) {
              const parsed = JSON.parse(saved)
              if (parsed && typeof parsed === 'object') {
                allAgencies.forEach((ag) => {
                  const code = ag.split(':')[0]?.trim()
                  // Check direct key, code key, or matching agency
                  let isAuth = Boolean(parsed[ag])
                  if (!isAuth && code && parsed[code] !== undefined) {
                    isAuth = Boolean(parsed[code])
                  }
                  if (!isAuth) {
                    const matchedKey = Object.keys(parsed).find((k) => isAgencyMatch(k, ag))
                    if (matchedKey) isAuth = Boolean(parsed[matchedKey])
                  }
                  if (isAuth) {
                    mergedMap[ag] = true
                    foundAny = true
                  }
                })
              }
            }
          }
          if (foundAny) {
            return mergedMap
          }
        } catch {}
  }

  // Check DEFAULT_USER_AGENCIES for any variant
  const variants = getUserIdentifierVariants(clean)
  for (const v of variants) {
    if (DEFAULT_USER_AGENCIES[v]) {
      const res: Record<string, boolean> = {}
      allAgencies.forEach((ag) => {
        const code = ag.split(':')[0]?.trim()
        let isAuth = Boolean(DEFAULT_USER_AGENCIES[v][ag])
        if (!isAuth && code && DEFAULT_USER_AGENCIES[v][code] !== undefined) {
          isAuth = Boolean(DEFAULT_USER_AGENCIES[v][code])
        }
        res[ag] = isAuth
      })
      if (Object.values(res).some(Boolean)) {
        return res
      }
    }
  }

  // Check matching by prefix or substring
  for (const v of variants) {
    const matching = allAgencies.find((ag) => ag.startsWith(v + ':') || ag === v)
    if (matching) {
      const res: Record<string, boolean> = {}
      allAgencies.forEach((ag) => {
        res[ag] = ag === matching
      })
      return res
    }
  }

  return {}
}

export function getUserAuthorizedAgenciesList(username: string): string[] {
  if (!username || !username.trim()) {
    return []
  }

  const clean = username.trim()
  const allAgencies = getAllSystemAgencies()
  const isUserAdmin = clean.toLowerCase() === 'admin'

  // Admin has access to all active agencies, or custom saved permissions
  if (isUserAdmin) {
    if (typeof window !== 'undefined') {
      try {
        const variants = getUserIdentifierVariants(clean || 'admin')
        for (const v of variants) {
          const saved = localStorage.getItem('salges_user_agencies_' + v)
          if (saved) {
            const parsed = JSON.parse(saved)
            const authorized = allAgencies.filter((ag) => parsed[ag] !== false)
            if (authorized.length > 0) return authorized
          }
        }
      } catch {}
    }
    return allAgencies
  }

  const map = getUserAuthorizedAgenciesMap(clean)
  return allAgencies.filter((ag) => Boolean(map[ag]))
}

/**
 * Saves authorized agencies for a user to all identifier variants in localStorage,
 * synchronizes salges_users_list, and dispatches global update events.
 */
export function saveUserAuthorizedAgencies(username: string, agenciesMap: Record<string, boolean>): void {
  if (typeof window === 'undefined') return

  const variants = getUserIdentifierVariants(username)
  const jsonStr = JSON.stringify(agenciesMap)

  // 1. Write to all variants (salges_user_agencies_088, salges_user_agencies_88, etc.)
  variants.forEach((v) => {
    try {
      safeLocalStorageSetItem('salges_user_agencies_' + v, jsonStr)
    } catch {}
  })

  // 2. Identify primary agency and full authorized agency list
  const authorizedNames = Object.keys(agenciesMap).filter((ag) => Boolean(agenciesMap[ag]))
  const primaryAgency = authorizedNames[0] || '027:ABDELAILAH BOUKATCHA'

  // 3. Synchronize with salges_users_list
  try {
    const saved = localStorage.getItem('salges_users_list')
    let usersList = saved ? JSON.parse(saved) : []
    if (!Array.isArray(usersList)) usersList = []

    let updated = false
    usersList = usersList.map((u: any) => {
      const uVariants = getUserIdentifierVariants(u.username || u.sellerCode || '')
      if (uVariants.some((uv) => variants.includes(uv))) {
        updated = true
        return {
          ...u,
          defaultAgency: primaryAgency,
          authorizedAgencies: authorizedNames,
        }
      }
      return u
    })

    if (!updated) {
      const baseUser = BASE_SYSTEM_USERS.find((bu) => variants.includes(bu.username.toLowerCase()))
      usersList.push({
        username: baseUser?.username || username,
        fullName: baseUser?.fullName || username,
        type: baseUser?.type || 'VENDEUR',
        defaultAgency: primaryAgency,
        role: baseUser?.role || 'seller',
        sellerCode: baseUser?.sellerCode || username,
        phone: baseUser?.phone || '',
        authorizedAgencies: authorizedNames,
      })
    }

    safeLocalStorageSetItem('salges_users_list', JSON.stringify(usersList))
  } catch {}

  // 4. Update in-memory DEFAULT_USER_AGENCIES for instant reactivity
  variants.forEach((v) => {
    DEFAULT_USER_AGENCIES[v] = { ...agenciesMap }
  })

  // 5. Dispatch real-time events
  try {
    window.dispatchEvent(new CustomEvent('salges_user_agencies_updated', { detail: { username, agenciesMap } }))
    window.dispatchEvent(new Event('storage'))
  } catch {}
}

/**
 * Returns the list of authorized agencies for the currently active user
 */
export function getCurrentUserAgencies(): string[] {
  return getUserAuthorizedAgenciesList(getCurrentUsername())
}
