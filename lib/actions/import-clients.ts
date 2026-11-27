'use server'

import { createClient } from '@/lib/supabase/server'
import { executeInChunks } from '@/lib/chunk-processor'
import * as fs from 'fs'
import * as path from 'path'
import * as XLSX from 'xlsx'
import { getSharedFilePath } from '@/lib/shared-paths'

function getExcelPath() {
  const p1 = getSharedFilePath('client.xlsx')
  if (fs.existsSync(p1)) return p1
  const p2 = getSharedFilePath('clients.xlsx')
  if (fs.existsSync(p2)) return p2
  return p1
}

async function resolveAgency(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data: agency105 } = await supabase.from('agencies').select('id').eq('code', '105').maybeSingle()
  if (agency105) {
    return (agency105 as { id: string }).id
  }

  const { data: anyAgency } = await supabase.from('agencies').select('id').limit(1).maybeSingle()
  if (anyAgency) {
    return (anyAgency as { id: string }).id
  }

  const { data: created, error } = await supabase
    .from('agencies')
    .insert({ code: '105', name: 'Central Danone Depositaire Rif', phone: '0536 60 00 45', address: 'Nador' })
    .select('id')
    .single()

  if (error || !created) {
    throw new Error('Impossible de créer l\'agence par défaut. Veuillez créer une agence dans Paramètres.')
  }

  return (created as { id: string }).id
}

function mapPrixType(value: unknown): 'detail' | 'gros' | 'demi_gros' {
  const num = parseInt(String(value ?? '').trim(), 10)
  if (num === 2) return 'gros'
  if (num === 3) return 'demi_gros'
  return 'detail'
}

function buildNotes(row: Record<string, unknown>): string {
  const parts: string[] = []
  const secteur = String(row['secteur'] ?? '').trim()
  const commerciale = String(row['commerciale'] ?? '').trim()
  const clientCaisse = String(row['ClientCaisse'] ?? '').trim()
  const cin = String(row['CIN'] ?? '').trim()
  const plafond = String(row['Plafond'] ?? '').trim()
  const plafoner = String(row['Plafoner'] ?? '').trim()
  const jEcheance = String(row['JEcheance'] ?? '').trim()
  const clientComptant = String(row['ClientComptant'] ?? '').trim()
  const soldePoint = String(row['SoldePoint'] ?? '').trim()
  const pwd = String(row['pwd'] ?? '').trim()
  const isMobile = String(row['IsMobile'] ?? '').trim()

  if (secteur) parts.push(`secteur: ${secteur}`)
  if (commerciale) parts.push(`commerciale: ${commerciale}`)
  if (clientCaisse) parts.push(`ClientCaisse: ${clientCaisse}`)
  if (cin) parts.push(`CIN: ${cin}`)
  if (plafond && plafond !== '0') parts.push(`Plafond: ${plafond}`)
  if (plafoner && plafoner !== '0') parts.push(`Plafoner: ${plafoner}`)
  if (jEcheance) parts.push(`JEcheance: ${jEcheance}`)
  if (clientComptant) parts.push(`ClientComptant: ${clientComptant}`)
  if (soldePoint && soldePoint !== '0') parts.push(`SoldePoint: ${soldePoint}`)
  if (pwd) parts.push(`pwd: ${pwd}`)
  if (isMobile) parts.push(`IsMobile: ${isMobile}`)

  return parts.join(' | ')
}

export async function ImportClientsExcel() {
  const excelPath = getExcelPath()
  if (!fs.existsSync(excelPath)) {
    return { success: false, error: `Fichier introuvable: ${excelPath}` }
  }

  const supabase = await createClient()
  const agencyId = await resolveAgency(supabase)

  const buffer = fs.readFileSync(excelPath)
  const workbook = XLSX.read(buffer, { type: 'buffer' })
  const sheetName = workbook.SheetNames[0]
  const worksheet = workbook.Sheets[sheetName]
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' })

  if (rows.length === 0) {
    return { success: false, error: 'Fichier Excel vide' }
  }

  const clients = rows.map((row) => {
    const selected = String(row['Sélectionné'] ?? '').toUpperCase()
    if (selected !== 'TRUE') return null

    const code = String(row['Code'] ?? '').trim()
    const name = String(row['Nom'] ?? '').trim()
    const phone = String(row['Tel'] ?? '').trim()
    const address = String(row['Adresse'] ?? '').trim()
    const ice = String(row['ICE'] ?? '').trim()
    const email = String(row['Email'] ?? '').trim()
    const type = String(row['Type'] ?? '').trim()
    const prixType = mapPrixType(row['PrixType'])
    const qrCode = String(row['QRCode'] ?? '').trim()
    const balance = parseFloat(String(row['Solde'] ?? row['balance'] ?? 0)) || 0
    const notes = buildNotes(row)

    if (!name) return null

    return {
      code: code || String(Date.now() + Math.random()).slice(-6),
      name,
      phone: phone || null,
      address: address || null,
      ice: ice || null,
      email: email || null,
      type: type || null,
      prix_type: prixType,
      qr_code: qrCode || null,
      balance,
      notes: notes || null,
      agency_id: agencyId,
      is_active: true,
    }
  }).filter((c): c is NonNullable<typeof c> => c !== null)

  if (clients.length === 0) {
    return { success: false, error: 'Aucun client valide trouvé dans le fichier' }
  }

  const chunkResult = await executeInChunks(
    clients,
    async (chunk) => {
      const { error } = await supabase.from('clients').upsert(chunk, {
        onConflict: 'code',
      })
      if (error) {
        throw new Error(error.message || 'Erreur lors de l\'upsert des clients')
      }
    },
    undefined,
    { chunkSize: 200, delayMs: 25, maxRetries: 2 }
  )

  if (!chunkResult.success) {
    const errorDetails = chunkResult.errors.map((e) => `Lot ${e.chunkIndex + 1}: ${e.error}`).join(' | ')
    console.error('Errors importing clients in chunks:', errorDetails)
    return {
      success: false,
      count: chunkResult.totalProcessed,
      error: `Importation partielle: ${chunkResult.totalProcessed}/${clients.length} clients importés. Erreurs: ${errorDetails}`,
    }
  }

  return { success: true, count: chunkResult.totalProcessed }
}
