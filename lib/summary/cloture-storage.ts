import type { ClotureSnapshotOutput } from "./cloture-summary-utils"
import { logFieldAuditEvent } from "@/lib/audit/field-audit-reporter"

export interface ClotureSnapshotRecord extends ClotureSnapshotOutput {
  id: string
  synced: boolean
  syncedAt: string | null
}

export function getClotureStorageKey(date: string): string {
  return `salges_cloture_${date}`
}

export function getAllClotureStorageKeys(): string[] {
  if (typeof window === "undefined" || !window.localStorage) return []
  const keys: string[] = []
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i)
      if (k && k.startsWith("salges_cloture_")) keys.push(k)
    }
  } catch {}
  return keys
}

export function saveClotureSnapshotLocally(snapshot: ClotureSnapshotOutput): ClotureSnapshotRecord {
  const record: ClotureSnapshotRecord = {
    ...snapshot,
    id: `cloture-${snapshot.date}-${snapshot.computedAt}`,
    synced: false,
    syncedAt: null,
  }
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(getClotureStorageKey(snapshot.date), JSON.stringify(record))
    } catch {}
  }
  logFieldAuditEvent({
    actionType: "CLOTURE_SUBMITTED",
    sellerCode: "UNKNOWN",
    entityType: "cloture",
    entityId: record.id,
    amount: snapshot.venteNet,
    summary: `Clôture du ${snapshot.date} enregistrée localement`,
    isOffline: true,
    metadata: {
      date: snapshot.date,
      vente_net: snapshot.venteNet,
      recette: snapshot.recette,
      resultat: snapshot.resultat,
      difference: snapshot.difference,
      balance_status: snapshot.balanceStatus,
    },
  })
  return record
}

export function getClotureSnapshot(date: string): ClotureSnapshotRecord | null {
  if (typeof window === "undefined" || !window.localStorage) return null
  try {
    const raw = window.localStorage.getItem(getClotureStorageKey(date))
    if (!raw) return null
    return JSON.parse(raw) as ClotureSnapshotRecord
  } catch {
    return null
  }
}

export function getUnsyncedClotureSnapshots(): ClotureSnapshotRecord[] {
  const records: ClotureSnapshotRecord[] = []
  for (const key of getAllClotureStorageKeys()) {
    try {
      const raw = window.localStorage.getItem(key)
      if (!raw) continue
      const record = JSON.parse(raw) as ClotureSnapshotRecord
      if (record && record.synced === false) records.push(record)
    } catch {}
  }
  return records.sort((a, b) => (a.computedAt || "").localeCompare(b.computedAt || ""))
}

export function markClotureSynced(date: string): void {
  if (typeof window === "undefined" || !window.localStorage) return
  try {
    const raw = window.localStorage.getItem(getClotureStorageKey(date))
    if (!raw) return
    const record = JSON.parse(raw) as ClotureSnapshotRecord
    record.synced = true
    record.syncedAt = new Date().toISOString()
    window.localStorage.setItem(getClotureStorageKey(date), JSON.stringify(record))
  } catch {}
}

const CLOTURE_API_URL = "/api/pos-clotures"

export async function syncClotureSnapshotToServer(snapshot: ClotureSnapshotOutput): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === "undefined") return { ok: false, error: "No window" }
  try {
    const response = await fetch(CLOTURE_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(snapshot),
    })
    if (!response.ok) {
      return { ok: false, error: `HTTP ${response.status}` }
    }
    return { ok: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur réseau"
    return { ok: false, error: message }
  }
}

export async function syncPendingClotures(): Promise<{ synced: number; failed: number }> {
  const pending = getUnsyncedClotureSnapshots()
  let synced = 0
  let failed = 0
  for (const record of pending) {
    const result = await syncClotureSnapshotToServer(record)
    if (result.ok) {
      markClotureSynced(record.date)
      logFieldAuditEvent({
        actionType: "CLOTURE_SUBMITTED",
        sellerCode: "UNKNOWN",
        entityType: "cloture",
        entityId: record.id,
        amount: record.venteNet,
        summary: `Clôture du ${record.date} soumise`,
        metadata: {
          date: record.date,
          vente_net: record.venteNet,
          recette: record.recette,
          resultat: record.resultat,
          difference: record.difference,
          balance_status: record.balanceStatus,
        },
      })
      synced++
    } else {
      failed++
    }
  }
  return { synced, failed }
}
