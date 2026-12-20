import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getSharedFilePath, readJsonSafely, updateJsonAtomically } from '@/lib/shared-paths'
import { posSyncSectorsToSupabase } from '@/lib/supabase/pos-sync'

function getSharedSectorsPath() {
  return getSharedFilePath('shared-sectors.json')
}

export interface SectorDaySchedule {
  secteur: string
  lundi: boolean
  mardi: boolean
  mercredi: boolean
  jeudi: boolean
  vendredi: boolean
  samedi: boolean
  dimanche: boolean
}

function normalizeScheduleRows(rawList: any[]): SectorDaySchedule[] {
  if (!Array.isArray(rawList)) return []
  
  const map = new Map<string, SectorDaySchedule>()

  rawList.forEach((item) => {
    if (!item) return
    const secName = typeof item === 'string' ? item : (item.secteur || item.name || '')
    if (!secName) return

    if (!map.has(secName)) {
      map.set(secName, {
        secteur: secName,
        lundi: false,
        mardi: false,
        mercredi: false,
        jeudi: false,
        vendredi: false,
        samedi: false,
        dimanche: false,
      })
    }

    const row = map.get(secName)!

    // If it's the new format with explicit day booleans:
    if (typeof item.lundi === 'boolean' || typeof item.mardi === 'boolean') {
      row.lundi = Boolean(item.lundi)
      row.mardi = Boolean(item.mardi)
      row.mercredi = Boolean(item.mercredi)
      row.jeudi = Boolean(item.jeudi)
      row.vendredi = Boolean(item.vendredi)
      row.samedi = Boolean(item.samedi)
      row.dimanche = Boolean(item.dimanche)
    } else if (item.days && typeof item.days === 'object') {
      row.lundi = Boolean(item.days.lundi)
      row.mardi = Boolean(item.days.mardi)
      row.mercredi = Boolean(item.days.mercredi)
      row.jeudi = Boolean(item.days.jeudi)
      row.vendredi = Boolean(item.days.vendredi)
      row.samedi = Boolean(item.days.samedi)
      row.dimanche = Boolean(item.days.dimanche)
    } else if (item.jour) {
      // Legacy single-day format: { jour: 'Lundi', secteur: '...' }
      const j = String(item.jour).toLowerCase().trim()
      if (j.includes('lun')) row.lundi = true
      if (j.includes('mar')) row.mardi = true
      if (j.includes('mer')) row.mercredi = true
      if (j.includes('jeu')) row.jeudi = true
      if (j.includes('ven')) row.vendredi = true
      if (j.includes('sam')) row.samedi = true
      if (j.includes('dim')) row.dimanche = true
    }
  })

  return Array.from(map.values())
}

export async function GET(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const { searchParams } = new URL(req.url)
    const ownerCode = searchParams.get('ownerCode')
    const filePath = getSharedSectorsPath()

    const sharedData = await readJsonSafely<any>(filePath, {
      allSectors: [],
      vendorSectors: {},
      userAffectations: {},
    })

    if (ownerCode) {
      const clean = ownerCode.replace(/^dafouane\./i, '').trim()
      const codeOnly = clean.includes(':') ? clean.split(':')[0].trim() : clean

      const rawAffectations =
        sharedData.userAffectations?.[clean] ||
        sharedData.userAffectations?.[codeOnly] ||
        sharedData.userAffectations?.[codeOnly.padStart(3, '0')] ||
        []

      const defaultSectors =
        sharedData.vendorSectors?.[clean] ||
        sharedData.vendorSectors?.[codeOnly] ||
        sharedData.vendorSectors?.[codeOnly.padStart(3, '0')] ||
        []

      let customAffectations = normalizeScheduleRows(rawAffectations)

      // If no custom schedule is saved yet, initialize with default vendor sectors
      if (customAffectations.length === 0 && Array.isArray(defaultSectors) && defaultSectors.length > 0) {
        const daysKeys: (keyof Omit<SectorDaySchedule, 'secteur'>)[] = [
          'lundi',
          'mardi',
          'mercredi',
          'jeudi',
          'vendredi',
          'samedi',
        ]
        customAffectations = defaultSectors.map((sec: any, idx: number) => {
          const secName = typeof sec === 'string' ? sec : (sec.name || '')
          const assignedDay = daysKeys[idx % daysKeys.length]
          return {
            secteur: secName,
            lundi: assignedDay === 'lundi',
            mardi: assignedDay === 'mardi',
            mercredi: assignedDay === 'mercredi',
            jeudi: assignedDay === 'jeudi',
            vendredi: assignedDay === 'vendredi',
            samedi: assignedDay === 'samedi',
            dimanche: false,
          }
        })
      }

      return NextResponse.json({
        success: true,
        ownerCode,
        customAffectations,
        sectors: defaultSectors,
        allSectors: sharedData.allSectors || [],
      })
    }

    return NextResponse.json({ success: true, ...sharedData })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const body = await req.json()
    const { ownerCode, sectors, schedule, rows, allSectors } = body
    const sectorsPayload = schedule || sectors || rows

    const filePath = getSharedSectorsPath()
    await updateJsonAtomically<any>(
      filePath,
      { allSectors: [], vendorSectors: {}, userAffectations: {} },
      (current) => {
        const next = {
          allSectors: Array.isArray(current?.allSectors) ? current.allSectors : [],
          vendorSectors: current?.vendorSectors && typeof current.vendorSectors === 'object' ? { ...current.vendorSectors } : {},
          userAffectations: current?.userAffectations && typeof current.userAffectations === 'object' ? { ...current.userAffectations } : {},
        }
        if (allSectors && Array.isArray(allSectors)) {
          next.allSectors = allSectors
        }
        if (ownerCode && Array.isArray(sectorsPayload)) {
          const clean = String(ownerCode).replace(/^dafouane\./i, '').trim()
          const codeOnly = clean.includes(':') ? clean.split(':')[0].trim() : clean
          const normalized = normalizeScheduleRows(sectorsPayload)
          next.userAffectations[clean] = normalized
          if (codeOnly) {
            next.userAffectations[codeOnly] = normalized
            if (/^\d+$/.test(codeOnly)) {
              const stripped = codeOnly.replace(/^0+/, '') || '0'
              next.userAffectations[stripped] = normalized
              next.userAffectations[stripped.padStart(3, '0')] = normalized
            }
          }
        }
        return next
      }
    )

    if (ownerCode && Array.isArray(sectorsPayload)) {
      const clean = String(ownerCode).replace(/^dafouane\./i, '').trim()
      const normalized = normalizeScheduleRows(sectorsPayload)
      await posSyncSectorsToSupabase(clean, normalized as unknown as Array<Record<string, unknown>>)
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 })
  }
}
