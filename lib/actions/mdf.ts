'use server'

import { getCandidateFilePaths, readJsonSafely, writeJsonAtomically } from '@/lib/shared-paths'
import { appendSharedPosOperation, resolvePosSellerContext } from '@/lib/shared-truck-store'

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

    const sellerCtx = await resolvePosSellerContext()
    const nowIso = new Date().toISOString()
    await appendSharedPosOperation({
      id: `MDF-PANNE-${newItem.codeFrigo}-${Date.now()}`,
      opType: 'MDF_PANNE' as any,
      sellerCode: sellerCtx.sellerCode,
      sellerId: sellerCtx.sellerId,
      sellerName: input.vendeur || sellerCtx.sellerName,
      clientCode: input.refClient,
      clientName: input.clientNom,
      label: input.obsFrigo,
      amount: 0,
      date: newItem.dateAction,
      createdAt: nowIso,
      status: 'pending',
      payload: newItem as unknown as Record<string, any>,
    })

    return true
  } catch (err) {
    console.warn('Error recording frigo breakdown from PDA:', err)
    return false
  }
}

export async function recordMdfAuditFromPda(input: {
  clientCode: string
  clientName: string
  serial: string
  tempC: string
  status: string
  note?: string
}) {
  try {
    const sellerCtx = await resolvePosSellerContext()
    const nowIso = new Date().toISOString()
    await appendSharedPosOperation({
      id: `MDF-AUD-${input.clientCode}-${nowIso.slice(0, 10)}`,
      opType: 'MDF_AUDIT' as any,
      sellerCode: sellerCtx.sellerCode,
      sellerId: sellerCtx.sellerId,
      sellerName: sellerCtx.sellerName,
      clientCode: input.clientCode,
      clientName: input.clientName,
      label: `Audit MDF ${input.serial} (${input.tempC}°C) - ${input.status}`,
      amount: parseFloat(input.tempC) || 0,
      date: nowIso.slice(0, 10),
      createdAt: nowIso,
      status: input.status === 'PANNE' ? 'pending' : 'approved',
      payload: input,
    })
    return true
  } catch {
    return false
  }
}
