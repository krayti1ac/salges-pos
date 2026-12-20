'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import type { Client, Sector } from '@/lib/types/sales'
import { getUserAuthorizedAgenciesList } from '@/lib/user-agencies'
import {
  getCandidateFilePaths,
  getSharedFilePath,
  readJsonSafely,
  updateJsonAtomically,
  writeJsonAtomically,
} from '@/lib/shared-paths'
import { setSellerSessionCookie } from '@/lib/auth/seller-session'
import {
  findUserCredentialRecord,
  verifyStoredUserLogin,
  verifyUserPassword,
} from '@/lib/user-credentials-store'
import {
  posSyncClientToSupabase,
  posSyncPaymentToSupabase,
  posSyncVisitToSupabase,
} from '@/lib/supabase/pos-sync'
import {
  readSharedPosOperations,
  readSharedPosSales,
} from '@/lib/shared-truck-store'
import {
  computeClientWeeklyVisitRates,
  type RealVisitEvent,
} from '@/lib/client-visit-rate'

const FALLBACK_AGENCIES = [
  { id: '11111111-0000-0000-0000-000000000027', code: '027', name: 'ABDELAILAH BOUKATCHA' },
  { id: '11111111-0000-0000-0000-000000000041', code: '041', name: 'KAMAL FAYAD' },
  { id: '11111111-0000-0000-0000-000000000082', code: '082', name: 'DAFOUNE ISSAM' },
  { id: '11111111-0000-0000-0000-000000000088', code: '088', name: 'UTILISATEUR 088' },
  { id: '11111111-0000-0000-0000-000000000105', code: '105', name: 'SAID KENCHOUR' },
  { id: '11111111-0000-0000-0000-000000000110', code: '110', name: 'EL KHERCHI MOHAMED' },
  { id: '11111111-0000-0000-0000-000000000115', code: '115', name: 'ZIDAN MOHAMED' },
  { id: '11111111-0000-0000-0000-000000000117', code: '117', name: 'DEHBI MAHAMED' },
  { id: '11111111-0000-0000-0000-000000000174', code: '174', name: 'MOUTIA MOHAMED' },
  { id: '11111111-0000-0000-0000-000000000198', code: '198', name: 'BERKANI ISSAM' },
  { id: '11111111-0000-0000-0000-000000000235', code: '235', name: 'BACHAOU MOHAMED' },
  { id: '11111111-0000-0000-0000-000000000256', code: '256', name: 'AGHDOUM MOHAMED AMINE' },
  { id: '11111111-0000-0000-0000-000000000262', code: '262', name: 'ALI IDAHRI' },
  { id: '11111111-0000-0000-0000-000000000267', code: '267', name: 'AGHDOUBE MOHAMED' },
  { id: '11111111-0000-0000-0000-000000000282', code: '282', name: 'MOHAMED ACHTATOU' },
  { id: '11111111-0000-0000-0000-000000000309', code: '309', name: 'FATH ABDELKADER' },
  { id: '11111111-0000-0000-0000-000000000315', code: '315', name: 'RACHID EL GOUMRI' },
  { id: '11111111-0000-0000-0000-000000000999', code: 'AFKIR', name: 'AFKIR' },
  { id: '11111111-0000-0000-0000-000000000998', code: 'DAF', name: 'DAF' },
  { id: '11111111-0000-0000-0000-000000000997', code: 'DEPOT', name: 'DEPOT' },
  { id: '11111111-0000-0000-0000-000000000987', code: 'Selouane', name: 'Selouane' },
  { id: '11111111-0000-0000-0000-000000000996', code: 'Gros Adim', name: 'Gros Adim' },
  { id: '11111111-0000-0000-0000-000000000995', code: 'GROS Aarid', name: 'GROS Aarid' },
  { id: '11111111-0000-0000-0000-000000000994', code: 'GROS DAOUD', name: 'GROS DAOUD' },
  { id: '11111111-0000-0000-0000-000000000993', code: 'GROS J,K', name: 'GROS J,K' },
  { id: '11111111-0000-0000-0000-000000000992', code: 'Gros olad boutaib', name: 'Gros olad boutaib' },
  { id: '11111111-0000-0000-0000-000000000991', code: 'Gros zaio', name: 'Gros zaio' },
  { id: '11111111-0000-0000-0000-000000000990', code: 'gros,wdn,jadar', name: 'gros,wdn,jadar' },
  { id: '11111111-0000-0000-0000-000000000989', code: 'MDF', name: 'MDF' },
  { id: '11111111-0000-0000-0000-000000000988', code: 'NAJAH CHANGE', name: 'NAJAH CHANGE' },
]

function parseCleanAgencyEntry(input: {
  id?: string
  code?: string
  name?: string
  nom?: string
}): { id: string; code: string; name: string } | null {
  const rawLabel = String(input.nom || input.name || '').trim()
  const rawCode = String(input.code || '').trim()
  const code = rawCode || (rawLabel.includes(':') ? rawLabel.split(':')[0].trim() : rawLabel)
  if (!code) return null

  const lowerCode = code.toLowerCase()
  if (lowerCode === 'xxx' || lowerCode === 's') return null

  let name = rawLabel.includes(':')
    ? rawLabel.split(':').slice(1).join(':').trim()
    : (rawLabel || code)
  if (name.toLowerCase().startsWith(lowerCode + ':')) {
    name = name.slice(code.length + 1).trim() || code
  }

  // Skip corrupted Supabase rows where both code & name are "ag-<n>"
  if (/^ag-\d+$/i.test(code) && (!name || name.toLowerCase() === lowerCode)) {
    return null
  }

  return { id: String(input.id || code), code, name: name || code }
}

export async function getAgenciesForLogin() {
  const byCode = new Map<string, { id: string; code: string; name: string }>()
  const disabledCodes = new Set<string>()

  // 1. Seed with FALLBACK_AGENCIES
  for (const ag of FALLBACK_AGENCIES) {
    byCode.set(ag.code.toLowerCase(), { ...ag })
  }

  // 2. Merge shared-agencies.json (Blob / local JSON)
  const sharedAgencies = await readJsonSafely<any[]>(
    getCandidateFilePaths('shared-agencies.json'),
    []
  )
  if (Array.isArray(sharedAgencies) && sharedAgencies.length > 0) {
    for (const a of sharedAgencies) {
      if (!a) continue
      const parsed = parseCleanAgencyEntry(a)
      if (!parsed) continue
      const key = parsed.code.toLowerCase()
      if (a.active === false) {
        disabledCodes.add(key)
        byCode.delete(key)
        continue
      }
      const ex = byCode.get(key)
      const keepExId =
        parsed.id.startsWith('ag-') && ex?.id && ex.id.includes('-') && ex.id.length === 36
      byCode.set(key, {
        id: keepExId ? ex!.id : parsed.id,
        code: parsed.code,
        name: parsed.name,
      })
    }
  }

  // 3. Enrich with valid Supabase agencies rows (ignoring corrupted ag-N rows)
  try {
    const supabase = await createClient()

    const queryPromise = supabase
      .from('agencies')
      .select('id, code, name')
      .order('code', { ascending: true })

    const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
      setTimeout(() => resolve({ data: null, error: new Error('timeout') }), 1200)
    )

    const { data, error } = await Promise.race([queryPromise, timeoutPromise])

    if (!error && data && data.length > 0) {
      for (const row of data as Array<{ id: string; code: string; name: string }>) {
        const parsed = parseCleanAgencyEntry(row)
        if (!parsed) continue
        const key = parsed.code.toLowerCase()
        if (disabledCodes.has(key)) continue
        const ex = byCode.get(key)
        if (ex) {
          byCode.set(key, { id: String(row.id), code: ex.code, name: ex.name })
        } else {
          byCode.set(key, { id: String(row.id), code: parsed.code, name: parsed.name })
        }
      }
    }
  } catch (err) {
    console.error('Error fetching agencies for login:', err)
  }

  return Array.from(byCode.values()).sort((a, b) =>
    a.code.localeCompare(b.code, undefined, { numeric: true, sensitivity: 'base' })
  )
}

export async function getAuthorizedAgenciesForUser(username: string): Promise<{ id: string; code: string; name: string }[]> {
  if (!username || !username.trim()) {
    return []
  }
  const clean = username.replace(/^dafouane\./i, '').trim()
  if (!clean) return []

  const allAgencies = await getAgenciesForLogin()

  // Admin has access to all active agencies
  if (clean.toLowerCase() === 'admin') {
    return allAgencies
  }

  // 1. Try reading from shared-user-agencies.json (Vercel Private Blob + local JSON)
  const sharedMap = await readJsonSafely<Record<string, unknown>>(
    getCandidateFilePaths('shared-user-agencies.json'),
    {}
  )
  const credRecord = await findUserCredentialRecord(clean)

  const variants = Array.from(
    new Set(
      [
        clean,
        clean.toLowerCase(),
        clean.toUpperCase(),
        /^\d+$/.test(clean) ? clean.replace(/^0+/, '') || '0' : '',
        /^\d+$/.test(clean) ? (clean.replace(/^0+/, '') || '0').padStart(3, '0') : '',
      ].filter(Boolean)
    )
  )

  let userAgMap: Record<string, boolean> | null = null
  if (sharedMap && typeof sharedMap === 'object') {
    const mergedMap: Record<string, boolean> = {}
    let foundAny = false
    for (const v of variants) {
      if (v.startsWith('_')) continue
      const entry = sharedMap[v]
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        Object.entries(entry as Record<string, unknown>).forEach(([k, val]) => {
          if (!k.startsWith('_') && Boolean(val)) {
            mergedMap[k] = true
            foundAny = true
          }
        })
      }
    }
    if (foundAny) {
      userAgMap = mergedMap
    }
  }

  if ((!userAgMap || !Object.values(userAgMap).some(Boolean)) && credRecord?.authorizedAgencies) {
    if (Object.values(credRecord.authorizedAgencies).some(Boolean)) {
      userAgMap = credRecord.authorizedAgencies
    }
  }

  // If found in sharedMap/credentials store, match all authorized agencies + synthesize any missing ones
  if (userAgMap && Object.values(userAgMap).some(Boolean)) {
    const trueKeyParsed = Object.entries(userAgMap)
      .filter(([k, val]) => !k.startsWith('_') && Boolean(val))
      .map(([k]) => {
        const raw = k.trim()
        const normFull = raw.replace(/\s*:\s*/, ':').toLowerCase()
        const codeLower = (raw.includes(':') ? raw.split(':')[0] : raw).trim().toLowerCase()
        return { raw, normFull, codeLower }
      })
      .filter((tk) => Boolean(tk.codeLower))

    const matched = allAgencies.filter((ag) => {
      const agCodeLower = ag.code.toLowerCase()
      const agNameLower = ag.name.toLowerCase()
      const agFullLower = `${ag.code}:${ag.name}`.toLowerCase()
      return trueKeyParsed.some(
        (tk) =>
          tk.codeLower === agCodeLower ||
          tk.normFull === agNameLower ||
          tk.normFull === agFullLower
      )
    })

    const matchedCodes = new Set(matched.map((m) => m.code.toLowerCase()))
    const unmatchedByCode = new Map<string, string>()
    for (const tk of trueKeyParsed) {
      if (matchedCodes.has(tk.codeLower)) continue
      const existing = unmatchedByCode.get(tk.codeLower)
      if (!existing || (!existing.includes(':') && tk.raw.includes(':'))) {
        unmatchedByCode.set(tk.codeLower, tk.raw)
      }
    }
    for (const bestRaw of unmatchedByCode.values()) {
      const synth = parseCleanAgencyEntry({ nom: bestRaw })
      if (synth) {
        matched.push(synth)
        matchedCodes.add(synth.code.toLowerCase())
      }
    }

    if (matched.length > 0) {
      return matched.sort((a, b) =>
        a.code.localeCompare(b.code, undefined, { numeric: true, sensitivity: 'base' })
      )
    }
  }

  if (credRecord?.defaultAgency) {
    const def = credRecord.defaultAgency.trim()
    const defCode = def.includes(':') ? def.split(':')[0]?.trim() || def : def
    const defName = def.includes(':') ? def.split(':').slice(1).join(':').trim() : def
    const defMatched = allAgencies.filter(
      (ag) =>
        ag.code.toLowerCase() === defCode.toLowerCase() ||
        ag.name.toLowerCase() === def.toLowerCase()
    )
    if (defMatched.length > 0) return defMatched
    return [{ id: defCode, code: defCode, name: defName || def }]
  }

  // 2. Fallback to user-agencies logic
  const authList = getUserAuthorizedAgenciesList(clean)
  if (authList.length > 0) {
    const fromAuthList = allAgencies.filter((ag) => {
      return authList.some((item) => {
        const itemCode = item.split(':')[0]?.trim() || item
        return ag.code.toLowerCase() === itemCode.toLowerCase()
      })
    })
    if (fromAuthList.length > 0) return fromAuthList
  }

  // 3. Direct code matching (e.g. user 315 -> agency 315)
  const directMatch = allAgencies.filter((ag) => ag.code.toLowerCase() === clean.toLowerCase())
  if (directMatch.length > 0) return directMatch

  return []
}

async function resolveAgencyUUID(supabase: Awaited<ReturnType<typeof createClient>>, agencyId?: string): Promise<string | undefined> {
  if (!agencyId) return undefined

  if (agencyId.length === 36 && agencyId.includes('-')) {
    return agencyId
  }

  const { data, error } = await supabase
    .from('agencies')
    .select('id')
    .eq('code', agencyId)
    .maybeSingle()

  if (error || !data) {
    return undefined
  }

  return (data as { id: string }).id
}

const FALLBACK_CLIENTS: Client[] = [
  {
    id: 'c-1001',
    agency_id: '11111111-0000-0000-0000-000000000105',
    sector_id: 'sec-artn',
    code: '1001',
    name: 'khalid Talhaoui',
    phone: '0667861734',
    ice: null,
    address: 'imad talhaoui possÃ¨de un grand frigo',
    balance: 0,
    prix_type: 'detail',
    notes: 'imad talhaoui possÃ¨de un grand frigo',
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    last_visit_at: new Date().toISOString(),
    last_visit_outcome: 'SALE',
    visit_frequency: 'THREE_DAYS_MWF',
    visit_days: [1, 3, 5],
    sector: {
      id: 'sec-artn',
      code: 'ART.N: Av. Hassan II',
      name: 'ART.N: Av. Hassan II',
    },
  },
  {
    id: 'c-1002',
    agency_id: '11111111-0000-0000-0000-000000000105',
    sector_id: 'sec-artn',
    code: '1002',
    name: '@ ABDELLAH MAHDI',
    phone: '0676 95 04 66',
    ice: null,
    address: 'Mdf_dmd',
    balance: 0,
    prix_type: 'detail',
    notes: 'Non visitÃ© depuis 14 jours - Mdf_dmd',
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    last_visit_at: new Date(Date.now() - 14 * 86400000).toISOString(),
    last_visit_outcome: 'SALE',
    visit_frequency: 'THREE_DAYS_MWF',
    visit_days: [1, 3, 5],
    sector: {
      id: 'sec-artn',
      code: 'ART.N: Av. Hassan II',
      name: 'ART.N: Av. Hassan II',
    },
  },
  {
    id: 'c-1003',
    agency_id: '11111111-0000-0000-0000-000000000105',
    sector_id: 'sec-artn',
    code: '1003',
    name: '@ ABDELLAH ODIBI',
    phone: '0536362609',
    ice: null,
    address: "N'achÃ¨te pas Salim",
    balance: 0,
    prix_type: 'detail',
    notes: "N'achÃ¨te pas Salim",
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    last_visit_at: null,
    visit_frequency: 'DAILY_EXCEPT_REST',
    visit_days: [1, 2, 3, 4, 5, 6],
    sector: {
      id: 'sec-artn',
      code: 'ART.N: Av. Hassan II',
      name: 'ART.N: Av. Hassan II',
    },
  },
  {
    id: 'c-1004',
    agency_id: '11111111-0000-0000-0000-000000000105',
    sector_id: 'sec-artn',
    code: '1004',
    name: '@ KARIM HAMDOUN',
    phone: '0605012571',
    ice: null,
    address: 'GPS erronÃ©',
    balance: 0,
    prix_type: 'detail',
    notes: 'GPS erronÃ©',
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    last_visit_at: new Date(Date.now() - 1 * 86400000).toISOString(),
    visit_frequency: 'TWO_DAYS_MON_THU',
    visit_days: [1, 4],
    sector: {
      id: 'sec-artn',
      code: 'ART.N: Av. Hassan II',
      name: 'ART.N: Av. Hassan II',
    },
  },
  {
    id: 'c-1005',
    agency_id: '11111111-0000-0000-0000-000000000105',
    sector_id: 'sec-artn',
    code: '1005',
    name: '@ Mohamed lamiri',
    phone: '0000',
    ice: null,
    address: 'Veuillez changer le numÃ©ro de tÃ©lÃ©phone',
    balance: 0,
    prix_type: 'detail',
    notes: 'Non visitÃ© depuis 8 jours',
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    last_visit_at: new Date(Date.now() - 8 * 86400000).toISOString(),
    visit_frequency: 'THREE_DAYS_MWF',
    visit_days: [1, 3, 5],
    sector: {
      id: 'sec-artn',
      code: 'ART.N: Av. Hassan II',
      name: 'ART.N: Av. Hassan II',
    },
  },
  {
    id: 'c-999',
    agency_id: '11111111-0000-0000-0000-000000000105',
    sector_id: null,
    code: '999',
    name: '#clients divers (Clients Camion)',
    phone: null,
    ice: null,
    address: null,
    balance: 0,
    prix_type: 'detail',
    notes: null,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'c-111',
    agency_id: '11111111-0000-0000-0000-000000000105',
    sector_id: 'sec-1',
    code: '111',
    name: '*** ABD EL RAZAK aznoun',
    fridge_number: 'EVR12001600701',
    phone: '0622854615',
    ice: null,
    address: '111',
    balance: 2.60,
    prix_type: 'detail',
    notes: null,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    sector: {
      id: 'sec-1',
      code: 'BACH: Route Zeghanghane',
      name: 'BACH: Route Zeghanghane',
    },
  },
  {
    id: 'c-3612',
    agency_id: '11111111-0000-0000-0000-000000000105',
    sector_id: null,
    code: '3612',
    name: 'BRAHIM BAKKAR',
    fridge_number: 'EVR06501600653',
    phone: null,
    ice: null,
    address: null,
    balance: 0,
    prix_type: 'detail',
    notes: null,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'c-4010',
    agency_id: '11111111-0000-0000-0000-000000000105',
    sector_id: 'sec-2',
    code: '4010',
    name: 'MOHAMED LWADAFI',
    phone: '0666800632',
    ice: null,
    address: "N'achÃ¨te pas de fromage",
    balance: 0,
    prix_type: 'detail',
    notes: null,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    sector: {
      id: 'sec-2',
      code: 'BACH: Joutiya',
      name: 'BACH: Joutiya',
    },
  },
  {
    id: 'c-5020',
    agency_id: '11111111-0000-0000-0000-000000000105',
    sector_id: 'sec-3',
    code: '5020',
    name: 'DRISS BEN LAMKADEM (bsn)',
    fridge_number: 'EVR06501600627',
    phone: '0670 00 10 76',
    ice: null,
    address: 'Frigo Danone JBAL WIKSAN',
    balance: 0,
    prix_type: 'detail',
    notes: null,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    sector: {
      id: 'sec-3',
      code: 'BACH: Poste',
      name: 'BACH: Poste',
    },
  },
]

export async function createQuickClient(agencyId?: string): Promise<Client> {
  try {
    const supabase = await createClient()

    const {
      data: { user },
    } = await supabase.auth.getUser()

    let resolvedAgencyId = await resolveAgencyUUID(supabase, agencyId)

    if (!resolvedAgencyId && user?.id) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('agency_id')
        .eq('id', user.id)
        .single()

      resolvedAgencyId = profile?.agency_id || undefined
    }

    if (resolvedAgencyId) {
      // First check if quick client already exists with code '999'
      let query = supabase
        .from('clients')
        .select('*, sector:sectors!sector_id(id, code, name)')
        .eq('code', '999')

      if (resolvedAgencyId) {
        query = query.eq('agency_id', resolvedAgencyId)
      }

      const { data: existingClient } = await query.maybeSingle()

      if (existingClient) {
        return existingClient as Client
      }

      const { data: client, error } = await supabase
        .from('clients')
        .insert({
          name: '#clients divers (Clients Camion)',
          code: '999',
          balance: 0,
          agency_id: resolvedAgencyId,
          prix_type: 'detail',
          is_active: true,
        })
        .select('*, sector:sectors!sector_id(id, code, name)')
        .single()

      if (!error && client) {
        revalidatePath('/sales')
        revalidatePath('/sales/new')
        revalidatePath('/clients')
        return client as Client
      }

      // If insert failed due to duplicate key or race condition, fetch existing one
      const { data: fallbackExisting } = await supabase
        .from('clients')
        .select('*, sector:sectors!sector_id(id, code, name)')
        .eq('code', '999')
        .maybeSingle()

      if (fallbackExisting) {
        return fallbackExisting as Client
      }
    }
  } catch (err) {
    console.error('Error creating quick client via Supabase, using fallback:', err)
  }

  return {
    id: `quick-${Date.now()}`,
    agency_id: agencyId || '11111111-0000-0000-0000-000000000105',
    sector_id: null,
    code: '999',
    name: '#clients divers (Clients Camion)',
    phone: null,
    ice: null,
    address: null,
    balance: 0,
    prix_type: 'detail' as const,
    notes: null,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
}

export async function getClientsBySector(sectorId: string) {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .eq('sector_id', sectorId)
      .eq('is_active', true)
      .order('code', { ascending: true })

    if (!error && data && data.length > 0) {
      return (data as Client[]) || []
    }
  } catch (err) {
    console.error('Error fetching clients by sector:', err)
  }

  return FALLBACK_CLIENTS.filter((c) => c.sector_id === sectorId)
}

function parseVisitDays(tj: Record<string, boolean> | undefined): number[] {
  if (!tj) return [1, 2, 3, 4, 5, 6]
  const days: number[] = []
  if (tj.dimanche) days.push(0)
  if (tj.lundi) days.push(1)
  if (tj.mardi) days.push(2)
  if (tj.mercredi) days.push(3)
  if (tj.jeudi) days.push(4)
  if (tj.vendredi) days.push(5)
  if (tj.samedi) days.push(6)
  return days.length > 0 ? days : [1, 2, 3, 4, 5, 6]
}

const normalizeAgencyStr = (str: string) => (str || '').replace(/\s+/g, ' ').trim().toLowerCase()

function isClientInAgency(client: any, selectedAg: string): boolean {
  if (!selectedAg || selectedAg === '(Toutes les agences)') return true

  const normSelected = normalizeAgencyStr(selectedAg)
  const codeSelected = selectedAg.includes(':') ? selectedAg.split(':')[0].trim() : selectedAg.trim()

  const clientAg = normalizeAgencyStr(client.agence || client.vendeur || '')
  if (!clientAg) {
    if (client.commerciale && codeSelected && client.commerciale.includes(codeSelected)) {
      return true
    }
    return false
  }

  if (clientAg === normSelected) return true

  if (codeSelected) {
    if (
      clientAg.startsWith(codeSelected + ':') ||
      clientAg.startsWith(codeSelected + ' ') ||
      clientAg === codeSelected
    ) {
      return true
    }
  }

  if (normSelected.length > 3 && (clientAg.includes(normSelected) || normSelected.includes(clientAg))) {
    return true
  }

  return false
}

function mapRawClientToPosClient(raw: any, agencyId: string): Client {
  const pType = String(raw.prixType || '').toLowerCase()
  const cleanPrixType: 'detail' | 'gros' | 'demi_gros' = pType.includes('gros')
    ? 'gros'
    : pType.includes('demi')
    ? 'demi_gros'
    : 'detail'

  const isClosed =
    raw.statutMagasin === 'FERME' ||
    raw.shop_status === 'FERME' ||
    raw.active === false ||
    raw.is_active === false

  let rawFridge = raw.fridge_number || null
  let rawName = String(raw.nom || raw.name || '')
  if (!rawFridge) {
    const fridgeMatch = rawName.match(/(evr|ugur)[A-Za-z0-9]+/)
    if (fridgeMatch) {
      rawFridge = fridgeMatch[0]
      rawName = rawName.replace(new RegExp(`[\\s\\/]*${fridgeMatch[0]}[\\s\\/]*`, 'g'), '').trim()
    }
  }

  return {
    id: String(raw.id),
    agency_id: agencyId || String(raw.agence || raw.vendeur || ''),
    sector_id: raw.secteur || null,
    code: String(raw.code || raw.id),
    name: String(rawName),
    phone: raw.tel || raw.phone || null,
    ice: raw.ice || null,
    fridge_number: rawFridge || null,
    address: raw.adresse || raw.address || null,
    balance: typeof raw.soldeActuel === 'number' ? raw.soldeActuel : Number(raw.balance || 0),
    prix_type: cleanPrixType,
    notes: raw.adresse || raw.notes || raw.commerciale || null,
    is_active: !isClosed && raw.selected !== false,
    shop_status: isClosed ? 'FERME' : 'ACTIF',
    closed_reason: raw.motifFermeture || raw.closed_reason || null,
    closed_at: raw.dateFermeture || raw.closed_at || null,
    created_at: raw.dateCreation || new Date().toISOString(),
    updated_at: new Date().toISOString(),
    visit_frequency: raw.tourneeJours ? 'WEEKLY' : 'DAILY_EXCEPT_REST',
    visit_days: parseVisitDays(raw.tourneeJours),
    last_visit_at: raw.last_visit_at || null,
    last_visit_outcome: raw.last_visit_outcome || null,
    latitude: raw.latitude && !isNaN(Number(raw.latitude)) ? Number(raw.latitude) : null,
    longitude: raw.longitude && !isNaN(Number(raw.longitude)) ? Number(raw.longitude) : null,
    credit_limit: raw.plafond !== undefined && raw.plafond !== null ? Number(raw.plafond) : (raw.clientPlafonner ? 2000 : null),
    is_cash_only: Boolean(raw.clientComptant),
    is_credit_blocked: Boolean(raw.clientBloque || raw.bloque),
    payment_delay_days: raw.echeanceJours !== undefined && raw.echeanceJours !== null ? Number(raw.echeanceJours) : 15,
    casiers_balance: Number(raw.soldeCasiers ?? raw.casiers_balance ?? 0) || 0,
    qr_code: raw.qrCode || raw.qr_code || raw.codeBarre || raw.barcode || null,
    sector: raw.secteur
      ? {
          id: raw.secteur,
          code: raw.secteur,
          name: raw.secteur,
        }
      : null,
  }
}

async function mutateSharedClients(
  mutator: (list: Array<Record<string, any>>) => Array<Record<string, any>>
): Promise<Array<Record<string, any>>> {
  const sharedPath = getSharedFilePath('shared-clients-data.json')
  const seedPaths = getCandidateFilePaths('shared-clients-data.json', 'lib/data/ms_access_clients.json')
  return updateJsonAtomically<Array<Record<string, any>>>(sharedPath, [], async (current) => {
    const base =
      Array.isArray(current) && current.length > 0
        ? current
        : await readJsonSafely<Array<Record<string, any>>>(seedPaths, [])
    return mutator(Array.isArray(base) ? [...base] : [])
  })
}

async function getSharedClientsAndAffectations(): Promise<{
  clients: any[]
  affectations: Record<string, Record<string, boolean>>
}> {
  const clientCandidates = getCandidateFilePaths('shared-clients-data.json', 'lib/data/ms_access_clients.json')
  const affCandidates = getCandidateFilePaths('shared-affectations.json')

  const [clients, affectations] = await Promise.all([
    readJsonSafely<any[]>(clientCandidates, []),
    readJsonSafely<Record<string, Record<string, boolean>>>(affCandidates, {}),
  ])

  return { clients, affectations }
}

function resolveAgencyAndSeller(agencyIdOrCode?: string, sellerCode?: string) {
  let agCode = ''
  let agName = ''
  const sCode = (sellerCode || '').replace(/^dafouane\./i, '').trim()

  if (agencyIdOrCode) {
    const raw = agencyIdOrCode.trim()
    const agMatch = FALLBACK_AGENCIES.find(
      (a) => a.id.toLowerCase() === raw.toLowerCase() || a.code.toLowerCase() === raw.toLowerCase()
    )
    if (agMatch) {
      agCode = agMatch.code
      agName = agMatch.name
    } else if (raw.includes(':')) {
      agCode = raw.split(':')[0].trim()
      agName = raw.split(':')[1].trim()
    } else {
      agCode = raw
    }
  }

  if (!agCode && sCode) {
    agCode = sCode
  }

  return { agCode, agName, sCode }
}

async function attachRealWeeklyVisitRates(
  clients: Client[],
  sellerCode?: string
): Promise<Client[]> {
  if (!clients || clients.length === 0) return clients

  try {
    const events: RealVisitEvent[] = []
    const cutoffIso = new Date(Date.now() - 28 * 86400000).toISOString()

    // 1. Local shared POS sales & operations (fast, works offline)
    const [localSales, localOps] = await Promise.all([
      readSharedPosSales(sellerCode).catch(() => []),
      readSharedPosOperations(sellerCode).catch(() => []),
    ])

    for (const s of localSales) {
      if (s?.cancelled) continue
      events.push({
        clientId: s.clientId ? String(s.clientId) : null,
        clientCode: s.clientCode ? String(s.clientCode) : s.clientId ? String(s.clientId) : null,
        date: String(s.createdAt || ''),
      })
    }

    for (const op of localOps) {
      const opType = String(op?.opType || '').toUpperCase()
      if (opType !== 'VISIT' && opType !== 'NO_SALE' && opType !== 'SALE') continue
      const payload = (op.payload || {}) as Record<string, unknown>
      events.push({
        clientId: payload.clientId ? String(payload.clientId) : null,
        clientCode: op.clientCode ? String(op.clientCode) : payload.clientCode ? String(payload.clientCode) : null,
        date: String(op.createdAt || op.date || ''),
      })
    }

    // 2. Supabase sales & client_visits (best-effort with 450ms timeout so it never slows down UI)
    try {
      const supabase = await createClient()
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 450))

      const remoteResult = await Promise.race([
        Promise.all([
          supabase
            .from('sales')
            .select('client_id, created_at')
            .gte('created_at', cutoffIso)
            .limit(2000),
          supabase
            .from('client_visits')
            .select('client_id, visited_at')
            .gte('visited_at', cutoffIso)
            .limit(2000),
        ]),
        timeoutPromise,
      ])

      if (Array.isArray(remoteResult)) {
        const [salesRes, visitsRes] = remoteResult
        if (salesRes?.data && Array.isArray(salesRes.data)) {
          for (const row of salesRes.data as Array<{ client_id?: string; created_at?: string }>) {
            if (!row?.client_id || !row?.created_at) continue
            events.push({ clientId: String(row.client_id), date: String(row.created_at) })
          }
        }
        if (visitsRes?.data && Array.isArray(visitsRes.data)) {
          for (const row of visitsRes.data as Array<{ client_id?: string; visited_at?: string }>) {
            if (!row?.client_id || !row?.visited_at) continue
            events.push({ clientId: String(row.client_id), date: String(row.visited_at) })
          }
        }
      }
    } catch {
      // Non-blocking: local sales + visits + last_visit_at still populate the weekly rate
    }

    const ratesMap = computeClientWeeklyVisitRates(clients, events, { windowWeeks: 4 })
    return clients.map((c) => {
      const stat = ratesMap.get(c.id)
      return {
        ...c,
        weekly_visit_rate: stat ? stat.weeklyRate : 0,
        recent_visits_count: stat ? stat.visitDaysCount : 0,
      }
    })
  } catch {
    return clients
  }
}

export async function getClientsByAgency(agencyId?: string, sellerCode?: string): Promise<Client[]> {
  try {
    const { agCode, agName, sCode } = resolveAgencyAndSeller(agencyId, sellerCode)
    const { clients, affectations } = await getSharedClientsAndAffectations()

    if (clients && clients.length > 0) {
      // Admin sees all clients if no specific agency filter
      if (
        (sCode.toLowerCase() === 'admin' || agCode.toLowerCase() === 'admin') &&
        (!agencyId || agencyId === '(Toutes les agences)')
      ) {
        return attachRealWeeklyVisitRates(
          clients.map((c) => mapRawClientToPosClient(c, agCode))
        )
      }

      const hasDistinctSelectedAgency = Boolean(
        agCode && sCode && agCode.toLowerCase() !== sCode.toLowerCase()
      )

      const candidateKeys = (
        hasDistinctSelectedAgency
          ? [
              agCode,
              agName ? `${agCode}:${agName}` : '',
              agName ? `${agCode}: ${agName}` : '',
              /^\d+$/.test(agCode) ? agCode.padStart(3, '0') : '',
              /^\d+$/.test(agCode) ? agCode.replace(/^0+/, '') : '',
            ]
          : [
              agCode,
              agName ? `${agCode}:${agName}` : '',
              agName ? `${agCode}: ${agName}` : '',
              sCode,
              /^\d+$/.test(sCode) ? sCode.padStart(3, '0') : '',
              /^\d+$/.test(sCode) ? sCode.replace(/^0+/, '') : '',
              /^\d+$/.test(agCode) ? agCode.padStart(3, '0') : '',
              /^\d+$/.test(agCode) ? agCode.replace(/^0+/, '') : '',
            ]
      ).filter(Boolean)

      let affectedMap: Record<string, boolean> | null = null
      for (const k of candidateKeys) {
        if (affectations[k] && Object.values(affectations[k]).some(Boolean)) {
          affectedMap = affectations[k]
          break
        }
      }

      let matchedRaw: any[] = []
      if (affectedMap) {
        matchedRaw = clients.filter((c) => {
          if (affectedMap![c.id]) return true
          for (const k of candidateKeys) {
            if (affectations[k] && affectations[k][c.id]) return true
          }
          const cVend = String(c.vendeur || c.agence || '').replace(/^dafouane\./i, '').trim()
          const cCode = cVend.includes(':') ? cVend.split(':')[0].trim() : cVend
          if (agCode && (cCode === agCode || cVend === agCode || cVend.startsWith(agCode + ':') || cVend.startsWith(agCode + ' '))) return true
          if (!hasDistinctSelectedAgency && sCode && (cCode === sCode || cVend === sCode || cVend.startsWith(sCode + ':') || cVend.startsWith(sCode + ' '))) return true
          return false
        })
      } else {
        const searchTarget = agName ? `${agCode}:${agName}` : agCode || sCode
        matchedRaw = clients.filter((c) => isClientInAgency(c, searchTarget))
      }

      const result = matchedRaw.map((c) => mapRawClientToPosClient(c, agencyId || agCode))

      // Always keep quick/truck client (c-999 or #clients divers) available for sellers
      const quickClient = FALLBACK_CLIENTS.find((fc) => fc.code === '999')
      if (quickClient && !result.some((c) => c.code === '999')) {
        result.unshift({
          ...quickClient,
          agency_id: agencyId || agCode,
        })
      }

      return attachRealWeeklyVisitRates(result, sCode)
    }
  } catch (err) {
    console.error('Error fetching isolated clients by agency/seller:', err)
  }

  return attachRealWeeklyVisitRates(FALLBACK_CLIENTS, sellerCode)
}

export async function searchClients(query: string, agencyId?: string, sellerCode?: string) {
  const allForSeller = await getClientsByAgency(agencyId, sellerCode)
  const q = (query || '').toLowerCase().trim()
  if (!q) return allForSeller

  return allForSeller.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      (c.phone && c.phone.includes(q)) ||
      (c.address && c.address.toLowerCase().includes(q))
  )
}

const FALLBACK_SECTORS: Sector[] = [
  { id: 'sec-art-n', code: 'ART.N', name: 'ART.N: Av. Hassan II', agency_id: 'default' },
  { id: 'sec-2', code: 'BACH-1', name: 'BACH: Joutiya', agency_id: 'default' },
  { id: 'sec-3', code: 'BACH-2', name: 'BACH: Poste', agency_id: 'default' },
  { id: 'sec-4', code: 'CENTRE', name: 'CENTRE: Centre-Ville', agency_id: 'default' },
]

export async function addClient(input: {
  name: string
  code: string
  phone?: string | null
  ice?: string | null
  fridge_number?: string | null
  address?: string | null
  email?: string | null
  type?: string | null
  prix_type: 'detail' | 'gros' | 'demi_gros'
  sector_id?: string | null
  qr_code?: string | null
  agency_id: string
  notes?: string | null
  visit_frequency?: string | null
  visit_days?: number[] | null
}) {
  const cleanSectorName = input.sector_id || 'ART.N: Av. Hassan II'
  const matchedSector = FALLBACK_SECTORS.find(
    (s) => s.id === input.sector_id || s.name === input.sector_id
  ) || {
    id: input.sector_id || 'sec-custom',
    code: cleanSectorName.split(':')[0] || 'SEC',
    name: cleanSectorName,
    agency_id: input.agency_id,
  }

  const fallbackClient: Client = {
    id: `c-${Date.now()}`,
    agency_id: input.agency_id || '11111111-0000-0000-0000-000000000105',
    sector_id: cleanSectorName,
    code: input.code || String(Math.floor(1000 + Math.random() * 9000)),
    name: input.name,
    phone: input.phone || '0000',
    ice: input.ice || null,
    fridge_number: input.fridge_number || null,
    address: input.address || null,
    balance: 0,
    prix_type: input.prix_type === 'gros' ? 'gros' : 'detail',
    notes: input.notes || input.type || input.address || null,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    visit_frequency: input.visit_frequency || 'THREE_DAYS_MWF',
    visit_days: input.visit_days || [1, 3, 5],
    sector: matchedSector,
  }

  FALLBACK_CLIENTS.unshift(fallbackClient)

  // Persist directly into shared clients database and vendor affectation map (cloud Vercel Blob + local)
  try {
    const nowIso = new Date().toISOString()
    const newRecord = {
      id: fallbackClient.id,
      code: fallbackClient.code,
      nom: fallbackClient.name,
      tel: fallbackClient.phone,
      adresse: fallbackClient.address,
      ice: fallbackClient.ice,
      fridge_number: fallbackClient.fridge_number,
      email: input.email || '',
      prixType: fallbackClient.prix_type === 'gros' ? 'GROS' : 'BOUTIQUE',
      secteur: cleanSectorName,
      vendeur: input.agency_id,
      agence: input.agency_id,
      solde: 0,
      soldeActuel: 0,
      balance: 0,
      soldeCasiers: 0,
      casiers_balance: 0,
      selected: true,
      active: true,
      statutMagasin: 'ACTIF',
      dateCreation: new Date().toLocaleDateString('fr-FR'),
      updated_at: nowIso,
    }

    await mutateSharedClients((list) => [
      newRecord,
      ...list.filter((c) => String(c.id) !== String(newRecord.id)),
    ])

    const affSharedPath = getSharedFilePath('shared-affectations.json')
    const affCandidates = getCandidateFilePaths('shared-affectations.json')
    await updateJsonAtomically<Record<string, Record<string, boolean>>>(
      affSharedPath,
      {},
      async (current) => {
        const affMap =
          current && Object.keys(current).length > 0
            ? { ...current }
            : { ...(await readJsonSafely<Record<string, Record<string, boolean>>>(affCandidates, {})) }
        const cleanAg = String(input.agency_id).replace(/^dafouane\./i, '').trim()
        const codeOnly = cleanAg.includes(':') ? cleanAg.split(':')[0].trim() : cleanAg
        affMap[cleanAg] = { ...(affMap[cleanAg] || {}), [fallbackClient.id]: true }
        if (codeOnly) {
          affMap[codeOnly] = { ...(affMap[codeOnly] || {}), [fallbackClient.id]: true }
        }
        for (const k of Object.keys(affMap)) {
          const kCode = k.includes(':') ? k.split(':')[0].trim() : k.trim()
          if (kCode === codeOnly || k === cleanAg) {
            affMap[k] = { ...(affMap[k] || {}), [fallbackClient.id]: true }
          }
        }
        return affMap
      }
    )
  } catch {}

  // Persist client to Supabase via RPC (handles ext_id, code, non-UUID seller/agency refs, and all POS columns)
  try {
    const cleanVendeur = String(input.agency_id || '').split(':')[0]?.trim() || null
    const dbClientId = await posSyncClientToSupabase({
      ext_id: fallbackClient.id,
      code: fallbackClient.code,
      name: input.name,
      phone: input.phone || null,
      ice: input.ice || null,
      fridge_number: input.fridge_number || null,
      address: input.address || null,
      email: input.email || null,
      prix_type: input.prix_type,
      type: input.type || null,
      qr_code: input.qr_code || null,
      sector: cleanSectorName,
      notes: input.notes || input.type || input.address || null,
      visit_frequency: input.visit_frequency || 'THREE_DAYS_MWF',
      visit_days: input.visit_days || [1, 3, 5],
      balance: 0,
      is_active: true,
      shop_status: 'ACTIF',
      vendeur_code: cleanVendeur,
      agency_code: cleanVendeur,
      commerciale: input.agency_id || null,
    })

    if (dbClientId) {
      revalidatePath('/clients')
      revalidatePath('/clients/new')
      revalidatePath('/sales')
      revalidatePath('/sales/new')
      return { ...fallbackClient, id: dbClientId }
    }
  } catch (err) {
    console.error('Error creating client in Supabase, using local fallback:', err)
  }

  return fallbackClient
}

export async function updateClient(input: {
  clientId: string
  qr_code?: string | null
  name?: string
  phone?: string | null
  ice?: string | null
  fridge_number?: string | null
  address?: string | null
  latitude?: number | null
  longitude?: number | null
  notes?: string | null
  prix_type?: 'detail' | 'gros' | 'demi_gros'
  sector_id?: string | null
  visit_frequency?: string | null
  visit_days?: number[] | null
}) {
  const nowIso = new Date().toISOString()

  // Extract fridge number (EVR/UGUR prefix, case-insensitive) from client name if not explicitly provided
  let resolvedName = input.name
  let resolvedFridgeNumber = input.fridge_number
  if (input.name !== undefined && (input.fridge_number === undefined || input.fridge_number === null || input.fridge_number === '')) {
    const fridgeMatch = String(input.name).match(/(evr|ugur)[A-Za-z0-9]+/i)
    if (fridgeMatch) {
      resolvedFridgeNumber = fridgeMatch[0]
      resolvedName = String(input.name).replace(/(evr|ugur)[A-Za-z0-9]+/gi, '').trim()
    }
  }

  // Update fallback clients
  const target = FALLBACK_CLIENTS.find((c) => c.id === input.clientId || c.code === input.clientId)
  if (target) {
    if (input.qr_code !== undefined) target.qr_code = input.qr_code
    if (resolvedName !== undefined) target.name = resolvedName
    if (input.phone !== undefined) target.phone = input.phone
    if (input.ice !== undefined) target.ice = input.ice
    if (resolvedFridgeNumber !== undefined) target.fridge_number = resolvedFridgeNumber
    if (input.address !== undefined) target.address = input.address
    if (input.latitude !== undefined) target.latitude = input.latitude
    if (input.longitude !== undefined) target.longitude = input.longitude
    if (input.notes !== undefined) target.notes = input.notes
    if (input.prix_type !== undefined) target.prix_type = input.prix_type
    if (input.sector_id !== undefined) target.sector_id = input.sector_id
    if (input.visit_frequency !== undefined) target.visit_frequency = input.visit_frequency
    if (input.visit_days !== undefined) target.visit_days = input.visit_days
    target.updated_at = nowIso
  }

  // Update shared clients data
  try {
    await mutateSharedClients((list) => {
      return list.map((c) => {
        const idMatch = String(c.id) === String(input.clientId) || String(c.code) === String(input.clientId)
        if (!idMatch) return c
        const updated: Record<string, any> = { ...c, updated_at: nowIso }
        if (input.qr_code !== undefined) updated.qr_code = input.qr_code
        if (resolvedName !== undefined) updated.nom = resolvedName
        if (input.phone !== undefined) updated.tel = input.phone
        if (input.ice !== undefined) updated.ice = input.ice
        if (resolvedFridgeNumber !== undefined) updated.fridge_number = resolvedFridgeNumber
        if (input.address !== undefined) updated.adresse = input.address
        if (input.latitude !== undefined) updated.latitude = input.latitude
        if (input.longitude !== undefined) updated.longitude = input.longitude
        if (input.notes !== undefined) updated.notes = input.notes
        if (input.prix_type !== undefined) updated.prixType = input.prix_type === 'gros' ? 'GROS' : 'BOUTIQUE'
        if (input.sector_id !== undefined) updated.secteur = input.sector_id
        if (input.visit_frequency !== undefined) updated.visit_frequency = input.visit_frequency
        if (input.visit_days !== undefined) updated.visit_days = input.visit_days
        return updated
      })
    })
  } catch {}

  // Update Supabase with full client profile (including GPS, visit schedule, QR, notes, sector)
  try {
    await posSyncClientToSupabase({
      ext_id: input.clientId,
      code: target?.code || (/^\d+$/.test(String(input.clientId)) ? String(input.clientId) : undefined),
      qr_code: input.qr_code,
      name: resolvedName,
      phone: input.phone,
      ice: input.ice,
      fridge_number: resolvedFridgeNumber,
      address: input.address,
      latitude: input.latitude,
      longitude: input.longitude,
      notes: input.notes,
      prix_type: input.prix_type,
      sector: input.sector_id,
      visit_frequency: input.visit_frequency,
      visit_days: input.visit_days,
    })
  } catch (err) {
    console.error('Error updating client in Supabase (non-blocking):', err)
  }

  revalidatePath('/clients')
  revalidatePath('/clients/new')
  revalidatePath('/sales')
  revalidatePath('/sales/new')
  return { success: true }
}

/**
 * ØªØ³Ø¬ÙŠÙ„ Ø²ÙŠØ§Ø±Ø© Ù…ÙŠØ¯Ø§Ù†ÙŠØ© Ù„Ø²Ø¨ÙˆÙ† (Ø¨ÙŠØ¹ Ø£Ùˆ Ø¨Ø¯ÙˆÙ† Ø¨ÙŠØ¹)
 * ÙˆØªØ­Ø¯ÙŠØ« ØªØ§Ø±ÙŠØ® Ø§Ù„Ø²ÙŠØ§Ø±Ø© Ø§Ù„ÙÙˆØ±ÙŠ Ù„ÙŠØ¸Ù‡Ø± Ø¨Ø§Ù„Ù„ÙˆÙ† Ø§Ù„Ø£Ø®Ø¶Ø±
 */
export async function recordClientVisit(input: {
  clientId: string
  sellerId?: string | null
  agencyId?: string | null
  outcome: 'SALE' | 'NO_SALE'
  reasonAr?: string | null
  saleId?: string | null
  gpsLat?: number | null
  gpsLng?: number | null
}) {
  const nowIso = new Date().toISOString()

  // 1. ØªØ­Ø¯ÙŠØ« Ø§Ù„Ø°Ø§ÙƒØ±Ø© Ø§Ù„Ù…Ø­Ù„ÙŠØ© Ø£ÙˆÙ„Ø§Ù‹
  const target = FALLBACK_CLIENTS.find((c) => c.id === input.clientId || c.code === input.clientId)
  if (target) {
    target.last_visit_at = nowIso
    target.last_visit_outcome = input.outcome
    if (input.outcome === 'SALE') {
      target.shop_status = 'ACTIF'
      target.is_active = true
      target.closed_at = null
      target.closed_reason = null
    } else if (input.outcome === 'NO_SALE') {
      target.closed_at = target.closed_at || nowIso
      if (input.reasonAr) target.closed_reason = input.reasonAr
    }
    if (input.reasonAr) {
      target.notes = input.reasonAr
    }
    if (input.gpsLat && input.gpsLng && (!target.latitude || !target.longitude)) {
      target.latitude = input.gpsLat
      target.longitude = input.gpsLng
    }
  }

  // 2. ØªØ­Ø¯ÙŠØ« Ø§Ù„Ù…Ù„ÙØ§Øª Ø§Ù„Ù…Ø´ØªØ±ÙƒØ© (Ø³Ø­Ø§Ø¨ÙŠØ§Ù‹ ÙˆÙ…Ø­Ù„ÙŠØ§Ù‹)
  try {
    await mutateSharedClients((list) => {
      const idx = list.findIndex(
        (c) => String(c.id) === String(input.clientId) || String(c.code) === String(input.clientId)
      )
      if (idx >= 0) {
        const cur = list[idx]
        list[idx] = {
          ...cur,
          last_visit_at: nowIso,
          last_visit_outcome: input.outcome,
          dernierVisite: nowIso.split('T')[0],
          ...(input.outcome === 'SALE'
            ? {
                shop_status: 'ACTIF',
                is_active: true,
                closed_at: null,
                closed_reason: null,
              }
            : {
                closed_at: cur.closed_at || nowIso,
                closed_reason: input.reasonAr || cur.closed_reason || null,
              }),
          notes: input.reasonAr || cur.notes,
          latitude: input.gpsLat && input.gpsLng && !cur.latitude ? input.gpsLat : cur.latitude,
          longitude: input.gpsLat && input.gpsLng && !cur.longitude ? input.gpsLng : cur.longitude,
          updated_at: nowIso,
        }
      }
      return list
    })
  } catch {}

  try {
    const { resolvePosSellerContext } = await import('@/lib/shared-truck-store')
    const sellerCtx = await resolvePosSellerContext(input.sellerId || undefined)
    await posSyncVisitToSupabase({
      client_id: input.clientId,
      client_code: target?.code || null,
      client_name: target?.name || null,
      seller_code: sellerCtx.sellerCode,
      secteur: target?.sector?.name || null,
      outcome: input.outcome,
      reason_ar: input.reasonAr || null,
      gps_lat: input.gpsLat || null,
      gps_lng: input.gpsLng || null,
      visited_at: nowIso,
    })
  } catch (err) {
    console.error('Error saving visit to database:', err)
  }

  revalidatePath('/clients')
  revalidatePath('/sales/new')
  return { success: true, visitedAt: nowIso }
}

export async function updateClientGpsLocation(input: {
  clientId: string
  latitude: number
  longitude: number
}): Promise<{ success: boolean; latitude: number; longitude: number }> {
  const nowIso = new Date().toISOString()

  const target = FALLBACK_CLIENTS.find((c) => c.id === input.clientId || c.code === input.clientId)
  if (target) {
    target.latitude = input.latitude
    target.longitude = input.longitude
    target.updated_at = nowIso
  }

  try {
    await mutateSharedClients((list) => {
      const idx = list.findIndex(
        (c) => String(c.id) === String(input.clientId) || String(c.code) === String(input.clientId)
      )
      if (idx >= 0) {
        list[idx] = {
          ...list[idx],
          latitude: input.latitude,
          longitude: input.longitude,
          updated_at: nowIso,
        }
      }
      return list
    })
  } catch {}

  try {
    await posSyncClientToSupabase({
      ext_id: input.clientId,
      code: target?.code || null,
      name: target?.name || null,
      latitude: input.latitude,
      longitude: input.longitude,
    })
  } catch (err) {
    console.error('Error updating client GPS in database:', err)
  }

  revalidatePath('/clients')
  revalidatePath('/sales/new')
  return { success: true, latitude: input.latitude, longitude: input.longitude }
}

export async function updateClientVisitSchedule(input: {
  clientId: string
  visitFrequency: string
  visitDays: number[]
}) {
  const target = FALLBACK_CLIENTS.find((c) => c.id === input.clientId || c.code === input.clientId)
  if (target) {
    target.visit_frequency = input.visitFrequency
    target.visit_days = input.visitDays
  }

  try {
    const nowIso = new Date().toISOString()
    await mutateSharedClients((list) => {
      const idx = list.findIndex(
        (c) => String(c.id) === String(input.clientId) || String(c.code) === String(input.clientId)
      )
      if (idx >= 0) {
        list[idx] = {
          ...list[idx],
          visit_frequency: input.visitFrequency,
          visit_days: input.visitDays,
          tourneeJours: {
            dimanche: input.visitDays.includes(0),
            lundi: input.visitDays.includes(1),
            mardi: input.visitDays.includes(2),
            mercredi: input.visitDays.includes(3),
            jeudi: input.visitDays.includes(4),
            vendredi: input.visitDays.includes(5),
            samedi: input.visitDays.includes(6),
          },
          updated_at: nowIso,
        }
      }
      return list
    })
  } catch {}

  try {
    await posSyncClientToSupabase({
      ext_id: input.clientId,
      code: target?.code || null,
      name: target?.name || null,
      visit_frequency: input.visitFrequency,
      visit_days: input.visitDays,
    })
  } catch {}

  revalidatePath('/clients')
  revalidatePath('/sales/new')
  return { success: true }
}

/**
 * Mise Ã  jour explicite du statut du magasin client (ACTIF vs FERME / Ù…Ø­Ù„ Ù…ØºÙ„Ù‚ Ù†Ù‡Ø§Ø¦ÙŠØ§Ù‹)
 * Ø§Ù„Ù…Ø²Ø§Ù…Ù†Ø© Ø§Ù„ÙÙˆØ±ÙŠØ© Ù…Ø¹ Ù…Ù„ÙØ§Øª Desktop Ùˆ Supabase
 */
export async function updateClientShopStatus(input: {
  clientId: string
  shopStatus: 'ACTIF' | 'FERME'
  reason?: string | null
}): Promise<{ success: boolean; shopStatus: 'ACTIF' | 'FERME'; updatedAt: string }> {
  const nowIso = new Date().toISOString()
  const isClosed = input.shopStatus === 'FERME'
  const dateFr = new Date().toLocaleDateString('fr-FR')

  const target = FALLBACK_CLIENTS.find((c) => c.id === input.clientId || c.code === input.clientId)
  if (target) {
    target.shop_status = input.shopStatus
    target.is_active = !isClosed
    target.closed_reason = isClosed ? (input.reason || 'Magasin fermÃ© dÃ©finitivement') : null
    target.closed_at = isClosed ? dateFr : null
    target.updated_at = nowIso
  }

  try {
    await mutateSharedClients((list) => {
      const idx = list.findIndex(
        (c) => String(c.id) === String(input.clientId) || String(c.code) === String(input.clientId)
      )
      if (idx >= 0) {
        list[idx] = {
          ...list[idx],
          statutMagasin: input.shopStatus,
          shop_status: input.shopStatus,
          active: !isClosed,
          is_active: !isClosed,
          motifFermeture: isClosed ? (input.reason || 'Magasin fermÃ© dÃ©finitivement') : '',
          closed_reason: isClosed ? (input.reason || 'Magasin fermÃ© dÃ©finitivement') : null,
          dateFermeture: isClosed ? dateFr : '',
          closed_at: isClosed ? nowIso : null,
          updated_at: nowIso,
        }
      }
      return list
    })
  } catch {}

  try {
    await posSyncClientToSupabase({
      ext_id: input.clientId,
      code: target?.code || null,
      name: target?.name || null,
      is_active: !isClosed,
      shop_status: input.shopStatus,
      closed_reason: isClosed ? (input.reason || 'Magasin fermÃ© dÃ©finitivement') : null,
      closed_at: isClosed ? nowIso : null,
    })
  } catch (err) {
    console.error('Error updating client shop status in database:', err)
  }

  revalidatePath('/clients')
  revalidatePath('/sales/new')
  revalidatePath('/sales/pre-orders')
  return { success: true, shopStatus: input.shopStatus, updatedAt: nowIso }
}

async function getSharedSectorsData(): Promise<{
  allSectors: Sector[]
  vendorSectors: Record<string, Sector[]>
  userAffectations: Record<string, { jour: string; secteur: string }[]>
}> {
  const candidates = getCandidateFilePaths('shared-sectors.json')
  return readJsonSafely(candidates, {
    allSectors: FALLBACK_SECTORS,
    vendorSectors: {},
    userAffectations: {},
  })
}

export async function getSectors(agencyId?: string, sellerCode?: string): Promise<Sector[]> {
  try {
    const { agCode, agName, sCode } = resolveAgencyAndSeller(agencyId, sellerCode)
    const sharedData = await getSharedSectorsData()

    const candidateKeys = [
      agCode,
      agName ? `${agCode}:${agName}` : '',
      agName ? `${agCode}: ${agName}` : '',
      sCode,
      sCode.padStart(3, '0'),
      sCode.replace(/^0+/, ''),
      agCode.padStart(3, '0'),
      agCode.replace(/^0+/, ''),
    ].filter(Boolean)

    // 1. Check custom affectations from Desktop (Affectation Utilisateurs/Secteurs)
    for (const k of candidateKeys) {
      const userAff = sharedData.userAffectations?.[k]
      if (Array.isArray(userAff) && userAff.length > 0) {
        const distinctNames = Array.from(new Set(userAff.map((r) => r.secteur).filter(Boolean)))
        if (distinctNames.length > 0) {
          return distinctNames
            .map((name) => {
              const found = sharedData.allSectors.find((s) => s.name === name)
              return (
                found || {
                  id: `sec-${name}`,
                  code: name.split(':')[0] || 'SEC',
                  name,
                  agency_id: agencyId || agCode,
                }
              )
            })
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
        }
      }
    }

    // 2. Check vendor sectors (from portfolio of clients)
    for (const k of candidateKeys) {
      const vSectors = sharedData.vendorSectors?.[k]
      if (Array.isArray(vSectors) && vSectors.length > 0) {
        return [...vSectors].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
      }
    }

    // 3. Admin or fallback: return all sectors
    if (sCode.toLowerCase() === 'admin' || agCode.toLowerCase() === 'admin' || !agCode) {
      if (sharedData.allSectors && sharedData.allSectors.length > 0) {
        return [...sharedData.allSectors].sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
        )
      }
    }
  } catch (err) {
    console.error('Error fetching sectors for agency/seller:', err)
  }

  return [...FALLBACK_SECTORS].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  )
}

export async function getClientById(id: string) {
  try {
    const { clients } = await getSharedClientsAndAffectations()
    if (clients && clients.length > 0) {
      const found = clients.find((c) => String(c.id) === String(id) || String(c.code) === String(id))
      if (found) {
        return mapRawClientToPosClient(found, found.agence || found.vendeur || '')
      }
    }
  } catch {}

  const localMatch = FALLBACK_CLIENTS.find((c) => c.id === id || c.code === id)
  if (localMatch) return localMatch

  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('clients')
      .select('*, sector:sectors!sector_id(id, code, name)')
      .eq('id', id)
      .single()

    if (!error && data) {
      return data as Client
    }
  } catch (err) {
    console.error('Error fetching client by id:', err)
  }

  return null
}

export async function recordSellerEncaissement(input: {
  clientId: string
  clientCode?: string
  amount: number
  paymentMethod: 'ESPECE' | 'CHEQ/EFF'
  checkNumber?: string | null
  notes?: string | null
  sellerCode?: string | null
}): Promise<{
  success: boolean
  receiptNumber: string
  previousBalance: number
  paidAmount: number
  newBalance: number
  timestamp: string
}> {
  const nowIso = new Date().toISOString()
  const paid = Math.max(0, Number(input.amount) || 0)
  const { appendSharedPosOperation, normalizePosSellerCode, resolvePosSellerContext } = await import('@/lib/shared-truck-store')
  const sellerCtx = await resolvePosSellerContext(undefined, input.sellerCode || undefined)
  const resolvedSellerCode = normalizePosSellerCode(input.sellerCode || sellerCtx.sellerCode || '105')
  const receiptNumber = `REC-${resolvedSellerCode}-${String(Date.now()).slice(-6)}`
  let previousBalance = 0
  let newBalance = 0

  // 1. Update in-memory fallback
  const target = FALLBACK_CLIENTS.find(
    (c) => c.id === input.clientId || c.code === input.clientId || (input.clientCode && c.code === input.clientCode)
  )
  if (target) {
    previousBalance = Number(target.balance) || 0
    newBalance = Math.max(0, Math.round((previousBalance - paid) * 100) / 100)
    target.balance = newBalance
    target.updated_at = nowIso
  }

  let clientName = target?.name || 'Client'

  // 2. Update shared JSON files atomically (Vercel Blob + local)
  try {
    await mutateSharedClients((list) => {
      const idx = list.findIndex(
        (c) =>
          String(c.id) === String(input.clientId) ||
          String(c.code) === String(input.clientId) ||
          (input.clientCode && String(c.code) === String(input.clientCode))
      )
      if (idx >= 0) {
        const cur = list[idx]
        const curBal = Number(cur.soldeActuel ?? cur.solde ?? cur.balance ?? 0) || 0
        previousBalance = curBal
        newBalance = Math.max(0, Math.round((curBal - paid) * 100) / 100)
        clientName = String(cur.nom || cur.name || clientName)
        list[idx] = {
          ...cur,
          balance: newBalance,
          solde: newBalance,
          soldeActuel: newBalance,
          updated_at: nowIso,
        }
      }
      return list
    })
  } catch {}

  // 3. Persist payment, client balance & financial movement to Supabase via RPC
  try {
    await posSyncPaymentToSupabase({
      id: receiptNumber,
      receipt_number: receiptNumber,
      client_id: input.clientId,
      client_code: input.clientCode || target?.code || input.clientId,
      client_name: clientName,
      seller_code: resolvedSellerCode,
      amount: paid,
      previous_balance: previousBalance,
      new_balance: newBalance,
      payment_method: input.paymentMethod,
      check_number: input.checkNumber || null,
      description: `${input.notes || `Recouvrement ${receiptNumber}`} [${input.paymentMethod}${input.checkNumber ? ` / CHQ ${input.checkNumber}` : ''}]`,
      created_at: nowIso,
    })
  } catch {}

  try {
    await appendSharedPosOperation({
      id: receiptNumber,
      opType: 'QUITTANCE',
      sellerCode: resolvedSellerCode,
      clientCode: input.clientCode || input.clientId,
      clientName,
      category: input.paymentMethod,
      label: input.notes || `Recouvrement ${receiptNumber} (${input.paymentMethod})`,
      amount: paid,
      date: nowIso.slice(0, 10),
      createdAt: nowIso,
      status: 'approved',
      payload: {
        paymentMethod: input.paymentMethod,
        checkNumber: input.checkNumber || null,
        previousBalance,
        newBalance,
      },
    })
  } catch {}

  revalidatePath('/clients')
  revalidatePath('/caisse')
  revalidatePath('/caisse/collection')
  revalidatePath('/summary')

  return {
    success: true,
    receiptNumber,
    previousBalance,
    paidAmount: paid,
    newBalance,
    timestamp: nowIso,
  }
}

export async function updateClientBalance(clientId: string, amount: number) {
  const supabase = await createClient()

  const { data: client, error: fetchError } = await supabase
    .from('clients')
    .select('balance')
    .eq('id', clientId)
    .single()

  if (fetchError || !client) {
    throw new Error('Client introuvable')
  }

  const { error: updateError } = await supabase
    .from('clients')
    .update({ balance: client.balance + amount })
    .eq('id', clientId)

  if (updateError) {
    throw new Error(updateError.message)
  }

  revalidatePath('/clients')

  return { success: true }
}

export async function getClientsForSelect(agencyId?: string, sellerCode?: string) {
  try {
    const clients = await getClientsByAgency(agencyId, sellerCode)
    if (clients && clients.length > 0) {
      return clients.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        phone: c.phone,
        ice: c.ice,
      }))
    }
  } catch (err) {
    console.error('Error in getClientsForSelect:', err)
  }

  return FALLBACK_CLIENTS.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    phone: c.phone,
    ice: c.ice,
  }))
}

const SEED_SELLERS: Record<
  string,
  {
    id: string
    full_name: string
    agency_id: string
    agency_code: string
    agency_name: string
  }
> = {
  '027': {
    id: '11111111-1111-1111-1111-111111111027',
    full_name: 'ABDELAILAH BOUKATCHA',
    agency_id: '11111111-0000-0000-0000-000000000027',
    agency_code: '027',
    agency_name: 'ABDELAILAH BOUKATCHA',
  },
  '041': {
    id: '11111111-1111-1111-1111-111111111041',
    full_name: 'KAMAL FAYAD',
    agency_id: '11111111-0000-0000-0000-000000000041',
    agency_code: '041',
    agency_name: 'KAMAL FAYAD',
  },
  '082': {
    id: '11111111-1111-1111-1111-111111111082',
    full_name: 'DAFOUNE ISSAM',
    agency_id: '11111111-0000-0000-0000-000000000082',
    agency_code: '082',
    agency_name: 'DAFOUNE ISSAM',
  },
  '105': {
    id: '11111111-1111-1111-1111-111111111105',
    full_name: 'SAID KENCHOUR',
    agency_id: '11111111-0000-0000-0000-000000000105',
    agency_code: '105',
    agency_name: 'SAID KENCHOUR',
  },
  '110': {
    id: '11111111-1111-1111-1111-111111111110',
    full_name: 'EL KHERCHI MOHAMED',
    agency_id: '11111111-0000-0000-0000-000000000110',
    agency_code: '110',
    agency_name: 'EL KHERCHI MOHAMED',
  },
  '115': {
    id: '11111111-1111-1111-1111-111111111115',
    full_name: 'ZIDAN MOHAMED',
    agency_id: '11111111-0000-0000-0000-000000000115',
    agency_code: '115',
    agency_name: 'ZIDAN MOHAMED',
  },
  '117': {
    id: '11111111-1111-1111-1111-111111111117',
    full_name: 'DEHBI MAHAMED',
    agency_id: '11111111-0000-0000-0000-000000000117',
    agency_code: '117',
    agency_name: 'DEHBI MAHAMED',
  },
  '174': {
    id: '11111111-1111-1111-1111-111111111174',
    full_name: 'MOUTIA MOHAMED',
    agency_id: '11111111-0000-0000-0000-000000000174',
    agency_code: '174',
    agency_name: 'MOUTIA MOHAMED',
  },
  '235': {
    id: '11111111-1111-1111-1111-111111111235',
    full_name: 'BACHAOU MOHAMED',
    agency_id: '11111111-0000-0000-0000-000000000235',
    agency_code: '235',
    agency_name: 'BACHAOU MOHAMED',
  },
  '262': {
    id: '11111111-1111-1111-1111-111111111262',
    full_name: 'ALI IDAHRI',
    agency_id: '11111111-0000-0000-0000-000000000262',
    agency_code: '262',
    agency_name: 'ALI IDAHRI',
  },
  '088': {
    id: '11111111-1111-1111-1111-111111111088',
    full_name: 'UTILISATEUR 088',
    agency_id: '11111111-0000-0000-0000-000000000088',
    agency_code: '088',
    agency_name: 'UTILISATEUR 088',
  },
  '88': {
    id: '11111111-1111-1111-1111-111111111088',
    full_name: 'UTILISATEUR 088',
    agency_id: '11111111-0000-0000-0000-000000000088',
    agency_code: '088',
    agency_name: 'UTILISATEUR 088',
  },
  '198': {
    id: '11111111-1111-1111-1111-111111111198',
    full_name: 'BERKANI ISSAM',
    agency_id: '11111111-0000-0000-0000-000000000198',
    agency_code: '198',
    agency_name: 'BERKANI ISSAM',
  },
  '256': {
    id: '11111111-1111-1111-1111-111111111256',
    full_name: 'AGHDOUM MOHAMED AMINE',
    agency_id: '11111111-0000-0000-0000-000000000256',
    agency_code: '256',
    agency_name: 'AGHDOUM MOHAMED AMINE',
  },
  '267': {
    id: '11111111-1111-1111-1111-111111111267',
    full_name: 'AGHDOUBE MOHAMED',
    agency_id: '11111111-0000-0000-0000-000000000267',
    agency_code: '267',
    agency_name: 'AGHDOUBE MOHAMED',
  },
  '282': {
    id: '11111111-1111-1111-1111-111111111282',
    full_name: 'MOHAMED ACHTATOU',
    agency_id: '11111111-0000-0000-0000-000000000282',
    agency_code: '282',
    agency_name: 'MOHAMED ACHTATOU',
  },
  '309': {
    id: '11111111-1111-1111-1111-111111111309',
    full_name: 'FATH ABDELKADER',
    agency_id: '11111111-0000-0000-0000-000000000309',
    agency_code: '309',
    agency_name: 'FATH ABDELKADER',
  },
  '315': {
    id: '11111111-1111-1111-1111-111111111315',
    full_name: 'RACHID EL GOUMRI',
    agency_id: '11111111-0000-0000-0000-000000000315',
    agency_code: '315',
    agency_name: 'RACHID EL GOUMRI',
  },
}

export async function authenticateSeller(
  sellerCode: string,
  password: string,
  selectedAgency?: { id: string; code: string; name: string } | null
): Promise<{
  seller: { id: string; full_name: string; seller_code: string; agency_id: string }
  agency: { id: string; code: string; name: string }
} | null> {
  const result = await authenticateSellerInternal(sellerCode, password)
  if (!result) return null

  if (selectedAgency?.code) {
    const cleanUser = result.seller.seller_code || sellerCode
    const isAdmin = cleanUser.trim().toLowerCase() === 'admin'
    const authList = await getAuthorizedAgenciesForUser(cleanUser)
    const wantedCode = selectedAgency.code.trim().toLowerCase()
    const matchedAuth = authList.find((a) => a.code.toLowerCase() === wantedCode)

    if (!isAdmin && authList.length > 0 && !matchedAuth) {
      return null
    }

    const resolvedAgency = matchedAuth || {
      id: selectedAgency.id || selectedAgency.code,
      code: selectedAgency.code.trim(),
      name: selectedAgency.name.trim() || selectedAgency.code.trim(),
    }
    result.agency = resolvedAgency
    result.seller.agency_id = resolvedAgency.id
  }

  await setSellerSessionCookie({
    seller: {
      id: result.seller.id,
      full_name: result.seller.full_name,
      seller_code: result.seller.seller_code,
      agency_id: result.seller.agency_id,
    },
    agency: result.agency,
  })
  return result
}

async function authenticateSellerInternal(
  sellerCode: string,
  password: string
): Promise<{
  seller: { id: string; full_name: string; seller_code: string; agency_id: string }
  agency: { id: string; code: string; name: string }
} | null> {
  const cleanCode = (sellerCode || '').trim().replace(/^dafouane\./i, '')
  const trimmedPass = (password || '').trim()

  if (!cleanCode || !trimmedPass) {
    return null
  }

  const paddedKey = /^\d+$/.test(cleanCode) ? cleanCode.replace(/^0+/, '').padStart(3, '0') : cleanCode
  const strippedKey = /^\d+$/.test(cleanCode) ? cleanCode.replace(/^0+/, '') : cleanCode
  const seed =
    SEED_SELLERS[cleanCode] ||
    SEED_SELLERS[paddedKey] ||
    SEED_SELLERS[strippedKey] ||
    (cleanCode.toLowerCase() === 'admin'
      ? {
          id: '00000000-0000-0000-0000-000000000001',
          full_name: 'Administrateur',
          agency_id: '11111111-0000-0000-0000-000000000105',
          agency_code: '105',
          agency_name: 'Central Danone *Depositaire Rif *',
        }
      : null)

  // 1. Priority 1: Shared user credentials store (Desktop -> Vercel Private Blob / shared-user-credentials.json)
  try {
    const credCheck = await verifyStoredUserLogin(cleanCode, trimmedPass)
    if (credCheck.status === 'inactive' || credCheck.status === 'invalid_password') {
      return null
    }
    if (credCheck.status === 'verified' && credCheck.record) {
      const rec = credCheck.record
      const authAgencies = await getAuthorizedAgenciesForUser(rec.sellerCode || rec.username || cleanCode)
      const firstAg = authAgencies[0]
      let agency: { id: string; code: string; name: string }
      if (firstAg) {
        agency = firstAg
      } else if (seed) {
        agency = {
          id: seed.agency_id,
          code: seed.agency_code,
          name: seed.agency_name,
        }
      } else if (rec.defaultAgency) {
        const rawDef = rec.defaultAgency.trim()
        const defCode = rawDef.includes(':') ? rawDef.split(':')[0]?.trim() || rawDef : rawDef
        const defName = rawDef.includes(':') ? rawDef.split(':').slice(1).join(':').trim() : rawDef
        const fbAg = FALLBACK_AGENCIES.find((a) => a.code.toLowerCase() === defCode.toLowerCase())
        agency = fbAg || { id: defCode, code: defCode, name: defName || rawDef }
      } else {
        const fbAg = FALLBACK_AGENCIES.find((a) => a.code.toLowerCase() === cleanCode.toLowerCase())
        agency = fbAg || FALLBACK_AGENCIES[0]
      }

      const resolvedSellerCode = rec.sellerCode || rec.username || cleanCode
      return {
        seller: {
          id: seed?.id || `usr-${rec.username}`,
          full_name: rec.fullName || seed?.full_name || cleanCode,
          seller_code: resolvedSellerCode,
          agency_id: agency.id,
        },
        agency,
      }
    }
  } catch (err) {
    console.warn('Shared credentials check skipped:', err)
  }

  // 2. Priority 2: Try Supabase sellers table safely with timeout (offline / network failure never crashes)
  try {
    const supabase = await createClient()

    const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
      setTimeout(() => resolve({ data: null, error: new Error('timeout') }), 1200)
    )

    const sellerPromise = supabase
      .from('sellers')
      .select('id, full_name, seller_code, password_hash, agency:agencies!agency_id(id, code, name)')
      .eq('seller_code', cleanCode)
      .eq('is_active', true)
      .maybeSingle()

    const { data: sellerData, error: sellerErr } = await Promise.race([sellerPromise, timeoutPromise])

    if (!sellerErr && sellerData) {
      const row = sellerData as Record<string, unknown>
      const rowHash = row.password_hash ? String(row.password_hash) : ''
      if (rowHash && !verifyUserPassword(trimmedPass, rowHash)) {
        return null
      }
      if (!rowHash || verifyUserPassword(trimmedPass, rowHash)) {
        const agency = Array.isArray(row.agency) ? row.agency[0] : row.agency
        return {
          seller: {
            id: String(row.id),
            full_name: String(row.full_name),
            seller_code: String(row.seller_code),
            agency_id: String((agency as Record<string, unknown>)?.id || ''),
          },
          agency: {
            id: String((agency as Record<string, unknown>)?.id || ''),
            code: String((agency as Record<string, unknown>)?.code || '105'),
            name: String((agency as Record<string, unknown>)?.name || ''),
          },
        }
      }
    }
  } catch (err) {
    console.warn('Supabase authentication offline/skipped:', err)
  }

  // 3. Priority 3: Legacy seed policy fallback (disabled unless ALLOW_LEGACY_SEED_PASSWORDS=true)
  const legacySeedAllowed = process.env.ALLOW_LEGACY_SEED_PASSWORDS === 'true'
  const validLegacyPasswords = legacySeedAllowed
    ? [cleanCode, `pda${cleanCode}`, '123', '1234', '123456', '0000', '1111', 'admin', 'salges']
    : []
  const seedPasswordOk = !!seed && legacySeedAllowed && validLegacyPasswords.includes(trimmedPass)

  if (seed && seedPasswordOk) {
    return {
      seller: {
        id: seed.id,
        full_name: seed.full_name,
        seller_code: cleanCode,
        agency_id: seed.agency_id,
      },
      agency: {
        id: seed.agency_id,
        code: seed.agency_code,
        name: seed.agency_name,
      },
    }
  }

  return null
}

export interface SectorScheduleInfo {
  secteur: string
  lundi: boolean
  mardi: boolean
  mercredi: boolean
  jeudi: boolean
  vendredi: boolean
  samedi: boolean
  dimanche: boolean
  isTodayActive: boolean
  activeDays: number[]
}

export async function getSellerSectorSchedule(
  sellerCode?: string,
  agencyCode?: string
): Promise<Record<string, SectorScheduleInfo>> {
  try {
    const sCode = (sellerCode || '').replace(/^dafouane\./i, '').trim()
    const agCode = (agencyCode || '').replace(/^dafouane\./i, '').trim()

    const candidateKeys = [
      agCode,
      sCode,
      sCode.padStart(3, '0'),
      sCode.replace(/^0+/, ''),
      agCode.padStart(3, '0'),
      agCode.replace(/^0+/, ''),
    ].filter(Boolean)

    const candidates = getCandidateFilePaths('shared-sectors.json')
    const sharedData = await readJsonSafely<any>(candidates, {
      allSectors: [],
      vendorSectors: {},
      userAffectations: {},
    })

    let rawList: any[] = []
    if (sharedData.userAffectations) {
      for (const k of candidateKeys) {
        if (Array.isArray(sharedData.userAffectations[k]) && sharedData.userAffectations[k].length > 0) {
          rawList = sharedData.userAffectations[k]
          break
        }
        const foundKey = Object.keys(sharedData.userAffectations).find(
          (key) => key.startsWith(k + ':') || key.startsWith(k + ' ')
        )
        if (foundKey && Array.isArray(sharedData.userAffectations[foundKey])) {
          rawList = sharedData.userAffectations[foundKey]
          break
        }
      }
    }

    if (rawList.length === 0 && sharedData.vendorSectors) {
      for (const k of candidateKeys) {
        if (Array.isArray(sharedData.vendorSectors[k]) && sharedData.vendorSectors[k].length > 0) {
          const vSectors = sharedData.vendorSectors[k]
          const daysKeys = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
          rawList = vSectors.map((sec: any, idx: number) => {
            const secName = typeof sec === 'string' ? sec : (sec.name || '')
            const assigned = daysKeys[idx % daysKeys.length]
            return {
              secteur: secName,
              lundi: assigned === 'lundi',
              mardi: assigned === 'mardi',
              mercredi: assigned === 'mercredi',
              jeudi: assigned === 'jeudi',
              vendredi: assigned === 'vendredi',
              samedi: assigned === 'samedi',
              dimanche: false,
            }
          })
          break
        }
      }
    }

    const todayDayNum = new Date().getDay() // 0: Dimanche, 1: Lundi, 2: Mardi, 3: Mercredi, 4: Jeudi, 5: Vendredi, 6: Samedi
    const result: Record<string, SectorScheduleInfo> = {}

    rawList.forEach((item) => {
      const secName = typeof item === 'string' ? item : (item.secteur || item.name || '')
      if (!secName) return

      let lundi = false
      let mardi = false
      let mercredi = false
      let jeudi = false
      let vendredi = false
      let samedi = false
      let dimanche = false

      if (typeof item.lundi === 'boolean' || typeof item.mardi === 'boolean') {
        lundi = Boolean(item.lundi)
        mardi = Boolean(item.mardi)
        mercredi = Boolean(item.mercredi)
        jeudi = Boolean(item.jeudi)
        vendredi = Boolean(item.vendredi)
        samedi = Boolean(item.samedi)
        dimanche = Boolean(item.dimanche)
      } else if (item.days && typeof item.days === 'object') {
        lundi = Boolean(item.days.lundi)
        mardi = Boolean(item.days.mardi)
        mercredi = Boolean(item.days.mercredi)
        jeudi = Boolean(item.days.jeudi)
        vendredi = Boolean(item.days.vendredi)
        samedi = Boolean(item.days.samedi)
        dimanche = Boolean(item.days.dimanche)
      } else if (item.jour) {
        const j = String(item.jour).toLowerCase().trim()
        if (j.includes('lun')) lundi = true
        if (j.includes('mar')) mardi = true
        if (j.includes('mer')) mercredi = true
        if (j.includes('jeu')) jeudi = true
        if (j.includes('ven')) vendredi = true
        if (j.includes('sam')) samedi = true
        if (j.includes('dim')) dimanche = true
      }

      const activeDays: number[] = []
      if (dimanche) activeDays.push(0)
      if (lundi) activeDays.push(1)
      if (mardi) activeDays.push(2)
      if (mercredi) activeDays.push(3)
      if (jeudi) activeDays.push(4)
      if (vendredi) activeDays.push(5)
      if (samedi) activeDays.push(6)

      const isTodayActive =
        (todayDayNum === 0 && dimanche) ||
        (todayDayNum === 1 && lundi) ||
        (todayDayNum === 2 && mardi) ||
        (todayDayNum === 3 && mercredi) ||
        (todayDayNum === 4 && jeudi) ||
        (todayDayNum === 5 && vendredi) ||
        (todayDayNum === 6 && samedi)

      const info: SectorScheduleInfo = {
        secteur: secName,
        lundi,
        mardi,
        mercredi,
        jeudi,
        vendredi,
        samedi,
        dimanche,
        isTodayActive,
        activeDays,
      }

      result[secName] = info
      const cleanSec = secName.replace(/\s+/g, ' ').trim()
      if (cleanSec !== secName) {
        result[cleanSec] = info
      }
      const noSpacePlus = cleanSec.replace(/\s*\+\s*/g, '+')
      if (noSpacePlus !== cleanSec && noSpacePlus !== secName) {
        result[noSpacePlus] = info
      }
    })

    return result
  } catch (err) {
    console.error('Error fetching seller sector schedule:', err)
    return {}
  }
}


/* ------------------------------------------------------------------ */
/*  PDA client identification: QR / barcode scan & GPS proximity       */
/* ------------------------------------------------------------------ */

/** Extracts the useful token from a scanned QR / barcode payload (raw code, URL ?code=, JSON {code}). */
function normalizeScannedClientCode(raw: string): string[] {
  const text = String(raw || '').trim()
  if (!text) return []
  const out = new Set<string>([text])
  try {
    const parsed = JSON.parse(text)
    if (parsed && typeof parsed === 'object') {
      for (const k of ['code', 'qrCode', 'qr_code', 'id', 'client', 'clientCode']) {
        if (parsed[k] != null && String(parsed[k]).trim()) out.add(String(parsed[k]).trim())
      }
    }
  } catch {}
  try {
    if (/^https?:\/\//i.test(text)) {
      const url = new URL(text)
      for (const k of ['code', 'client', 'c', 'id', 'qr']) {
        const v = url.searchParams.get(k)
        if (v) out.add(v.trim())
      }
      const last = url.pathname.split('/').filter(Boolean).pop()
      if (last) out.add(decodeURIComponent(last).trim())
    }
  } catch {}
  for (const v of Array.from(out)) {
    const stripped = v.replace(/^c-/i, '').replace(/^0+(?=\d)/, '')
    if (stripped) out.add(stripped)
  }
  return Array.from(out)
}

/**
 * Finds a client in the WHOLE client database by scanned QR / barcode,
 * regardless of the seller â†” client affectation configured on the desktop app.
 */
export async function findClientByScanCode(scanned: string): Promise<Client | null> {
  const tokens = normalizeScannedClientCode(scanned)
  if (tokens.length === 0) return null
  const tokenSet = new Set(tokens.map((t) => t.toLowerCase()))
  const norm = (v: unknown) => String(v ?? '').trim().toLowerCase()
  const normNoZeros = (v: unknown) => norm(v).replace(/^c-/, '').replace(/^0+(?=\d)/, '')

  // 1) Search shared JSON files first (fast, offline-capable)
  try {
    const { clients } = await getSharedClientsAndAffectations()
    const list = Array.isArray(clients) ? clients : []
    // 1) QR / barcode fields first (most specific), 2) client code, 3) internal id, 4) fridge number
    const fieldsByPriority: string[][] = [
      ['qrCode', 'qr_code', 'codeBarre', 'barcode'],
      ['code'],
      ['id'],
      ['fridge_number'],
    ]
    for (const fields of fieldsByPriority) {
      const found = list.find((c) =>
        fields.some((f) => {
          const v = c?.[f]
          if (v == null || String(v).trim() === '') return false
          return tokenSet.has(norm(v)) || tokenSet.has(normNoZeros(v))
        })
      )
      if (found) return mapRawClientToPosClient(found, String(found.agence || found.vendeur || ''))
    }
  } catch (err) {
    console.error('findClientByScanCode (shared) failed:', err)
  }

  // 2) Fallback: Search Supabase (covers clients created/edited on mobile)
  try {
    const supabase = await createClient()
    // Build OR query for all possible QR/code/id/fridge_number fields
    const orConditions = tokens
      .map((t) => `qr_code.ilike.${t},code.ilike.${t},id.ilike.${t},fridge_number.ilike.${t}`)
      .join(',')
    
    const { data, error } = await supabase
      .from('clients')
      .select('*, sector:sectors!sector_id(id, code, name)')
      .or(orConditions)
      .limit(5)

    if (!error && data && data.length > 0) {
      // Find best match
      for (const token of tokens) {
        const exact = data.find((c) => 
          norm(c.qr_code) === token || norm(c.code) === token || norm(c.id) === token || norm(c.fridge_number) === token
        )
        if (exact) return exact as Client
      }
      // Return first match if no exact
      return data[0] as Client
    }
  } catch (err) {
    console.error('findClientByScanCode (supabase) failed:', err)
  }

  return null
}

export interface NearbyClientResult {
  client: Client
  distance: number
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/**
 * Returns at most `limit` (default 3) active clients located within `radiusMeters`
 * of the seller's current phone position, closest first. Far clients are never returned.
 */
export async function getNearbyClients(input: {
  lat: number
  lng: number
  radiusMeters?: number
  limit?: number
}): Promise<NearbyClientResult[]> {
  const lat = Number(input.lat)
  const lng = Number(input.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return []
  const radius = Math.min(Math.max(Number(input.radiusMeters) || 150, 20), 500)
  const limit = Math.min(Math.max(Number(input.limit) || 3, 1), 3)

  try {
    const { clients } = await getSharedClientsAndAffectations()
    const list = Array.isArray(clients) ? clients : []
    const results: NearbyClientResult[] = []
    for (const raw of list) {
      const cLat = Number(raw?.latitude)
      const cLng = Number(raw?.longitude)
      if (!raw?.latitude || !raw?.longitude || !Number.isFinite(cLat) || !Number.isFinite(cLng)) continue
      const d = haversineMeters(lat, lng, cLat, cLng)
      if (d > radius) continue
      const mapped = mapRawClientToPosClient(raw, String(raw.agence || raw.vendeur || ''))
      if (mapped.shop_status === 'FERME') continue
      results.push({ client: mapped, distance: Math.round(d) })
    }
    return results.sort((a, b) => a.distance - b.distance).slice(0, limit)
  } catch (err) {
    console.error('getNearbyClients failed:', err)
    return []
  }
}

