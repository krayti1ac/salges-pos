export type SWRegistrationStatus = "idle" | "registering" | "registered" | "error"

export interface SWRegistrationResult {
  status: SWRegistrationStatus
  error?: string
}

export function registerServiceWorker(): Promise<SWRegistrationResult> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve({ status: "idle" })
  }

  return Promise.resolve().then(async () => {
    try {
      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
      })

      window.addEventListener("online", () => {
        registration.update()
      })

      if ("SyncManager" in window) {
        const swRegistration = registration as unknown as ServiceWorkerRegistration & {
          sync: {
            register: (tag: string) => Promise<void>
          }
        }
        swRegistration.sync.register("sync-pending-sales").catch(() => {
          console.warn("[SW] Background sync registration failed")
        })
      }

      return { status: "registered" }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erreur d'enregistrement du Service Worker"
      return { status: "error", error: message }
    }
  })
}

export function unregisterServiceWorker(): Promise<boolean> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(false)
  }

  return navigator.serviceWorker
    .getRegistration()
    .then((registration) => registration?.unregister() ?? false)
    .catch(() => false)
}

export function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null)
  }

  return navigator.serviceWorker.ready
}
