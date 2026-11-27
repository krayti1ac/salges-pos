'use server'

import { getCandidateFilePaths, readJsonSafely, writeJsonAtomically } from '@/lib/shared-paths'

export interface FrigoBreakdownItem {
  id: number
  dateAction: string
  dateReparation?: string
  refClient: string
  clientNom: string
  clientTel: string
  clientAdresse: string
  secteur: string
  vendeur: string
  vendeurTel: string
  codeFrigo: string
  modeleFrigo: string
  obsFrigo: string
  obsReparation?: string
  pbFrigo: boolean
  dmd: boolean
  sendFrigoriste: boolean
  sendSociete: boolean
  traite: boolean
  latitude?: number
  longitude?: number
  periodeJours: number
}

const FILENAME = 'shared-frigo-breakdowns.json'

export async function getActiveFrigoBreakdowns(): Promise<FrigoBreakdownItem[]> {
  try {
    const paths = getCandidateFilePaths(FILENAME, 'lib/data/shared-frigo-breakdowns.json')
    const list = await readJsonSafely<FrigoBreakdownItem[]>(paths, [])
    if (Array.isArray(list)) {
      return list
    }
  } catch (err) {
    console.warn('Error reading active frigo breakdowns:', err)
  }
  return []
}

export async function recordFrigoBreakdownFromPda(input: {
  refClient: string
  clientNom: string
  clientTel?: string
  clientAdresse?: string
  secteur?: string
  vendeur?: string
  vendeurTel?: string
  obsFrigo: string
  latitude?: number
  longitude?: number
}): Promise<boolean> {
  try {
    const paths = getCandidateFilePaths(FILENAME, 'lib/data/shared-frigo-breakdowns.json')
    const list = await readJsonSafely<FrigoBreakdownItem[]>(paths, [])

    const nextId = (list || []).reduce((max: number, a: FrigoBreakdownItem) => Math.max(max, a.id || 0), 0) + 1

    const newItem: FrigoBreakdownItem = {
      id: nextId,
      dateAction: new Date().toISOString().slice(0, 10),
      refClient: input.refClient,
      clientNom: input.clientNom,
      clientTel: input.clientTel || '',
      clientAdresse: input.clientAdresse || '',
      secteur: input.secteur || '',
      vendeur: input.vendeur || '',
      vendeurTel: input.vendeurTel || '',
      codeFrigo: `MDF-${String(Math.floor(1000 + Math.random() * 9000))}`,
      modeleFrigo: 'FRIGO VITRINE DANONE',
      obsFrigo: input.obsFrigo,
      pbFrigo: true,
      dmd: true,
      sendFrigoriste: false,
      sendSociete: false,
      traite: false,
      latitude: input.latitude,
      longitude: input.longitude,
      periodeJours: 0,
    }

    const updatedList = [newItem, ...(list || [])]
    for (const p of paths) {
      await writeJsonAtomically(p, updatedList)
    }

    return true
  } catch (err) {
    console.warn('Error recording frigo breakdown from PDA:', err)
    return false
  }
}
