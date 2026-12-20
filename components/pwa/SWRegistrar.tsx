"use client"

import { useEffect } from "react"
import { registerServiceWorker, unregisterServiceWorker } from "@/lib/pwa/registerServiceWorker"
import { createSafeUpdateController } from "@/lib/pwa/safeUpdateGuard"
import { getAllSyncQueueItems } from "@/lib/offline/db"
import {
  getSyncStatus,
  initializeOfflineData,
  subscribeToSyncStatus,
} from "@/lib/offline/syncManager"
import { startSyncHealthHeartbeatLoop } from "@/lib/offline/syncHealthReporter"
import { useSeller } from "@/lib/context/SellerContext"
import { APP_VERSION, APP_BUILD_NUMBER } from "@/lib/app-version"

export default function SWRegistrar() {
  const { seller, agency } = useSeller()

  useEffect(() => {
    const isDev = process.env.NODE_ENV !== "production"
    if (isDev) {
      void unregisterServiceWorker()
      if (typeof window !== "undefined" && "caches" in window) {
        caches.keys().then((keys) => { keys.forEach((key) => caches.delete(key)) }).catch(() => {})
      }
      return
    }

    const updateController = createSafeUpdateController({
      getQueueItems: () =>
        typeof indexedDB === "undefined" ? Promise.resolve([]) : getAllSyncQueueItems(),
      isSyncing: () => getSyncStatus().isSyncing,
      reload: () => window.location.reload(),
      onDeferred: (decision) => {
        console.info(
          "[PWA] Deferred app update reload until offline sales_sync_queue is empty:",
          decision.reason,
          decision.blockingCount
        )
      },
    })

    const checkServerVersionAndSW = async () => {
      try {
        if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.getRegistration()
          await reg?.update()
        }
        const res = await fetch("/api/version", { cache: "no-store" })
        if (!res.ok) return
        const data = (await res.json()) as { version?: string; build?: number }
        if (
          data?.version &&
          (data.version !== APP_VERSION || Number(data.build || 0) > APP_BUILD_NUMBER)
        ) {
          await updateController.requestUpdate({ reloadOnReady: true })
        }
      } catch {
        // ignore offline check failures
      }
    }

    let controllerChangeHandler: (() => void) | null = null

    void registerServiceWorker().then((res) => {
      if (res.status !== "registered") return
      if (!("serviceWorker" in navigator)) return
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return
        const requestWaitingActivation = () => {
          const waiting = reg.waiting
          if (!waiting) return
          void updateController.requestUpdate({
            activateWaiting: () => waiting.postMessage({ type: "SKIP_WAITING" }),
            reloadOnReady: true,
          })
        }
        controllerChangeHandler = () => {
          void updateController.requestUpdate({ reloadOnReady: true })
        }
        reg.addEventListener("updatefound", () => {
          const next = reg.installing
          if (!next) return
          next.addEventListener("statechange", () => {
            if (next.state === "installed" && navigator.serviceWorker.controller) {
              requestWaitingActivation()
            }
          })
        })
        if (navigator.serviceWorker.controller) {
          requestWaitingActivation()
          navigator.serviceWorker.addEventListener("controllerchange", controllerChangeHandler)
        }
      }).catch(() => {})
      void checkServerVersionAndSW()
    })

    const unsubscribeSync = subscribeToSyncStatus((status) => {
      void updateController.onSyncStatusChanged(status)
    })

    const onOnline = () => {
      void checkServerVersionAndSW()
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkServerVersionAndSW()
      }
    }
    window.addEventListener("online", onOnline)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      unsubscribeSync()
      if ("serviceWorker" in navigator && controllerChangeHandler) {
        navigator.serviceWorker.removeEventListener("controllerchange", controllerChangeHandler)
      }
      window.removeEventListener("online", onOnline)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [])

  useEffect(() => {
    if (seller?.id && agency?.id) {
      void initializeOfflineData(seller.id, agency.id)
    }
  }, [seller?.id, agency?.id])

  useEffect(() => {
    if (!seller?.id) return
    return startSyncHealthHeartbeatLoop()
  }, [seller?.id, agency?.id])

  return null
}
