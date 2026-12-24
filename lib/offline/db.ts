import { openDB, type DBSchema, type IDBPDatabase } from "idb"

export interface OfflineProduct {
  id: string
  code: string
  designation: string
  pu: number
  ref: string | null
  packaging_qty: number
  stock: number
  category: string | null
  image_url: string | null
  truck_stock: number
  synced_at: string
}

export interface OfflineClient {
  id: string
  code: string
  name: string
  phone: string | null
  ice: string | null
  address: string | null
  balance: number
  prix_type: string
  sector_id: string | null
  sector_name: string | null
  synced_at: string
}

export interface OfflineSaleQueueItem {
  id: string
  sale_id: string
  seller_id: string
  agency_id: string
  client_id: string
  client_name: string
  client_code: string
  items: {
    productId: string
    productCode: string
    designation: string
    quantity: number
    unitPrice: number
    discount: number
    totalLine: number
  }[]
  payment_method: string
  reg_amount: number
  discount: number
  gross_total?: number
  exchange_total?: number
  exchange_items?: {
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
  check_number: string | null
  due_date: string | null
  status: "pending" | "syncing" | "completed" | "failed"
  error_message: string | null
  retry_count: number
  temporary_invoice_number: string
  signature?: string | null
  casiers_delivered?: number
  casiers_returned?: number
  casiers_balance_after?: number
  created_at: string
  updated_at: string
}

export interface OfflineMovement {
  id: string
  type: string
  product_id: string
  product_code: string
  product_designation: string
  quantity: number
  previous_stock: number
  new_stock: number
  reference_id: string | null
  notes: string | null
  created_at: string
  synced_at: string | null
}

export interface OfflineCollection {
  id: string
  seller_id: string
  agency_id: string
  client_id: string
  client_code: string
  client_name: string
  amount: number
  payment_method: "ESPECE" | "CHEQ/EFF"
  check_number?: string | null
  notes?: string | null
  previous_balance: number
  new_balance: number
  receipt_number: string
  status: "pending" | "syncing" | "completed" | "failed"
  error_message: string | null
  retry_count: number
  created_at: string
  updated_at: string
}

export type SyncErrorCategory = "network" | "auth" | "server" | "timeout" | "unknown"

export type FieldAuditActionType =
  | "SALE_CREATED"
  | "SALE_EDITED"
  | "SALE_DELETED"
  | "CART_CLEARED"
  | "PAYMENT_RECORDED"
  | "PAYMENT_EDITED"
  | "CLIENT_CREATED"
  | "CLIENT_EDITED"
  | "PRICE_OVERRIDE"
  | "DISCOUNT_APPLIED"
  | "CREDIT_LIMIT_BLOCKED"
  | "CLOTURE_SUBMITTED"

export interface OfflineFieldAuditEntry {
  id: string
  seller_id: string
  agency_id: string
  action_type: FieldAuditActionType
  entity_type: string | null
  entity_id: string | null
  details: Record<string, unknown> | null
  created_at: string
  synced_at: string | null
}

export interface OfflineSyncError {
  id: string
  category: SyncErrorCategory
  message: string
  endpoint?: string | null
  status?: number | null
  occurred_at: string
}

interface SalgesOfflineDB extends DBSchema {
  offline_products: {
    key: string
    value: OfflineProduct
    indexes: {
      "by-synced": string
      "by-code": string
    }
  }
  offline_clients: {
    key: string
    value: OfflineClient
    indexes: {
      "by-synced": string
      "by-code": string
    }
  }
  sales_sync_queue: {
    key: string
    value: OfflineSaleQueueItem
    indexes: {
      "by-status": string
      "by-created": string
      "by-seller": string
    }
  }
  offline_movements: {
    key: string
    value: OfflineMovement
    indexes: {
      "by-synced": string
      "by-created": string
    }
  }
  collections_sync_queue: {
    key: string
    value: OfflineCollection
    indexes: {
      "by-status": string
      "by-created": string
      "by-seller": string
    }
  }
  offline_sync_errors: {
    key: string
    value: OfflineSyncError
    indexes: {
      "by-occurred": string
      "by-category": string
    }
  }
  offline_field_audit: {
    key: string
    value: OfflineFieldAuditEntry
    indexes: {
      "by-created": string
      "by-seller": string
      "by-synced": string
    }
  }
}

let dbPromise: Promise<IDBPDatabase<SalgesOfflineDB>> | null = null

function getDB(): Promise<IDBPDatabase<SalgesOfflineDB>> {
  if (!dbPromise) {
    dbPromise = openDB<SalgesOfflineDB>("salges-offline", 5, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const productStore = db.createObjectStore("offline_products", { keyPath: "id" })
          productStore.createIndex("by-synced", "synced_at")
          productStore.createIndex("by-code", "code")

          const clientStore = db.createObjectStore("offline_clients", { keyPath: "id" })
          clientStore.createIndex("by-synced", "synced_at")
          clientStore.createIndex("by-code", "code")

          const queueStore = db.createObjectStore("sales_sync_queue", { keyPath: "id" })
          queueStore.createIndex("by-status", "status")
          queueStore.createIndex("by-created", "created_at")
          queueStore.createIndex("by-seller", "seller_id")

          const movementStore = db.createObjectStore("offline_movements", { keyPath: "id" })
          movementStore.createIndex("by-synced", "synced_at")
          movementStore.createIndex("by-created", "created_at")
        }
        if (oldVersion < 2) {
          const collectionStore = db.createObjectStore("collections_sync_queue", { keyPath: "id" })
          collectionStore.createIndex("by-status", "status")
          collectionStore.createIndex("by-created", "created_at")
          collectionStore.createIndex("by-seller", "seller_id")
        }
        if (oldVersion < 3) {
          const errorStore = db.createObjectStore("offline_sync_errors", { keyPath: "id" })
          errorStore.createIndex("by-occurred", "occurred_at")
          errorStore.createIndex("by-category", "category")
        }
        if (oldVersion < 5) {
          const auditStore = db.createObjectStore("offline_field_audit", { keyPath: "id" })
          auditStore.createIndex("by-created", "created_at")
          auditStore.createIndex("by-seller", "seller_id")
          auditStore.createIndex("by-synced", "synced_at")
        }
      },
      blocked() {
        console.warn("[DB] Database upgrade blocked")
      },
      blocking() {
        console.warn("[DB] Database upgrade blocking")
      },
    })
  }
  return dbPromise
}

export async function clearAllOfflineData(): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(
    ["offline_products", "offline_clients", "sales_sync_queue", "offline_movements", "collections_sync_queue", "offline_sync_errors", "offline_field_audit"],
    "readwrite"
  )
  await Promise.all([
    tx.objectStore("offline_products").clear(),
    tx.objectStore("offline_clients").clear(),
    tx.objectStore("sales_sync_queue").clear(),
    tx.objectStore("offline_movements").clear(),
    tx.objectStore("collections_sync_queue").clear(),
    tx.objectStore("offline_sync_errors").clear(),
    tx.objectStore("offline_field_audit").clear(),
  ])
  await tx.done
}

export async function addCollectionToSyncQueue(collection: Omit<OfflineCollection, "id" | "created_at" | "updated_at" | "retry_count" | "status" | "error_message">): Promise<string> {
  const db = await getDB()
  const now = new Date().toISOString()
  const id = `coll_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`

  const record: OfflineCollection = {
    ...collection,
    id,
    status: "pending",
    error_message: null,
    retry_count: 0,
    created_at: now,
    updated_at: now,
  }

  const tx = db.transaction("collections_sync_queue", "readwrite")
  await tx.objectStore("collections_sync_queue").put(record)
  await tx.done

  if ("SyncManager" in window) {
    try {
      const swReg = await navigator.serviceWorker.ready
      const registration = swReg as unknown as ServiceWorkerRegistration & {
        sync: { register: (tag: string) => Promise<void> }
      }
      await registration.sync.register("sync-pending-collections")
    } catch {
      console.warn("[DB] Background sync registration failed for collections")
    }
  }

  return id
}

export async function getPendingCollections(): Promise<OfflineCollection[]> {
  const db = await getDB()
  const tx = db.transaction("collections_sync_queue", "readonly")
  const store = tx.objectStore("collections_sync_queue")
  const index = store.index("by-status")
  const items = await index.getAll("pending")
  return items.sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export async function updateCollectionQueueStatus(
  id: string,
  status: OfflineCollection["status"],
  errorMessage: string | null = null
): Promise<void> {
  const db = await getDB()
  const tx = db.transaction("collections_sync_queue", "readwrite")
  const store = tx.objectStore("collections_sync_queue")
  const record = await store.get(id)
  if (!record) return

  record.status = status
  record.error_message = errorMessage
  record.updated_at = new Date().toISOString()
  if (status === "pending" && record.retry_count !== undefined) {
    record.retry_count += 1
  }
  await store.put(record)
  await tx.done
}

export async function removeCollectionFromQueue(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction("collections_sync_queue", "readwrite")
  await tx.objectStore("collections_sync_queue").delete(id)
  await tx.done
}

export async function getAllCollections(): Promise<OfflineCollection[]> {
  const db = await getDB()
  const tx = db.transaction("collections_sync_queue", "readonly")
  return tx.objectStore("collections_sync_queue").getAll()
}

export async function getPendingSyncCount(): Promise<number> {
  const db = await getDB()
  const tx = db.transaction("sales_sync_queue", "readonly")
  const store = tx.objectStore("sales_sync_queue")
  const index = store.index("by-status")
  return index.count("pending")
}

export async function getUnsyncedSalesCount(): Promise<number> {
  const items = await getAllSyncQueueItems()
  return items.filter((item) => item.status !== "completed").length
}

export async function addSaleToSyncQueue(item: Omit<OfflineSaleQueueItem, "id" | "created_at" | "updated_at" | "retry_count" | "status" | "error_message">): Promise<string> {
  const db = await getDB()
  const now = new Date().toISOString()
  const id = `offline_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
  const tempInvoiceNumber = `TEMP-${Date.now().toString(36).toUpperCase()}`

  const record: OfflineSaleQueueItem = {
    ...item,
    id,
    status: "pending",
    error_message: null,
    retry_count: 0,
    temporary_invoice_number: tempInvoiceNumber,
    created_at: now,
    updated_at: now,
  }

  const tx = db.transaction("sales_sync_queue", "readwrite")
  await tx.objectStore("sales_sync_queue").put(record)
  await tx.done

  if ("SyncManager" in window) {
    try {
      const swReg = await navigator.serviceWorker.ready
      const registration = swReg as unknown as ServiceWorkerRegistration & {
        sync: { register: (tag: string) => Promise<void> }
      }
      await registration.sync.register("sync-pending-sales")
    } catch {
      console.warn("[DB] Background sync registration failed")
    }
  }

  return id
}

export async function getPendingSales(): Promise<OfflineSaleQueueItem[]> {
  const db = await getDB()
  const tx = db.transaction("sales_sync_queue", "readonly")
  const store = tx.objectStore("sales_sync_queue")
  const index = store.index("by-status")
  const items = await index.getAll("pending")
  return items.sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export async function updateSaleQueueStatus(
  id: string,
  status: OfflineSaleQueueItem["status"],
  errorMessage: string | null = null
): Promise<void> {
  const db = await getDB()
  const tx = db.transaction("sales_sync_queue", "readwrite")
  const store = tx.objectStore("sales_sync_queue")
  const record = await store.get(id)
  if (!record) return

  record.status = status
  record.error_message = errorMessage
  record.updated_at = new Date().toISOString()
  if (status === "pending" && record.retry_count !== undefined) {
    record.retry_count += 1
  }
  await store.put(record)
  await tx.done
}

export async function removeSaleFromQueue(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction("sales_sync_queue", "readwrite")
  await tx.objectStore("sales_sync_queue").delete(id)
  await tx.done
}

export async function getAllSyncQueueItems(): Promise<OfflineSaleQueueItem[]> {
  const db = await getDB()
  const tx = db.transaction("sales_sync_queue", "readonly")
  return tx.objectStore("sales_sync_queue").getAll()
}

export async function cacheProducts(products: OfflineProduct[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction("offline_products", "readwrite")
  const store = tx.objectStore("offline_products")
  const now = new Date().toISOString()
  await Promise.all(
    products.map((p) =>
      store.put({ ...p, synced_at: now })
    )
  )
  await tx.done
}

export async function getCachedProducts(): Promise<OfflineProduct[]> {
  const db = await getDB()
  const tx = db.transaction("offline_products", "readonly")
  return tx.objectStore("offline_products").getAll()
}

export async function updateOfflineProductTruckStock(
  productId: string,
  quantityDeducted: number
): Promise<{ previousStock: number; newStock: number }> {
  const db = await getDB()
  const tx = db.transaction("offline_products", "readwrite")
  const store = tx.objectStore("offline_products")
  const product = await store.get(productId)
  if (product) {
    const previousStock = typeof product.truck_stock === "number" ? product.truck_stock : 0
    const newStock = Math.max(0, previousStock - quantityDeducted)
    product.truck_stock = newStock
    product.synced_at = new Date().toISOString()
    await store.put(product)
    await tx.done
    return { previousStock, newStock }
  }
  await tx.done
  return { previousStock: 0, newStock: 0 }
}

export async function cacheClients(clients: OfflineClient[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction("offline_clients", "readwrite")
  const store = tx.objectStore("offline_clients")
  const now = new Date().toISOString()
  await Promise.all(
    clients.map((c) =>
      store.put({ ...c, synced_at: now })
    )
  )
  await tx.done
}

export async function getCachedClients(): Promise<OfflineClient[]> {
  const db = await getDB()
  const tx = db.transaction("offline_clients", "readonly")
  return tx.objectStore("offline_clients").getAll()
}

export async function updateOfflineClientBalance(clientId: string, balanceIncrement: number): Promise<void> {
  const db = await getDB()
  const tx = db.transaction("offline_clients", "readwrite")
  const store = tx.objectStore("offline_clients")
  const client = await store.get(clientId)
  if (client) {
    client.balance = (client.balance || 0) + balanceIncrement
    await store.put(client)
  }
  await tx.done
}

export async function addOfflineMovement(movement: Omit<OfflineMovement, "id" | "created_at" | "synced_at">): Promise<void> {
  const db = await getDB()
  const now = new Date().toISOString()
  const id = `mov_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
  const record: OfflineMovement = {
    ...movement,
    id,
    created_at: now,
    synced_at: null,
  }
  const tx = db.transaction("offline_movements", "readwrite")
  await tx.objectStore("offline_movements").put(record)
  await tx.done
}

export async function getUnsyncedMovements(): Promise<OfflineMovement[]> {
  const db = await getDB()
  const tx = db.transaction("offline_movements", "readonly")
  const all = await tx.objectStore("offline_movements").getAll()
  return all.filter((m) => !m.synced_at)
}

export async function markMovementSynced(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction("offline_movements", "readwrite")
  const store = tx.objectStore("offline_movements")
  const record = await store.get(id)
  if (record) {
    record.synced_at = new Date().toISOString()
    await store.put(record)
  }
  await tx.done
}

const MAX_SYNC_ERRORS = 50

export async function logSyncError(error: {
  category: SyncErrorCategory
  message: string
  endpoint?: string | null
  status?: number | null
}): Promise<void> {
  const db = await getDB()
  const id = `err_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
  const record: OfflineSyncError = {
    id,
    category: error.category,
    message: error.message,
    endpoint: error.endpoint ?? null,
    status: error.status ?? null,
    occurred_at: new Date().toISOString(),
  }

  const tx = db.transaction("offline_sync_errors", "readwrite")
  await tx.objectStore("offline_sync_errors").put(record)
  await tx.done

  // Evict oldest errors beyond the cap to prevent unbounded growth
  try {
    const all = await db.transaction("offline_sync_errors", "readonly").objectStore("offline_sync_errors").getAll()
    if (all.length > MAX_SYNC_ERRORS) {
      const sorted = all.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))
      const toDelete = sorted.slice(0, all.length - MAX_SYNC_ERRORS)
      const delTx = db.transaction("offline_sync_errors", "readwrite")
      for (const item of toDelete) {
        await delTx.objectStore("offline_sync_errors").delete(item.id)
      }
      await delTx.done
    }
  } catch {
    // eviction is best-effort
  }
}

export async function getRecentSyncErrors(limit = 10): Promise<OfflineSyncError[]> {
  const db = await getDB()
  const tx = db.transaction("offline_sync_errors", "readonly")
  const store = tx.objectStore("offline_sync_errors")
  const index = store.index("by-occurred")
  const all = await index.getAll(IDBKeyRange.upperBound(new Date().toISOString()))
  return all
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))
    .slice(0, limit)
}

export async function clearOldSyncErrors(olderThanDays = 7): Promise<void> {
  const db = await getDB()
  const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000).toISOString()
  const tx = db.transaction("offline_sync_errors", "readwrite")
  const store = tx.objectStore("offline_sync_errors")
  const index = store.index("by-occurred")
  const old = await index.getAll(IDBKeyRange.upperBound(cutoff))
  for (const item of old) {
    await store.delete(item.id)
  }
  await tx.done
}
