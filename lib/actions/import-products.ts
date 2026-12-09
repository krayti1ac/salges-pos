'use server'

import { createClient } from '@/lib/supabase/server'
import { executeInChunks } from '@/lib/chunk-processor'
import * as fs from 'fs'
import * as path from 'path'
import * as XLSX from 'xlsx'
import { getSharedFilePath } from '@/lib/shared-paths'

function getArticlesExcelPath() {
  return getSharedFilePath('articles.xlsx')
}

export async function ImportProductsExcel() {
  const filePath = getArticlesExcelPath()
  if (!fs.existsSync(filePath)) {
    return { success: false, error: `Fichier introuvable: ${filePath}` }
  }

  const supabase = await createClient()

  const buffer = fs.readFileSync(filePath)
  const workbook = XLSX.read(buffer, { type: 'buffer' })
  const sheetName = workbook.SheetNames[0]
  const worksheet = workbook.Sheets[sheetName]
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' })

  if (rows.length === 0) {
    return { success: false, error: 'Fichier Excel vide' }
  }

  const products = rows.map((row) => {
    const code = String(row['Numero'] ?? row['Code'] ?? '').trim()
    const name = String(row['Nom'] ?? '').trim()
    const ref = String(row['Ref'] ?? '').trim()
    const pu = parseFloat(String(row['PrixVente'] ?? 0)) || 0
    const packagingQty = parseInt(String(row['sous_colisage'] ?? 1), 10) || 1
    const category = String(row['Marque'] ?? '').trim()
    const isActive = String(row['Activer'] ?? 'TRUE').toUpperCase() === 'TRUE'

    if (!code || !name) return null

    return {
      code,
      designation: name,
      name,
      ref: ref || null,
      pu,
      unit_price: pu,
      packaging_qty: packagingQty,
      category: category || null,
      stock: 0,
      is_active: isActive,
    }
  }).filter((p): p is NonNullable<typeof p> => p !== null)

  if (products.length === 0) {
    return { success: false, error: 'Aucun produit valide trouvé dans le fichier' }
  }

  const chunkResult = await executeInChunks(
    products,
    async (chunk) => {
      const { error } = await supabase.from('products').upsert(chunk, {
        onConflict: 'code',
      })
      if (error) {
        throw new Error(error.message || 'Erreur lors de l\'upsert des produits')
      }
    },
    undefined,
    { chunkSize: 200, delayMs: 25, maxRetries: 2 }
  )

  if (!chunkResult.success) {
    const errorDetails = chunkResult.errors.map((e) => `Lot ${e.chunkIndex + 1}: ${e.error}`).join(' | ')
    console.error('Errors importing products in chunks:', errorDetails)
    return {
      success: false,
      count: chunkResult.totalProcessed,
      error: `Importation partielle: ${chunkResult.totalProcessed}/${products.length} produits importés. Erreurs: ${errorDetails}`,
    }
  }

  return { success: true, count: chunkResult.totalProcessed }
}
