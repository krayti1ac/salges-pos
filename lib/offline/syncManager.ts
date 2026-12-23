"use client"

import type {
  OfflineSaleQueueItem,
  OfflineProduct,
  OfflineClient,
  OfflineCollection,
} from "@/lib/offline/db"
import {
  getPendingSales,
  updateSaleQueueStatus,
  removeSaleFromQueue,
  cacheProducts,
  cacheClients,
  addOfflineMovement,
  markMovementSynced,
  getUnsyncedMovements,
  clearAllOfflineData,
  addSaleToSyncQueue,
  updateOfflineProductTruckStock,
  updateOfflineClientBalance,
  addCollectionToSyncQueue,
  getPendingCollections,
  updateCollectionQueueStatus,
  removeCollectionFromQueue,
  getAllCollections,
} from "@/lib/offline/db"
import { reportPosSyncHealth } from "@/lib/offline/syncHealthReporter"
import { syncPendingClotures } from "@/lib/summary/cloture-storage"
import { toast } from "sonner"

const MAX_RETRIES = 3

export type SyncStatus = {
  isOnline: boolean
  pendingCount: number
  isSyncing: boolean
  lastSyncAt: string | null
  error: string | null
  supabaseConnected: boolean
}

type StatusListener = (status: SyncStatus) => void

const listeners = new Set<StatusListener>()

export function subscribeToSyncStatus(listener: StatusListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notifyListeners(status: SyncStatus) {
  listeners.forEach((listener) => {
    try {
      listener(status)
    } catch {
      // ignore listener errors
    }
  })
}

const initialStatus: SyncStatus = {
  isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
  pendingCount: 0,
  isSyncing: false,
  lastSyncAt: null,
  error: null,
  supabaseConnected: false,
}

let currentStatus: SyncStatus = { ...initialStatus }

export function getSyncStatus(): SyncStatus {
  return { ...currentStatus }
}

function setStatus(partial: Partial<SyncStatus>) {
  currentStatus = { ...currentStatus, ...partial }
  notifyListeners(currentStatus)
}

export function isOnline(): boolean {
  if (typeof navigator === "undefined") return true
  return navigator.onLine
}

async function checkSupabaseHealth(): Promise<boolean> {
  try {
    const response = await fetch("/api/health", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    })
    if (response.ok) {
      const data = await response.json()
      return data.status === "ok"
    }
    return false
  } catch {
    return false
  }
}

async function refreshPendingCount() {
  try {
    const pending = await getPendingSales()
    setStatus({ pendingCount: pending.length })
  } catch {
    // ignore
  }
}

async function syncProductData(): Promise<void> {
  try {
    const response = await fetch("/api/products/search", {
      method: "GET",
      headers: { Accept: "application/json" },
    })

    if (!response.ok) {
      if (response.status === 503) {
        throw new Error("API hors ligne")
      }
      const text = await response.text()
      throw new Error(text || "Erreur lors de la récupération des produits")
    }

    const raw = await response.json()
    const products: OfflineProduct[] = Array.isArray(raw) ? raw : (raw.products || [])
    if (products.length > 0) {
      await cacheProducts(products)
    }
  } catch {
    // products sync failed silently
  }
}

async function syncClientData(agencyId: string): Promise<void> {
  try {
    const response = await fetch(`/api/clients?agencyId=${encodeURIComponent(agencyId)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
    })

    if (!response.ok) {
      if (response.status === 503) {
        throw new Error("API hors ligne")
      }
      const text = await response.text()
      throw new Error(text || "Erreur lors de la récupération des clients")
    }

    const raw = await response.json()
    const clients: OfflineClient[] = Array.isArray(raw) ? raw : (raw.clients || [])
    if (clients.length > 0) {
      await cacheClients(clients)
    }
  } catch {
    // clients sync failed silently
  }
}

export async function queueOfflineSale(
  saleInput: {
    sellerId: string
    agencyId: string
    clientId: string
    clientName: string
    clientCode: string
    items: {
      productId: string
      productCode: string
      designation: string
      quantity: number
      unitPrice: number
      discount: number
      totalLine: number
    }[]
    paymentMethod: string
    regAmount: number
    discount: number
    grossTotal?: number
    exchangeTotal?: number
    exchangeItems?: {
      productId: string
      code?: string
      ref?: string | null
      designation?: string
      quantity: number
      unitPrice: number
      totalLine: number
      reason: string
      dlcDate?: string | null
    }[]
    total: number
    checkNumber: string | null
    dueDate: string | null
    signature?: string | null
    casiersDelivered?: number
    casiersReturned?: number
    casiersBalanceAfter?: number
  }
): Promise<string> {
  const tempInvoiceNumber = `TEMP-${Date.now().toString(36).toUpperCase()}`

  const queueItem: Omit<OfflineSaleQueueItem, "id" | "created_at" | "updated_at" | "retry_count" | "status" | "error_message"> = {
    sale_id: "",
    seller_id: saleInput.sellerId,
    agency_id: saleInput.agencyId,
    client_id: saleInput.clientId,
    client_name: saleInput.clientName,
    client_code: saleInput.clientCode,
    items: saleInput.items,
    payment_method: saleInput.paymentMethod,
    reg_amount: saleInput.regAmount,
    discount: saleInput.discount,
    gross_total: saleInput.grossTotal,
    exchange_total: saleInput.exchangeTotal ?? 0,
    exchange_items: saleInput.exchangeItems ?? [],
    total: saleInput.total,
    check_number: saleInput.checkNumber,
    due_date: saleInput.dueDate,
    temporary_invoice_number: tempInvoiceNumber,
    signature: saleInput.signature || null,
    casiers_delivered: saleInput.casiersDelivered ?? 0,
    casiers_returned: saleInput.casiersReturned ?? 0,
    casiers_balance_after: saleInput.casiersBalanceAfter ?? 0,
  }

  const queueId = await addSaleToSyncQueue(queueItem)

  for (const item of saleInput.items) {
    try {
      const stockRes = await updateOfflineProductTruckStock(item.productId, item.quantity)
      await addOfflineMovement({
        type: "VENTE",
        product_id: item.productId,
        product_code: item.productCode,
        product_designation: item.designation,
        quantity: item.quantity,
        previous_stock: stockRes?.previousStock ?? 0,
        new_stock: stockRes?.newStock ?? 0,
        reference_id: queueId,
        notes: `Vente hors ligne - ${tempInvoiceNumber}`,
      })
    } catch {
      // movement logging failed
    }
  }

  const balanceDue = Math.max(0, saleInput.total - saleInput.regAmount)
  if (balanceDue > 0 && saleInput.clientId) {
    try {
      await updateOfflineClientBalance(saleInput.clientId, balanceDue)
    } catch {
      // client balance update failed silently
    }
  }

  setStatus({ pendingCount: currentStatus.pendingCount + 1 })

  if (!isOnline()) {
    toast.info("Opération enregistrée hors ligne. Elle sera synchronisée automatiquement.", {
      duration: 3000,
    })
  }

  return queueId
}

export async function queueOfflineCollection(
  collectionInput: {
    sellerId: string
    agencyId: string
    clientId: string
    clientCode: string
    clientName: string
    amount: number
    paymentMethod: "ESPECE" | "CHEQ/EFF"
    checkNumber?: string | null
    notes?: string | null
    previousBalance: number
    newBalance: number
    receiptNumber: string
  }
): Promise<string> {
  const queueId = await addCollectionToSyncQueue({
    seller_id: collectionInput.sellerId,
    agency_id: collectionInput.agencyId,
    client_id: collectionInput.clientId,
    client_code: collectionInput.clientCode,
    client_name: collectionInput.clientName,
    amount: collectionInput.amount,
    payment_method: collectionInput.paymentMethod,
    check_number: collectionInput.checkNumber ?? null,
    notes: collectionInput.notes ?? null,
    previous_balance: collectionInput.previousBalance,
    new_balance: collectionInput.newBalance,
    receipt_number: collectionInput.receiptNumber,
  })

  // Deduct collected amount from offline client balance immediately
  try {
    await updateOfflineClientBalance(collectionInput.clientId, -collectionInput.amount)
  } catch {
    // client balance update failed silently
  }

  setStatus({ pendingCount: currentStatus.pendingCount + 1 })

  if (!isOnline()) {
    toast.info("Encaissement enregistré hors ligne. Il sera synchronisé à la reconnexion.", {
      duration: 3000,
    })
  }

  return queueId
}

async function attemptSync(
  item: OfflineSaleQueueItem
): Promise<{ success: boolean; invoiceNumber?: string; error?: string; status?: number; code?: string }> {
  try {
    const response = await fetch("/api/sales/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        queueId: item.id,
        clientId: item.client_id,
        items: item.items,
        paymentMethod: item.payment_method,
        regAmount: item.reg_amount,
        discount: item.discount,
        exchangeTotal: item.exchange_total ?? 0,
        exchangeItems: item.exchange_items ?? [],
        total: item.total,
        checkNumber: item.check_number,
        dueDate: item.due_date,
        temporaryInvoiceNumber: item.temporary_invoice_number,
        signature: item.signature || null,
        casiersDelivered: item.casiers_delivered ?? 0,
        casiersReturned: item.casiers_returned ?? 0,
      }),
    })
    const responseText = await response.text()
    let errorCode: string | undefined
    if (!response.ok) {
      let errorMessage = `Erreur HTTP: ${response.status}`
      try {
        const errorData = JSON.parse(responseText)
        errorMessage = errorData.error || errorData.message || errorMessage
        errorCode = errorData.code
      } catch {
        if (responseText) errorMessage = responseText
      }
      return { success: false, error: errorMessage, status: response.status, code: errorCode }
    }
    let data: { invoiceNumber?: string } = {}
    try { data = JSON.parse(responseText) } catch {}
    return { success: true, invoiceNumber: data.invoiceNumber, status: response.status }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur réseau"
    return { success: false, error: message }
  }
}
let activeSyncPromise: Promise<{ synced: number; failed: number; errors: string[] }> | null = null

export async function syncPendingSales(): Promise<{
  synced: number
  failed: number
  errors: string[]
}> {
  if (!isOnline()) {
    return { synced: 0, failed: 0, errors: ["Hors ligne"] }
  }

  if (activeSyncPromise) {
    return activeSyncPromise
  }

  activeSyncPromise = (async () => {
    setStatus({ isSyncing: true, error: null })

    try {
      const pending = await getPendingSales()
      let synced = 0
      let failed = 0
      const errors: string[] = []

      for (const item of pending) {
        try {
          setStatus({ isSyncing: true })

          await updateSaleQueueStatus(item.id, "syncing")

          const result = await attemptSync(item)

          if (result.success) {
            await removeSaleFromQueue(item.id)
            synced++
          } else {
            const authFailure = result.status === 401 || result.code === 'INVALID_SESSION'
            if (authFailure) {
              await updateSaleQueueStatus(item.id, 'failed', result.error || 'Session invalide')
              errors.push(`BL ${item.temporary_invoice_number}: session invalide, reconnexion requise`)
              failed++
              toast.error('Session expirée. Reconnectez-vous pour synchroniser.', { duration: 5000 })
              break
            }
            const shouldRetry = (item.retry_count ?? 0) < MAX_RETRIES
            if (shouldRetry) {
              await updateSaleQueueStatus(item.id, "pending", result.error)
            } else {
              await updateSaleQueueStatus(item.id, "failed", result.error)
              errors.push(`BL ${item.temporary_invoice_number}: ${result.error}`)
            }
            failed++
          }
        } catch {
          failed++
          errors.push(`BL ${item.temporary_invoice_number}: Erreur inattendue`)
        }
      }

      const unsyncedMovements = await getUnsyncedMovements()
      for (const movement of unsyncedMovements) {
        try {
          const response = await fetch("/api/inventory/sync-movement", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              movementId: movement.id,
              productId: movement.product_id,
              type: movement.type,
              quantity: movement.quantity,
              referenceId: movement.reference_id,
              notes: movement.notes,
            }),
          })
          if (response.ok) {
            await markMovementSynced(movement.id)
          } else if (response.status === 401) {
            toast.error('Session expirée. Reconnectez-vous pour synchroniser.', { duration: 5000 })
            break
          }
        } catch {
          // movement sync failed
        }
      }

      const remainingPending = await getPendingSales()
      const remainingCollections = await getPendingCollections()
      const syncedAt = new Date().toISOString()
      setStatus({
        isSyncing: false,
        pendingCount: remainingPending.length + remainingCollections.length,
        lastSyncAt: syncedAt,
      })

      // Also sync pending collections
      if (isOnline()) {
        const collectionResult = await syncPendingCollections()
        if (collectionResult.errors.length > 0) {
          errors.push(...collectionResult.errors)
          failed += collectionResult.failed
          synced += collectionResult.synced
        }
        if (collectionResult.synced > 0) {
          toast.success(`${collectionResult.synced} encaissement(s) synchronisé(s) avec succès`)
        }
      }

      void reportPosSyncHealth({
        reason: errors.length > 0 || failed > 0 ? "sync_error" : "sync_complete",
        lastSyncAt: syncedAt,
        lastError: errors.length > 0 ? errors[0] : null,
      })

      if (synced > 0) {
        toast.success(`${synced} facture(s) synchronisée(s) avec succès`)
      }
      if (errors.length > 0) {
        toast.error(`${errors.length} échec(s) de synchronisation`, {
          description: errors.join("\n"),
          duration: 5000,
        })
      }

      return { synced, failed, errors }
    } catch {
      setStatus({ isSyncing: false, error: "Erreur lors de la synchronisation" })
      void reportPosSyncHealth({
        reason: "sync_error",
        lastError: "Erreur lors de la synchronisation",
      })
      return { synced: 0, failed: 0, errors: ["Erreur inattendue"] }
    } finally {
      activeSyncPromise = null
    }
  })()

  return activeSyncPromise
}

async function attemptSyncCollection(
  item: OfflineCollection
): Promise<{ success: boolean; receiptNumber?: string; error?: string; status?: number }> {
  try {
    const response = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        queueId: item.id,
        clientId: item.client_id,
        clientCode: item.client_code,
        clientName: item.client_name,
        amount: item.amount,
        paymentMethod: item.payment_method,
        checkNumber: item.check_number,
        notes: item.notes,
        previousBalance: item.previous_balance,
        newBalance: item.new_balance,
        receiptNumber: item.receipt_number,
        sellerId: item.seller_id,
        agencyId: item.agency_id,
      }),
    })
    const responseText = await response.text()
    if (!response.ok) {
      let errorMessage = `Erreur HTTP: ${response.status}`
      try {
        const errorData = JSON.parse(responseText)
        errorMessage = errorData.error || errorData.message || errorMessage
      } catch {
        if (responseText) errorMessage = responseText
      }
      return { success: false, error: errorMessage, status: response.status }
    }
    let data: { receiptNumber?: string } = {}
    try { data = JSON.parse(responseText) } catch {}
    return { success: true, receiptNumber: data.receiptNumber }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur réseau"
    return { success: false, error: message }
  }
}

export async function syncPendingCollections(): Promise<{
  synced: number
  failed: number
  errors: string[]
}> {
  if (!isOnline()) {
    return { synced: 0, failed: 0, errors: ["Hors ligne"] }
  }

  const pending = await getPendingCollections()
  let synced = 0
  let failed = 0
  const errors: string[] = []

  for (const item of pending) {
    try {
      await updateCollectionQueueStatus(item.id, "syncing")

      const result = await attemptSyncCollection(item)

      if (result.success) {
        await removeCollectionFromQueue(item.id)
        synced++
      } else {
        const authFailure = result.status === 401
        if (authFailure) {
          await updateCollectionQueueStatus(item.id, 'failed', result.error || 'Session invalide')
          errors.push(`Recette ${item.receipt_number}: session invalide, reconnexion requise`)
          failed++
          break
        }
        const shouldRetry = (item.retry_count ?? 0) < MAX_RETRIES
        if (shouldRetry) {
          await updateCollectionQueueStatus(item.id, "pending", result.error)
        } else {
          await updateCollectionQueueStatus(item.id, "failed", result.error)
          errors.push(`Recette ${item.receipt_number}: ${result.error}`)
        }
        failed++
      }
    } catch {
      failed++
      errors.push(`Recette ${item.receipt_number}: Erreur inattendue`)
    }
  }

  return { synced, failed, errors }
}

export async function initializeOfflineData(sellerId: string, agencyId: string): Promise<void> {
  if (!isOnline()) return

  try {
    await syncProductData()
  } catch {
    // product sync failed
  }

  try {
    await syncClientData(agencyId)
  } catch {
    // client sync failed
  }

  await refreshPendingCount()
  startSupabaseHealthCheck()
}

let healthCheckInterval: ReturnType<typeof setInterval> | null = null

function startSupabaseHealthCheck(): void {
  if (healthCheckInterval) return
  
  // Initial check
  checkSupabaseHealth().then((connected) => {
    setStatus({ supabaseConnected: connected })
  })
  
  // Periodic check every 30 seconds
  healthCheckInterval = setInterval(async () => {
    if (!isOnline()) {
      setStatus({ supabaseConnected: false })
      return
    }
    const connected = await checkSupabaseHealth()
    setStatus({ supabaseConnected: connected })
  }, 30000)
}

// Auto-sync pending sales & collections when browser comes back online
if (typeof window !== "undefined") {
  window.addEventListener("online", async () => {
    try {
      await syncPendingSales()
      await syncPendingClotures()
    } catch {
      // Auto-sync failed silently; will retry on next online event
    }
  })
}

export async function resetOfflineData(): Promise<void> {
  try {
    await clearAllOfflineData()
    setStatus({ pendingCount: 0, error: null, lastSyncAt: null })
    toast.success("Données hors ligne réinitialisées")
  } catch {
    toast.error("Échec de la réinitialisation des données hors ligne")
  }
}
