'use server'

import {
  getCandidateFilePaths,
  getSharedFilePath,
  readJsonSafely,
  updateJsonAtomically,
} from '@/lib/shared-paths'
import { appendSharedPosOperation, resolvePosSellerContext } from '@/lib/shared-truck-store'
import { findUserCredentialRecord } from '@/lib/user-credentials-store'
import mdfParcRef from '@/lib/data/mdf-parc-ref.json'
import {
  MDF_SETTINGS_KEYS,
  extractFridgeCodeFromText,
  resolveMdfMapsLink,
  type MdfAuditStatus,
  type MdfTraitementStatus,
} from '@/lib/mdf-whatsapp'

export interface FrigoBreakdownItem {
  id: number
  dateAction: string
  createdAt?: string
  dateReparation?: string
  refClient: string
  clientNom: string
  clientTel: string
  clientAdresse: string
  secteur: string
  vendeur: string
  vendeurTel: string
  codeFrigo: string
  serialFrigo?: string
  modeleFrigo: string
  typePanne?: string
  obsFrigo: string
  obsReparation?: string
  technicienNom?: string
  tempC?: string
  auditStatus?: MdfAuditStatus
  statutTraitement?: MdfTraitementStatus
  whatsappDispatchedAt?: string
  source?: 'POS_AUDIT' | 'POS_VISITE' | 'DESKTOP'
  pbFrigo: boolean
  dmd: boolean
  sendFrigoriste: boolean
  sendSociete: boolean
  traite: boolean
  latitude?: number
  longitude?: number
  gpsAlternatif?: string
  periodeJours: number
}

export interface MdfFrigoLookupEntry {
  codeFrigo: string
  serialFrigo: string
  modeleFrigo: string
}

export interface MdfFieldInspectionBootstrap {
  responsablePhone: string
  responsableNom: string
  autoSendOnSave: boolean
  hasServerWebhook: boolean
  sellerPhone: string
  frigoByClientCode: Record<string, MdfFrigoLookupEntry>
  frigoByCode: Record<string, MdfFrigoLookupEntry>
}

const FILENAME = 'shared-frigo-breakdowns.json'
const SETTINGS_FILE = 'shared-system-settings.json'

interface SharedSystemSettingsDoc {
  params: Record<string, boolean | string | number>
}

function resolveModeleFromCode(codeFrigo: string): string {
  const upper = String(codeFrigo || '').toUpperCase()
  if (upper.startsWith('EVR')) return 'EVR 2016 (1ère gén)'
  if (upper.startsWith('UGUR')) return 'UGUR 2026 (Nouvelle gén)'
  return 'FRIGO VITRINE DANONE'
}

function lookupSellerPhoneFromRef(sellerCodeOrName?: string | null): string {
  if (!sellerCodeOrName) return ''
  const rawVendeurs: Array<Record<string, any>> = (mdfParcRef as any)?.vendeurs || []
  const clean = String(sellerCodeOrName).trim().toLowerCase()
  if (!clean) return ''
  const codeOnly = clean.includes(':') ? clean.split(':')[0].trim() : clean
  const strippedNum = /^\d+$/.test(codeOnly) ? codeOnly.replace(/^0+/, '') : ''

  for (const v of rawVendeurs) {
    const label = String(v.vendeur || '').trim().toLowerCase()
    if (!label) continue
    const lCode = label.includes(':') ? label.split(':')[0].trim() : label
    const lStripped = /^\d+$/.test(lCode) ? lCode.replace(/^0+/, '') : ''
    if (
      label === clean ||
      (codeOnly && lCode === codeOnly) ||
      (strippedNum && lStripped && strippedNum === lStripped) ||
      label.includes(clean)
    ) {
      if (v.TelVendeur) return String(v.TelVendeur).trim()
    }
  }
  return ''
}

function lookupFrigoFromRef(params: {
  refClient?: string
  clientNom?: string
  codeFrigo?: string
  serialFrigo?: string
}): MdfFrigoLookupEntry {
  const rawFrigos: Array<Record<string, any>> = (mdfParcRef as any)?.frigos || []
  const clientCode = String(params.refClient || '').trim()
  const embeddedCode =
    extractFridgeCodeFromText(params.codeFrigo) ||
    extractFridgeCodeFromText(params.clientNom) ||
    ''

  const found = rawFrigos.find((f) => {
    const fClient = String(f.CodeClient || '').trim()
    const fCode = String(f.code || '').trim()
    const fSerial = String(f.frigo || '').trim()
    if (clientCode && fClient === clientCode) return true
    if (embeddedCode && fCode.toLowerCase() === embeddedCode.toLowerCase()) return true
    if (params.serialFrigo && fSerial === params.serialFrigo.trim()) return true
    return false
  })

  const codeFrigo =
    String(params.codeFrigo || found?.code || embeddedCode || '').trim() ||
    (clientCode ? `MDF-${clientCode}` : 'MDF')
  const serialFrigo = String(params.serialFrigo || found?.frigo || '').trim()
  return {
    codeFrigo,
    serialFrigo,
    modeleFrigo: resolveModeleFromCode(codeFrigo),
  }
}

export async function getMdfFieldInspectionBootstrap(params?: {
  sellerCode?: string
  sellerName?: string
}): Promise<MdfFieldInspectionBootstrap> {
  const doc = await readJsonSafely<SharedSystemSettingsDoc>(
    getCandidateFilePaths(SETTINGS_FILE),
    { params: {} }
  )
  const p = doc?.params || {}
  const responsablePhone = String(p[MDF_SETTINGS_KEYS.RESPONSABLE_PHONE] ?? '').trim()
  const responsableNom =
    String(p[MDF_SETTINGS_KEYS.RESPONSABLE_NOM] ?? '').trim() || 'Responsable Parc MDF'
  const autoSendOnSave =
    p[MDF_SETTINGS_KEYS.AUTO_SEND_ON_SAVE] === undefined
      ? true
      : Boolean(p[MDF_SETTINGS_KEYS.AUTO_SEND_ON_SAVE])
  const webhookUrl = String(
    p[MDF_SETTINGS_KEYS.WEBHOOK_URL] || process.env.WHATSAPP_MDF_WEBHOOK_URL || ''
  ).trim()

  // Resolve seller phone from shared-user-credentials.json -> T_vendeur -> shared-agencies.json
  let sellerPhone = ''
  const lookupKey = params?.sellerCode || params?.sellerName || ''
  if (lookupKey) {
    const cred = await findUserCredentialRecord(lookupKey).catch(() => null)
    if (cred?.phone) {
      sellerPhone = String(cred.phone).trim()
    }
  }
  if (!sellerPhone) {
    sellerPhone =
      lookupSellerPhoneFromRef(params?.sellerCode) ||
      lookupSellerPhoneFromRef(params?.sellerName)
  }

  const frigoByClientCode: Record<string, MdfFrigoLookupEntry> = {}
  const frigoByCode: Record<string, MdfFrigoLookupEntry> = {}
  const rawFrigos: Array<Record<string, any>> = (mdfParcRef as any)?.frigos || []

  for (const f of rawFrigos) {
    const codeFrigo = String(f.code || '').trim()
    const serialFrigo = String(f.frigo || '').trim()
    const cCode = String(f.CodeClient || '').trim()
    if (!codeFrigo && !serialFrigo) continue
    const entry: MdfFrigoLookupEntry = {
      codeFrigo,
      serialFrigo,
      modeleFrigo: resolveModeleFromCode(codeFrigo),
    }
    if (cCode) {
      frigoByClientCode[cCode] = entry
    }
    if (codeFrigo) {
      frigoByCode[codeFrigo.toUpperCase()] = entry
    }
  }

  return {
    responsablePhone,
    responsableNom,
    autoSendOnSave,
    hasServerWebhook: Boolean(webhookUrl),
    sellerPhone,
    frigoByClientCode,
    frigoByCode,
  }
}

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

export async function recordFrigoAuditAndBreakdownFromPda(input: {
  refClient: string
  clientNom: string
  clientTel?: string
  clientAdresse?: string
  secteur?: string
  vendeur?: string
  vendeurTel?: string
  codeFrigo?: string
  serialFrigo?: string
  tempC?: string
  auditStatus: MdfAuditStatus
  typePanne?: string
  note?: string
  latitude?: number
  longitude?: number
  gpsLink?: string
  whatsappSentToResponsable?: boolean
  source?: 'POS_AUDIT' | 'POS_VISITE'
}): Promise<{ success: boolean; item?: FrigoBreakdownItem }> {
  try {
    const sellerCtx = await resolvePosSellerContext()
    const sellerDisplay = input.vendeur || sellerCtx.sellerName || sellerCtx.sellerCode || 'MDF'

    let vendeurTel = String(input.vendeurTel || '').trim()
    if (!vendeurTel) {
      const cred = await findUserCredentialRecord(
        sellerCtx.sellerCode || sellerDisplay
      ).catch(() => null)
      if (cred?.phone) vendeurTel = String(cred.phone).trim()
    }
    if (!vendeurTel) {
      vendeurTel =
        lookupSellerPhoneFromRef(sellerCtx.sellerCode) ||
        lookupSellerPhoneFromRef(sellerDisplay)
    }

    const frigoMeta = lookupFrigoFromRef({
      refClient: input.refClient,
      clientNom: input.clientNom,
      codeFrigo: input.codeFrigo,
      serialFrigo: input.serialFrigo,
    })

    const tempVal = input.tempC !== undefined ? parseFloat(input.tempC) : NaN
    const hasHighTemp = !Number.isNaN(tempVal) && tempVal >= 8
    const hasProblem =
      input.auditStatus !== 'CONFORME' ||
      Boolean(input.typePanne && input.typePanne.trim()) ||
      hasHighTemp

    const cleanPanne =
      (input.typePanne || '').trim() ||
      (input.auditStatus === 'PANNE'
        ? (input.note || '').trim() || 'PANNE FRIGO'
        : input.auditStatus === 'CONCURRENTS'
        ? 'PRODUITS CONCURRENTS'
        : input.auditStatus === 'NETTOYAGE'
        ? 'BESOIN NETTOYAGE'
        : hasHighTemp
        ? `TEMPÉRATURE ÉLEVÉE (${input.tempC}°C)`
        : `CONTRÔLE CONFORME (${input.tempC || '4'}°C)`)

    const obsParts: string[] = [cleanPanne]
    if (input.tempC) {
      obsParts.push(`Temp: ${input.tempC}°C`)
    }
    if (input.note && input.note.trim() && input.note.trim() !== cleanPanne) {
      obsParts.push(input.note.trim())
    }
    const obsFrigo = obsParts.join(' — ')

    const mapsUrl = resolveMdfMapsLink({
      gpsLink: input.gpsLink,
      address: input.clientAdresse,
      latitude: input.latitude,
      longitude: input.longitude,
    })

    const nowIso = new Date().toISOString()
    const todayDate = nowIso.slice(0, 10)
    const targetPath = getSharedFilePath(FILENAME)
    const existingList = await getActiveFrigoBreakdowns()

    let createdItem: FrigoBreakdownItem | undefined

    await updateJsonAtomically<FrigoBreakdownItem[]>(targetPath, existingList, (current) => {
      const list = Array.isArray(current) && current.length > 0 ? [...current] : [...existingList]
      const nextId = list.reduce((max, a) => Math.max(max, a.id || 0), 0) + 1

      const newItem: FrigoBreakdownItem = {
        id: nextId,
        dateAction: todayDate,
        createdAt: nowIso,
        refClient: input.refClient,
        clientNom: input.clientNom,
        clientTel: input.clientTel || '',
        clientAdresse: input.clientAdresse || '',
        secteur: input.secteur || '',
        vendeur: sellerDisplay,
        vendeurTel,
        codeFrigo: frigoMeta.codeFrigo,
        serialFrigo: frigoMeta.serialFrigo || undefined,
        modeleFrigo: frigoMeta.modeleFrigo,
        typePanne: cleanPanne,
        obsFrigo,
        tempC: input.tempC,
        auditStatus: input.auditStatus,
        statutTraitement: !hasProblem
          ? 'TRAITE'
          : input.whatsappSentToResponsable
          ? 'ENVOYE_RESPONSABLE'
          : 'NOUVEAU',
        whatsappDispatchedAt: input.whatsappSentToResponsable ? nowIso : undefined,
        source: input.source || 'POS_AUDIT',
        pbFrigo: hasProblem,
        dmd: false,
        sendFrigoriste: Boolean(input.whatsappSentToResponsable),
        sendSociete: false,
        traite: !hasProblem,
        dateReparation: !hasProblem ? todayDate : undefined,
        latitude: input.latitude,
        longitude: input.longitude,
        gpsAlternatif: mapsUrl || undefined,
        periodeJours: 0,
      }

      createdItem = newItem
      return [newItem, ...list]
    })

    if (createdItem) {
      await appendSharedPosOperation({
        id: `${hasProblem ? 'MDF-PANNE' : 'MDF-AUD'}-${input.refClient}-${Date.now()}`,
        opType: (hasProblem ? 'MDF_PANNE' : 'MDF_AUDIT') as any,
        sellerCode: sellerCtx.sellerCode,
        sellerId: sellerCtx.sellerId,
        sellerName: sellerDisplay,
        clientCode: input.refClient,
        clientName: input.clientNom,
        label: obsFrigo,
        amount: parseFloat(input.tempC || '0') || 0,
        date: todayDate,
        createdAt: nowIso,
        status: hasProblem ? 'pending' : 'approved',
        payload: createdItem as unknown as Record<string, any>,
      })
    }

    return { success: true, item: createdItem }
  } catch (err) {
    console.warn('Error recording frigo audit & breakdown from PDA:', err)
    return { success: false }
  }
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
  const res = await recordFrigoAuditAndBreakdownFromPda({
    refClient: input.refClient,
    clientNom: input.clientNom,
    clientTel: input.clientTel,
    clientAdresse: input.clientAdresse,
    secteur: input.secteur,
    vendeur: input.vendeur,
    vendeurTel: input.vendeurTel,
    auditStatus: 'PANNE',
    typePanne: input.obsFrigo,
    latitude: input.latitude,
    longitude: input.longitude,
    source: 'POS_VISITE',
  })
  return res.success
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
      id: `MDF-AUD-${input.clientCode}-${Date.now()}`,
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
