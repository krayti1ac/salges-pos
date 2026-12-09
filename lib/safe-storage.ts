/**
 * Safe localStorage utility for SALGES_pos to prevent QuotaExceededError crashes.
 * Mirrors Desktop safe-storage behavior cleanly across SSR & mobile browsers.
 */

const EVICTABLE_PREFIXES = [
  'salges_pos_cache_',
  'salges_pos_temp_',
  'salges_pos_sync_',
  'salges_billetage_',
]

export function safeLocalStorageGetItem(key: string): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  try {
    return window.localStorage.getItem(key)
  } catch (err) {
    console.warn(`[safe-storage] Impossible de lire "${key}":`, err)
    return null
  }
}

export function safeLocalStorageRemoveItem(key: string): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false
  try {
    window.localStorage.removeItem(key)
    return true
  } catch (err) {
    console.warn(`[safe-storage] Impossible de supprimer "${key}":`, err)
    return false
  }
}

export function safeLocalStorageSetItem(key: string, value: string): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch (err: any) {
    const isQuotaError =
      err?.name === 'QuotaExceededError' ||
      err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err?.code === 22 ||
      err?.code === 1014

    if (isQuotaError) {
      try {
        const keysToRemove: string[] = []
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i)
          if (k && k !== key && EVICTABLE_PREFIXES.some((p) => k.startsWith(p))) {
            keysToRemove.push(k)
          }
        }
        for (const k of keysToRemove) {
          window.localStorage.removeItem(k)
        }
        window.localStorage.setItem(key, value)
        return true
      } catch (retryErr) {
        console.warn(`[safe-storage] Espace localStorage saturé pour "${key}":`, retryErr)
        return false
      }
    }

    console.warn(`[safe-storage] Erreur lors de l'écriture de "${key}":`, err)
    return false
  }
}
